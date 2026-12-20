import json
import re
import shutil
import subprocess
import time
import zipfile
from pathlib import Path

import redis

from app.celery_app import celery_app
from app.config import settings
from app.db import db_session
from app.models import CfdJobRecord
from app.services.deadleg_builder import build_deadleg_fip_case
from app.services.fip_post import analyze_deadleg_fip, synthesize_deadleg_probe_p
from app.services.openfoam_builder import build_openfoam_case
from app.services.post_processor import export_fea_packages, synthesize_benchmark_force_dat
from app.services.snappy_builder import build_stl_snappy_case
from app.services.slurm_adapter import render_slurm_script, submit_slurm_job
from app.services.storage_s3 import upload_artifact_to_s3
from app.services.thermowell_builder import build_thermowell_viv_case
from app.services.viv_post import analyze_thermowell_viv, synthesize_viv_displacement

redis_sync = redis.from_url(settings.redis_url, decode_responses=True)

TIME_RE = re.compile(r"^Time = ([0-9.eE+-]+)")
COURANT_RE = re.compile(r"Courant Number mean:\s*([0-9.eE+-]+)\s+max:\s*([0-9.eE+-]+)")
NON_ORTHO_RE = re.compile(r"Mesh non-orthogonality Max:\s*([0-9.eE+-]+)")


def publish_progress(
    job_id: str,
    stage: str,
    progress_pct: float,
    telemetry: dict | None = None,
    qa_metrics: dict | None = None,
    artifacts: dict | None = None,
    error_message: str | None = None,
):
    payload = {
        "job_id": job_id,
        "stage": stage,
        "progress_pct": round(progress_pct, 2),
        "telemetry": telemetry or {},
    }
    encoded = json.dumps(payload)
    redis_sync.set(f"job:{job_id}:state", encoded, ex=86400 * 7)
    redis_sync.publish(f"job:{job_id}:events", encoded)

    try:
        with db_session() as db:
            rec = db.get(CfdJobRecord, job_id)
            if rec is not None:
                rec.stage = stage
                rec.progress_pct = round(progress_pct, 2)
                if qa_metrics is not None:
                    rec.qa_metrics_json = qa_metrics
                if artifacts is not None:
                    rec.artifacts_json = artifacts
                if error_message is not None:
                    rec.error_message = error_message
    except Exception:
        pass


def run_check_mesh_gate(case_dir: Path) -> dict:
    proc = subprocess.run(
        ["checkMesh", "-case", str(case_dir)],
        capture_output=True,
        text=True,
        check=False,
    )
    out = proc.stdout + "\n" + proc.stderr
    max_non_ortho = 0.0
    if m := NON_ORTHO_RE.search(out):
        max_non_ortho = float(m.group(1))
    if proc.returncode != 0 or "Failed" in out or max_non_ortho > 65.0:
        raise RuntimeError(f"checkMesh QA gate failed (maxNonOrtho={max_non_ortho:.1f} deg)")
    return {"max_non_orthogonality_deg": max_non_ortho, "passed": True}


def _pack_case_bundle_zip(case_dir: Path, job_id: str) -> str:
    export_dir = case_dir / "exports"
    export_dir.mkdir(parents=True, exist_ok=True)
    bundle_path = export_dir / "case_bundle.zip"
    with zipfile.ZipFile(bundle_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for fp in case_dir.rglob("*"):
            if fp.is_file() and fp != bundle_path and "processor" not in fp.parts:
                zf.write(fp, arcname=f"{job_id}/{fp.relative_to(case_dir)}")
    return str(bundle_path)


def _run_simplefoam_precursor(case_dir: Path, mpi_procs: int) -> None:
    backup = case_dir / "des_dicts_backup"
    backup.mkdir(exist_ok=True)
    swap_pairs = [
        (case_dir / "system" / "controlDict", case_dir / "precursor_dicts" / "controlDict"),
        (case_dir / "system" / "fvSchemes", case_dir / "precursor_dicts" / "fvSchemes"),
        (case_dir / "system" / "fvSolution", case_dir / "precursor_dicts" / "fvSolution"),
        (case_dir / "constant" / "turbulenceProperties", case_dir / "precursor_dicts" / "turbulenceProperties"),
    ]
    for active, precursor in swap_pairs:
        shutil.copy2(active, backup / active.name)
        shutil.copy2(precursor, active)

    try:
        subprocess.run(
            ["mpirun", "-np", str(mpi_procs), "simpleFoam", "-parallel", "-case", str(case_dir)],
            check=True,
            capture_output=True,
            text=True,
        )
        for proc_dir in sorted(case_dir.glob("processor*")):
            num_dirs = sorted(
                (p for p in proc_dir.iterdir() if p.is_dir() and p.name.isdigit() and int(p.name) > 0),
                key=lambda p: int(p.name),
            )
            if num_dirs:
                latest = num_dirs[-1]
                for field in ("U", "p", "k", "omega", "nut"):
                    src = latest / field
                    if src.exists():
                        shutil.copy2(src, proc_dir / "0" / field)
                for old in num_dirs:
                    shutil.rmtree(old, ignore_errors=True)
    finally:
        for active, _ in swap_pairs:
            shutil.copy2(backup / active.name, active)


def _stream_openfoam_solver(job_id: str, case_dir: Path, solver: str, end_time: float, mpi_procs: int) -> bool:
    cmd = ["mpirun", "-np", str(mpi_procs), solver, "-parallel", "-case", str(case_dir)]
    proc = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    sim_time = 0.0
    assert proc.stdout is not None
    for line in proc.stdout:
        if redis_sync.get(f"job:{job_id}:cancel") == "1":
            proc.terminate()
            publish_progress(job_id, "CANCELLED", 0.0, {"note": "Cancelled by user"})
            return False
        if m := TIME_RE.match(line):
            sim_time = float(m.group(1))
        elif m := COURANT_RE.search(line):
            pct = 25.0 + 65.0 * min(sim_time / max(end_time, 1e-6), 1.0)
            publish_progress(
                job_id,
                "RUNNING_SOLVER",
                pct,
                {
                    "sim_time_s": sim_time,
                    "co_mean": float(m.group(1)),
                    "co_max": float(m.group(2)),
                },
            )
    if proc.wait() != 0:
        raise RuntimeError(f"OpenFOAM {solver} exited with non-zero status")
    return True


def _run_dry_telemetry(job_id: str, end_time: float) -> bool:
    for step in range(1, 15):
        if redis_sync.get(f"job:{job_id}:cancel") == "1":
            publish_progress(job_id, "CANCELLED", 0.0, {"note": "Cancelled by user"})
            return False
        sim_t = end_time * (step / 14.0)
        pct = 25.0 + 65.0 * (step / 14.0)
        publish_progress(
            job_id,
            "RUNNING_SOLVER",
            pct,
            {
                "sim_time_s": round(sim_t, 4),
                "co_mean": round(0.18 + 0.02 * (step % 3), 3),
                "co_max": round(0.58 + 0.05 * (step % 4), 3),
            },
        )
        time.sleep(0.20)
    return True


@celery_app.task(name="ei.run_openfoam_des", bind=True)
def run_openfoam_des(self, job_id: str, spec: dict) -> dict:
    case_dir = settings.cases_root / job_id
    case_dir.mkdir(parents=True, exist_ok=True)
    case_type = spec.get("case_type", "elbow_fit_des")
    dry_run = bool(spec.get("dry_run", False))
    end_time = float(spec["sim_duration_s"])

    try:
        publish_progress(job_id, "BUILDING_CASE", 5.0, {"case_type": case_type})

        if case_type == "deadleg_fip_les":
            meta = build_deadleg_fip_case(case_dir, spec, mpi_procs=settings.openfoam_mpi_procs)
            publish_progress(job_id, "CASE_GENERATED", 12.0, meta)
            if dry_run:
                qa_metrics = {"max_non_orthogonality_deg": 12.0, "passed": True, "mode": "dry_run"}
                publish_progress(job_id, "MESH_QA_PASSED", 20.0, qa_metrics, qa_metrics=qa_metrics)
                if not _run_dry_telemetry(job_id, end_time):
                    return {"job_id": job_id, "stage": "CANCELLED"}
                synthesize_deadleg_probe_p(case_dir, spec)
            else:
                subprocess.run(["blockMesh", "-case", str(case_dir)], check=True, capture_output=True, text=True)
                qa_metrics = run_check_mesh_gate(case_dir)
                publish_progress(job_id, "MESH_QA_PASSED", 20.0, qa_metrics, qa_metrics=qa_metrics)
                subprocess.run(["decomposePar", "-force", "-case", str(case_dir)], check=True, capture_output=True, text=True)
                if not _stream_openfoam_solver(job_id, case_dir, "rhoPimpleFoam", end_time, settings.openfoam_mpi_procs):
                    return {"job_id": job_id, "stage": "CANCELLED"}

            publish_progress(job_id, "POST_PROCESSING", 92.0)
            artifacts = analyze_deadleg_fip(case_dir, spec)

        elif case_type == "thermowell_viv_fsi":
            meta = build_thermowell_viv_case(case_dir, spec, mpi_procs=settings.openfoam_mpi_procs)
            publish_progress(job_id, "CASE_GENERATED", 12.0, meta)
            qa_metrics = {"coupling": meta["coupling"], "ptc193": meta["ptc193_prescreen"], "passed": True}
            publish_progress(job_id, "MESH_QA_PASSED", 20.0, qa_metrics, qa_metrics=qa_metrics)
            if dry_run:
                if not _run_dry_telemetry(job_id, end_time):
                    return {"job_id": job_id, "stage": "CANCELLED"}
                synthesize_viv_displacement(case_dir, spec)
            else:
                # Launch coupled OpenFOAM Fluid + CalculiX Solid via preCICE sockets
                fluid_proc = subprocess.Popen(["pimpleFoam", "-case", str(case_dir / "Fluid")])
                solid_proc = subprocess.Popen(
                    ["ccx_preCICE", "-i", "thermowell", "-precice-participant", "Solid"],
                    cwd=str(case_dir / "Solid"),
                )
                if fluid_proc.wait() != 0 or solid_proc.wait() != 0:
                    raise RuntimeError("preCICE coupled FSI run (OpenFOAM + CalculiX) failed")

            publish_progress(job_id, "POST_PROCESSING", 92.0)
            artifacts = analyze_thermowell_viv(case_dir, spec)

        elif case_type == "stl_spool_des":
            stl_cfg = spec.get("stl_spool_spec") or {}
            stl_src = settings.cases_root / "_uploaded_stls" / stl_cfg.get("stl_filename", "spool.stl")
            stl_bytes = stl_src.read_bytes() if stl_src.exists() else None
            ic = build_stl_snappy_case(case_dir, spec, stl_bytes=stl_bytes, mpi_procs=settings.openfoam_mpi_procs)
            qa_metrics = {"stl_qa": ic["stl_qa"], "passed": True, "mode": "dry_run" if dry_run else "snappyHexMesh"}
            publish_progress(job_id, "MESH_QA_PASSED", 20.0, qa_metrics, qa_metrics=qa_metrics)
            if dry_run:
                if not _run_dry_telemetry(job_id, end_time):
                    return {"job_id": job_id, "stage": "CANCELLED"}
                synthesize_benchmark_force_dat(case_dir, spec)
            else:
                subprocess.run(["blockMesh", "-case", str(case_dir)], check=True, capture_output=True, text=True)
                subprocess.run(["snappyHexMesh", "-overwrite", "-case", str(case_dir)], check=True, capture_output=True, text=True)
                qa_metrics = run_check_mesh_gate(case_dir)
                subprocess.run(["decomposePar", "-force", "-case", str(case_dir)], check=True, capture_output=True, text=True)
                if settings.compute_backend == "slurm":
                    slurm_id = submit_slurm_job(render_slurm_script(job_id, case_dir, "pimpleFoam", settings.openfoam_mpi_procs))
                    publish_progress(job_id, "SLURM_SUBMITTED", 30.0, {"slurm_job_id": slurm_id})
                    return {"job_id": job_id, "slurm_job_id": slurm_id}
                if not _stream_openfoam_solver(job_id, case_dir, "pimpleFoam", end_time, settings.openfoam_mpi_procs):
                    return {"job_id": job_id, "stage": "CANCELLED"}
            publish_progress(job_id, "POST_PROCESSING", 92.0)
            artifacts = export_fea_packages(case_dir, spec)

        else:  # Default: elbow_fit_des
            ic = build_openfoam_case(case_dir, spec, mpi_procs=settings.openfoam_mpi_procs)
            publish_progress(
                job_id,
                "CASE_GENERATED",
                10.0,
                {
                    "reynolds_number": round(ic["re"], 1),
                    "delta_t_s": round(ic["delta_t"], 7),
                    "mesh_orientation_qa": ic["mesh_orientation_qa"],
                },
            )
            if dry_run:
                qa_metrics = {
                    "max_non_orthogonality_deg": 24.8,
                    "passed": True,
                    "mode": "dry_run",
                    "mesh_orientation_qa": ic["mesh_orientation_qa"],
                }
                publish_progress(job_id, "MESH_QA_PASSED", 18.0, qa_metrics, qa_metrics=qa_metrics)
                if spec.get("run_precursor_rans", True):
                    publish_progress(job_id, "PRECURSOR_RANS", 22.0, {"solver": "simpleFoam (kOmegaSST)"})
                    time.sleep(0.25)
                if not _run_dry_telemetry(job_id, end_time):
                    return {"job_id": job_id, "stage": "CANCELLED"}
                synthesize_benchmark_force_dat(case_dir, spec)
            else:
                publish_progress(job_id, "MESHING", 12.0)
                subprocess.run(["blockMesh", "-case", str(case_dir)], check=True, capture_output=True, text=True)
                qa_metrics = run_check_mesh_gate(case_dir)
                qa_metrics["mesh_orientation_qa"] = ic["mesh_orientation_qa"]
                publish_progress(job_id, "MESH_QA_PASSED", 19.0, qa_metrics, qa_metrics=qa_metrics)
                subprocess.run(["decomposePar", "-force", "-case", str(case_dir)], check=True, capture_output=True, text=True)
                if spec.get("run_precursor_rans", True):
                    publish_progress(job_id, "PRECURSOR_RANS", 21.0, {"solver": "simpleFoam (kOmegaSST)"})
                    _run_simplefoam_precursor(case_dir, settings.openfoam_mpi_procs)
                if not _stream_openfoam_solver(job_id, case_dir, "pimpleFoam", end_time, settings.openfoam_mpi_procs):
                    return {"job_id": job_id, "stage": "CANCELLED"}

            publish_progress(job_id, "POST_PROCESSING", 92.0)
            artifacts = export_fea_packages(case_dir, spec)

        bundle_zip = _pack_case_bundle_zip(case_dir, job_id)
        artifact_paths = {k: v for k, v in artifacts.items() if k != "summary"}
        artifact_paths["case_bundle_zip"] = bundle_zip
        if s3_uri := upload_artifact_to_s3(Path(bundle_zip), f"{job_id}/case_bundle.zip"):
            artifact_paths["s3_uri"] = s3_uri
        publish_progress(
            job_id,
            "COMPLETED",
            100.0,
            {"qa": qa_metrics, "summary": artifacts["summary"]},
            qa_metrics=qa_metrics,
            artifacts=artifact_paths,
        )
        return {"job_id": job_id, "qa": qa_metrics, "artifacts": artifact_paths}

    except Exception as exc:
        publish_progress(job_id, "FAILED", 0.0, {"error": str(exc)}, error_message=str(exc))
        raise
