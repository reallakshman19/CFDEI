import json
import re
import shutil

import time
import zipfile
from pathlib import Path


from app.celery_app import celery_app
from app.config import settings
from app.job_state import claim, check_cancel, publish_progress, finish_cancel, JobCancelled
from app.resource_security import job_dir, stl_path
from app.tasks.process_runner import run_command, run_commands
from app.tasks.worker_watchdog import start_watchdog, stop_watchdog
from app.services.deadleg_builder import build_deadleg_fip_case
from app.services.fip_post import analyze_deadleg_fip, synthesize_deadleg_probe_p
from app.services.openfoam_builder import build_openfoam_case
from app.services.post_processor import export_fea_packages, synthesize_benchmark_force_dat
from app.services.snappy_builder import build_stl_snappy_case
from app.services.storage_s3 import upload_artifact_to_s3
from app.services.thermowell_builder import build_thermowell_viv_case
from app.services.viv_post import analyze_thermowell_viv, synthesize_viv_displacement


TIME_RE = re.compile(r"^Time = ([0-9.eE+-]+)")
COURANT_RE = re.compile(r"Courant Number mean:\s*([0-9.eE+-]+)\s+max:\s*([0-9.eE+-]+)")
NON_ORTHO_RE = re.compile(r"Mesh non-orthogonality Max:\s*([0-9.eE+-]+)")


def run_check_mesh_gate(job_id: str, case_dir: Path) -> dict:
    out = run_command(job_id, ["checkMesh", "-case", str(case_dir)], case_dir)
    max_non_ortho = None
    if m := NON_ORTHO_RE.search(out):
        max_non_ortho = float(m.group(1))
    if "Failed" in out or "Mesh OK" not in out or max_non_ortho is None or max_non_ortho > 65.0:
        raise RuntimeError("checkMesh QA not verified; inspect log.checkMesh")
    return {"max_non_orthogonality_deg": max_non_ortho, "passed": True}


def _pack_case_bundle_zip(case_dir: Path, job_id: str) -> str:
    export_dir = case_dir / "exports"
    export_dir.mkdir(parents=True, exist_ok=True)
    bundle_path = export_dir / "case_bundle.zip"
    with zipfile.ZipFile(bundle_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for fp in case_dir.rglob("*"):
            if fp.is_file() and not fp.is_symlink() and fp != bundle_path and not any(part.startswith("processor") for part in fp.relative_to(case_dir).parts):
                zf.write(fp, arcname=f"{job_id}/{fp.relative_to(case_dir)}")
    return str(bundle_path)


def _run_simplefoam_precursor(job_id: str, case_dir: Path, mpi_procs: int) -> None:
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
        run_command(job_id, ["mpirun", "-np", str(mpi_procs), "simpleFoam", "-parallel", "-case", str(case_dir)], case_dir, "log.simpleFoam")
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
    sim_time = 0.0

    def receive(line):
        nonlocal sim_time
        if m := TIME_RE.match(line):
            sim_time = float(m.group(1))
        elif m := COURANT_RE.search(line):
            pct = 25.0 + 65.0 * min(sim_time / max(end_time, 1e-6), 1.0)
            publish_progress(job_id, "RUNNING_SOLVER", pct, {"sim_time_s": sim_time,
                             "co_mean": float(m.group(1)), "co_max": float(m.group(2))})

    run_command(job_id, cmd, case_dir, f"log.{solver}", on_line=receive)
    return True


def _run_dry_telemetry(job_id: str, end_time: float) -> bool:
    for step in range(1, 15):
        check_cancel(job_id)
        sim_t = end_time * (step / 14.0)
        pct = 25.0 + 65.0 * (step / 14.0)
        publish_progress(
            job_id,
            "RUNNING_SOLVER",
            pct,
            {
                "sim_time_s": round(sim_t, 4),
                "note": "Synthetic regression progress, not measured solver telemetry",
            },
        )
        time.sleep(0.20)
    return True


@celery_app.task(name="ei.run_openfoam_des", bind=True)
def run_openfoam_des(self, job_id: str, spec: dict) -> dict:
    ownership = claim(job_id)
    if ownership is None:
        return {"job_id": job_id, "stage": "DUPLICATE_OR_TERMINAL"}
    spec, owner = ownership  # never trust the duplicate broker message payload
    case_type = spec["case_type"]
    dry_run = bool(spec["dry_run"])
    end_time = float(spec["sim_duration_s"])

    watchdog = None
    try:
        watchdog = start_watchdog("cfd", job_id)
        case_dir = job_dir(job_id)
        case_dir.mkdir(parents=True, exist_ok=False)
        check_cancel(job_id)
        if settings.compute_backend != "local" and not dry_run:
            raise RuntimeError("External compute lifecycle not connected; use configured local worker")
        publish_progress(job_id, "BUILDING_CASE", 5.0, {"case_type": case_type})

        if case_type == "deadleg_fip_les":
            meta = build_deadleg_fip_case(case_dir, spec, mpi_procs=settings.openfoam_mpi_procs)
            publish_progress(job_id, "CASE_GENERATED", 12.0, meta)
            if dry_run:
                qa_metrics = {"passed": None, "mode": "synthetic_regression"}
                publish_progress(job_id, "MESH_QA_UNVERIFIED", 20.0, qa_metrics, qa_metrics=qa_metrics)
                if not _run_dry_telemetry(job_id, end_time):
                    return {"job_id": job_id, "stage": "CANCELLED"}
                synthesize_deadleg_probe_p(case_dir, spec)
            else:
                run_command(job_id, ["blockMesh", "-case", str(case_dir)], case_dir)
                qa_metrics = run_check_mesh_gate(job_id, case_dir)
                publish_progress(job_id, "MESH_QA_PASSED", 20.0, qa_metrics, qa_metrics=qa_metrics)
                run_command(job_id, ["decomposePar", "-force", "-case", str(case_dir)], case_dir)
                if not _stream_openfoam_solver(job_id, case_dir, "rhoPimpleFoam", end_time, settings.openfoam_mpi_procs):
                    return {"job_id": job_id, "stage": "CANCELLED"}

            publish_progress(job_id, "POST_PROCESSING", 92.0)
            artifacts = analyze_deadleg_fip(case_dir, spec)

        elif case_type == "thermowell_viv_fsi":
            meta = build_thermowell_viv_case(case_dir, spec, mpi_procs=settings.openfoam_mpi_procs)
            publish_progress(job_id, "CASE_GENERATED", 12.0, meta)
            qa_metrics = {"coupling": meta["coupling"], "ptc193": meta["ptc193_prescreen"], "passed": None, "mode": "not_mesh_verified"}
            publish_progress(job_id, "MESH_QA_UNVERIFIED", 20.0, qa_metrics, qa_metrics=qa_metrics)
            if dry_run:
                if not _run_dry_telemetry(job_id, end_time):
                    return {"job_id": job_id, "stage": "CANCELLED"}
                synthesize_viv_displacement(case_dir, spec)
            else:
                # Launch coupled OpenFOAM Fluid + CalculiX Solid via preCICE sockets
                run_commands(job_id, [
                    (["pimpleFoam", "-case", str(case_dir / "Fluid")], None, case_dir / "log.fluid"),
                    (["ccx_preCICE", "-i", "thermowell", "-precice-participant", "Solid"], str(case_dir / "Solid"), case_dir / "log.solid"),
                ])

            publish_progress(job_id, "POST_PROCESSING", 92.0)
            artifacts = analyze_thermowell_viv(case_dir, spec)

        elif case_type == "stl_spool_des":
            stl_cfg = spec.get("stl_spool_spec") or {}
            stl_src = stl_path(owner, stl_cfg["stl_filename"])
            stl_bytes = stl_src.read_bytes()
            ic = build_stl_snappy_case(case_dir, spec, stl_bytes=stl_bytes, mpi_procs=settings.openfoam_mpi_procs)
            qa_metrics = {"stl_qa": ic["stl_qa"], "passed": None, "mode": "synthetic_regression" if dry_run else "mesh_not_yet_run"}
            publish_progress(job_id, "MESH_QA_UNVERIFIED", 20.0, qa_metrics, qa_metrics=qa_metrics)
            if dry_run:
                if not _run_dry_telemetry(job_id, end_time):
                    return {"job_id": job_id, "stage": "CANCELLED"}
                synthesize_benchmark_force_dat(case_dir, spec)
            else:
                run_command(job_id, ["blockMesh", "-case", str(case_dir)], case_dir)
                run_command(job_id, ["snappyHexMesh", "-overwrite", "-case", str(case_dir)], case_dir)
                qa_metrics = run_check_mesh_gate(job_id, case_dir)
                run_command(job_id, ["decomposePar", "-force", "-case", str(case_dir)], case_dir)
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
                    "passed": None,
                    "mode": "synthetic_regression",
                    "mesh_orientation_qa": ic["mesh_orientation_qa"],
                }
                publish_progress(job_id, "MESH_QA_UNVERIFIED", 18.0, qa_metrics, qa_metrics=qa_metrics)
                if spec.get("run_precursor_rans", True):
                    publish_progress(job_id, "PRECURSOR_RANS", 22.0, {"solver": "simpleFoam (kOmegaSST)"})
                    time.sleep(0.25)
                if not _run_dry_telemetry(job_id, end_time):
                    return {"job_id": job_id, "stage": "CANCELLED"}
                synthesize_benchmark_force_dat(case_dir, spec)
            else:
                publish_progress(job_id, "MESHING", 12.0)
                run_command(job_id, ["blockMesh", "-case", str(case_dir)], case_dir)
                qa_metrics = run_check_mesh_gate(job_id, case_dir)
                qa_metrics["mesh_orientation_qa"] = ic["mesh_orientation_qa"]
                publish_progress(job_id, "MESH_QA_PASSED", 19.0, qa_metrics, qa_metrics=qa_metrics)
                run_command(job_id, ["decomposePar", "-force", "-case", str(case_dir)], case_dir)
                if spec.get("run_precursor_rans", True):
                    publish_progress(job_id, "PRECURSOR_RANS", 21.0, {"solver": "simpleFoam (kOmegaSST)"})
                    _run_simplefoam_precursor(job_id, case_dir, settings.openfoam_mpi_procs)
                if not _stream_openfoam_solver(job_id, case_dir, "pimpleFoam", end_time, settings.openfoam_mpi_procs):
                    return {"job_id": job_id, "stage": "CANCELLED"}

            publish_progress(job_id, "POST_PROCESSING", 92.0)
            artifacts = export_fea_packages(case_dir, spec)

        check_cancel(job_id)
        run_kind = "SYNTHETIC_REGRESSION" if dry_run else "LIVE_SOLVER"
        artifacts["summary"]["run_kind"] = run_kind
        (case_dir / "RUN_PROVENANCE.json").write_text(json.dumps({"job_id": job_id, "run_kind": run_kind,
            "engineering_qualified": False, "mesh_qa": qa_metrics}, indent=2))
        # Persist provenance inside the report, not only the API wrapper.
        for name in ("psd_spectra.json", "fip_spl_report.json", "viv_fatigue_report.json"):
            report = case_dir / "exports" / name
            if report.exists():
                payload = json.loads(report.read_text())
                payload["run_kind"] = run_kind
                report.write_text(json.dumps(payload, indent=2))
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

    except JobCancelled:
        finish_cancel(job_id)
        return {"job_id": job_id, "stage": "CANCELLED"}
    except Exception as exc:
        try:
            publish_progress(job_id, "FAILED", 0.0, {"error": type(exc).__name__}, error_message=type(exc).__name__)
        except JobCancelled:
            finish_cancel(job_id)
            return {"job_id": job_id, "stage": "CANCELLED"}
        raise

    finally:
        stop_watchdog(watchdog)
