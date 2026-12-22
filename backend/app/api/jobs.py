from pathlib import Path
import json
import shutil
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from sqlalchemy import desc, select, update

from app.auth import require_user
from app.celery_app import celery_app
from app.config import settings
from app.db import db_session
from app.job_state import notify, request_cancel, snapshot
from app.models import CfdJobRecord
from app.resource_security import audit, contained, job_dir, owned, stl_path
from app.schemas import DesJobCreateRequest, JobStatusResponse, ReprocessRequest
from app.services.post_processor import export_fea_packages

router = APIRouter(prefix="/api/v1/jobs")
FILES = {"calculix": "calculix_loads.inp", "caesar_csv": "caesar_time_history.csv",
         "psd_json": "psd_spectra.json", "neutral_xml": "neutral_loads.xml",
         "fip_spl_json": "fip_spl_report.json", "viv_report_json": "viv_fatigue_report.json",
         "case_bundle_zip": "case_bundle.zip"}
REPORTS = ("psd_spectra.json", "fip_spl_report.json", "viv_fatigue_report.json")


@router.post("/des", status_code=202)
def submit_des_job(req: DesJobCreateRequest, user: dict = Depends(require_user)):
    actor = user["sub"]
    if req.stl_spool_spec is not None and not stl_path(actor, req.stl_spool_spec.stl_filename).is_file():
        raise HTTPException(404, "Uploaded STL not found")
    job_id = "job_" + uuid4().hex
    spec = req.model_dump(mode="json")
    run_kind = "SYNTHETIC_REGRESSION" if req.dry_run else "LIVE_SOLVER"
    with db_session() as db:
        db.add(CfdJobRecord(job_id=job_id, line_id=req.line_id, owner=actor, case_type=req.case_type,
                            stage="QUEUED", progress_pct=0, spec_json=spec, run_kind=run_kind))
        audit(db, actor, "JOB_SUBMITTED", job_id, {"run_kind": run_kind})
    try:
        # The status API reads the database. A result-backend subscription here
        # would keep the HTTP request waiting on Redis before publishing the job.
        transport = {**celery_app.conf.broker_transport_options,
                     "socket_connect_timeout": 2, "socket_timeout": 3}
        with celery_app.connection_for_write(transport_options=transport) as publisher:
            celery_app.send_task("ei.run_openfoam_des", args=[job_id, spec], task_id=job_id,
                                 queue="cfd", connection=publisher, ignore_result=True, retry=False)
    except Exception:
        with db_session() as db:
            db.execute(update(CfdJobRecord).where(CfdJobRecord.job_id == job_id, CfdJobRecord.stage == "QUEUED")
                       .values(stage="FAILED", error_message="Dispatch failed"))
            audit(db, actor, "JOB_DISPATCH_FAILED", job_id)
        raise HTTPException(503, "Solver queue unavailable")
    return {"job_id": job_id, "task_id": job_id, "case_type": req.case_type,
            "run_kind": run_kind, "ws_url": f"/ws/jobs/{job_id}"}


@router.get("")
def list_des_jobs(limit: int = Query(30, ge=1, le=100), user: dict = Depends(require_user)):
    with db_session() as db:
        rows = db.scalars(select(CfdJobRecord).where(CfdJobRecord.owner == user["sub"])
                          .order_by(desc(CfdJobRecord.created_at)).limit(limit)).all()
        return [{"job_id": row.job_id, "line_id": row.line_id, "case_type": row.case_type,
                 "run_kind": row.run_kind, "stage": row.stage, "progress_pct": row.progress_pct,
                 "qa_metrics": row.qa_metrics_json, "created_at": row.created_at.isoformat()} for row in rows]


@router.get("/{job_id}", response_model=JobStatusResponse)
def get_job_status(job_id: str, user: dict = Depends(require_user)):
    with db_session() as db:
        rec = owned(db, CfdJobRecord, job_id, user["sub"])
        # Raw Celery result/path is never returned. DB state is authoritative.
        state = {"COMPLETED": "SUCCESS", "FAILED": "FAILURE", "CANCELLED": "REVOKED", "QUEUED": "PENDING"}.get(rec.stage, "STARTED")
        artifacts = {}
        if rec.stage == "COMPLETED":
            for fmt in FILES:
                if artifact_file(rec, fmt).is_file():
                    artifacts[fmt] = True
        return JobStatusResponse(job_id=job_id, line_id=rec.line_id, case_type=rec.case_type,
                                 celery_state=state, stage=rec.stage, progress_pct=rec.progress_pct,
                                 latest_telemetry=rec.telemetry_json, artifacts=artifacts,
                                 run_kind=rec.run_kind, mesh_profile=(rec.spec_json or {}).get("mesh_profile"),
                                 qa_metrics=rec.qa_metrics_json)


@router.post("/{job_id}/cancel")
def cancel_des_job(job_id: str, user: dict = Depends(require_user)):
    with db_session() as db:
        rec = owned(db, CfdJobRecord, job_id, user["sub"])
        status = request_cancel(db, rec)
        payload = snapshot(rec)
    notify(payload)
    return {"job_id": job_id, "status": status}


def artifact_file(rec, fmt):
    case = job_dir(rec.job_id)
    if fmt == "case_bundle_zip" or not rec.export_revision:
        return contained(case, "exports", FILES[fmt])
    return contained(case, "revisions", rec.export_revision, "exports", FILES[fmt])


def completed(db, job_id, actor):
    rec = owned(db, CfdJobRecord, job_id, actor)
    if rec.stage != "COMPLETED":
        raise HTTPException(409, "Job artifacts are not complete")
    return rec


@router.post("/{job_id}/reprocess")
def reprocess_job_loads(job_id: str, req: ReprocessRequest, user: dict = Depends(require_user)):
    actor = user["sub"]
    revision = uuid4().hex
    with db_session() as db:
        rec = completed(db, job_id, actor)
        if rec.case_type not in {"elbow_fit_des", "stl_spool_des"}:
            raise HTTPException(422, "Only force histories support load reprocessing")
        spec = {**rec.spec_json, **req.model_dump(mode="json")}
        if (req.burn_in_s >= spec["sim_duration_s"] or req.lowpass_cutoff_hz >= req.target_fs_hz/2
                or spec["sim_duration_s"] * req.target_fs_hz > settings.max_history_samples):
            raise HTTPException(422, "Invalid filter, burn-in or sample quota")
        if not db.execute(update(CfdJobRecord).where(CfdJobRecord.job_id == job_id,
                          CfdJobRecord.stage == "COMPLETED").values(stage="REPROCESSING")).rowcount:
            raise HTTPException(409, "Job is already being changed")
        run_kind = rec.run_kind
        audit(db, actor, "REPROCESS_STARTED", job_id, {"revision": revision})
    case = job_dir(job_id)
    dest = contained(case, "revisions", revision, "exports")
    try:
        artifacts = export_fea_packages(case, spec, export_dir=dest)
        summary = {**artifacts["summary"], "run_kind": run_kind, "export_revision": revision,
                   "bundle_kind": "original_solver_case"}
        (dest / "psd_spectra.json").write_text(json.dumps(summary, indent=2))
        with db_session() as db:
            rec = owned(db, CfdJobRecord, job_id, actor)
            rec.spec_json = spec
            rec.export_revision = revision
            rec.stage = "COMPLETED"
            audit(db, actor, "REPROCESS_COMPLETED", job_id, {"revision": revision})
        return summary
    except Exception as exc:
        shutil.rmtree(dest.parent, ignore_errors=True)
        with db_session() as db:
            rec = owned(db, CfdJobRecord, job_id, actor)
            rec.stage = "COMPLETED"  # original immutable revision remains valid
            audit(db, actor, "REPROCESS_FAILED", job_id, {"revision": revision})
        raise HTTPException(400, "Reprocess failed; original exports retained") from exc


@router.get("/{job_id}/report")
@router.get("/{job_id}/psd")
def get_job_report(job_id: str, user: dict = Depends(require_user)):
    with db_session() as db:
        rec = completed(db, job_id, user["sub"])
        for fmt, name in FILES.items():
            if name in REPORTS:
                path = artifact_file(rec, fmt)
                if path.is_file():
                    return {**json.loads(path.read_text()), "run_kind": rec.run_kind or "LEGACY_UNVERIFIED"}
    raise HTTPException(404, "Analysis report not ready")


@router.get("/{job_id}/export/{fmt}")
def download_fea_export(job_id: str, fmt: str, user: dict = Depends(require_user)):
    if fmt not in FILES:
        raise HTTPException(400, "Unsupported export format")
    with db_session() as db:
        rec = completed(db, job_id, user["sub"])
        target = artifact_file(rec, fmt)
        if not target.is_file():
            raise HTTPException(404, "Export artifact not ready")
        rec_run_kind = rec.run_kind or "LEGACY_UNVERIFIED"
        audit(db, user["sub"], "EXPORT_DOWNLOADED", job_id, {"format": fmt})
    name = f"{rec_run_kind}_{job_id}_{Path(target).name}"
    return FileResponse(target, filename=name, headers={"Cache-Control": "private, no-store"})
