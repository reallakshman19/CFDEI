import asyncio
import json
from contextlib import asynccontextmanager
from pathlib import Path
from uuid import uuid4

import redis.asyncio as aioredis
from fastapi import Depends, FastAPI, File, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy import desc, select

from app.auth import create_access_token, require_user, verify_access_token
from app.celery_app import celery_app
from app.config import settings
from app.db import db_session, init_db
from app.models import AuditLog, CfdJobRecord, ScreeningBatch, ScreeningLineRecord
from app.schemas import (
    DesJobCreateRequest,
    JobStatusResponse,
    LineScreeningInput,
    LoginRequest,
    ReprocessRequest,
)
from app.services.importers import parse_line_list_file, parse_piping_topology_xml
from app.services.snappy_builder import inspect_stl_bytes
from app.services.post_processor import export_fea_packages


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(title="EI Piping Vibration & OpenFOAM CFD/FSI Platform", version="1.4.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

redis_async = aioredis.from_url(settings.redis_url, decode_responses=True)


@app.get("/health")
async def health() -> dict:
    await redis_async.ping()
    return {"status": "ok", "auth_enabled": settings.auth_enabled}


@app.post("/api/v1/auth/token")
async def login(req: LoginRequest) -> dict:
    if req.username != settings.admin_username or req.password != settings.admin_password:
        raise HTTPException(status_code=401, detail="Invalid credentials")
    token = create_access_token(subject=req.username)
    return {"access_token": token, "token_type": "bearer", "username": req.username}


@app.post("/api/v1/screening/ei")
async def submit_ei_screening(lines: list[LineScreeningInput], _user: dict = Depends(require_user)) -> dict:
    batch_id = f"batch_{uuid4().hex[:10]}"
    task = celery_app.send_task(
        "ei.screen_batch",
        args=[batch_id, [line.model_dump() for line in lines], "api_json"],
        queue="screening",
    )
    return {"batch_id": batch_id, "task_id": task.id, "line_count": len(lines), "status": "QUEUED"}


@app.post("/api/v1/screening/upload/csv")
async def upload_line_list_csv(file: UploadFile = File(...), _user: dict = Depends(require_user)) -> dict:
    raw = await file.read()
    try:
        items = parse_line_list_file(file.filename or "lines.csv", raw)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Line-list parse error: {exc}") from exc

    batch_id = f"batch_{uuid4().hex[:10]}"
    task = celery_app.send_task(
        "ei.screen_batch",
        args=[batch_id, [i.model_dump() for i in items], file.filename or "upload.csv"],
        queue="screening",
    )
    return {"batch_id": batch_id, "task_id": task.id, "line_count": len(items), "status": "QUEUED"}


@app.get("/api/v1/screening/ei/{task_id}")
async def get_screening_result(task_id: str, _user: dict = Depends(require_user)) -> dict:
    res = celery_app.AsyncResult(task_id)
    return {
        "task_id": task_id,
        "status": res.status,
        "results": res.result if res.ready() else None,
    }


@app.get("/api/v1/screening/batches")
async def list_screening_batches(limit: int = 25, _user: dict = Depends(require_user)) -> list[dict]:
    with db_session() as db:
        rows = db.scalars(select(ScreeningBatch).order_by(desc(ScreeningBatch.created_at)).limit(limit)).all()
        return [
            {
                "batch_id": r.id,
                "source_name": r.source_name,
                "line_count": r.line_count,
                "escalated_count": r.escalated_count,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]


@app.get("/api/v1/screening/batches/{batch_id}")
async def get_screening_batch(batch_id: str, _user: dict = Depends(require_user)) -> dict:
    with db_session() as db:
        batch = db.get(ScreeningBatch, batch_id)
        if batch is None:
            raise HTTPException(status_code=404, detail="Screening batch not found")
        lines = db.scalars(select(ScreeningLineRecord).where(ScreeningLineRecord.batch_id == batch_id)).all()
        return {
            "batch_id": batch.id,
            "source_name": batch.source_name,
            "created_at": batch.created_at.isoformat(),
            "results": [l.result_json for l in lines],
        }


@app.post("/api/v1/topology/upload/stl")
async def upload_spool_stl(file: UploadFile = File(...), user: dict = Depends(require_user)) -> dict:
    raw = await file.read()
    try:
        qa = inspect_stl_bytes(raw)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"STL parse error: {exc}") from exc
    stl_dir = settings.cases_root / "_uploaded_stls"
    stl_dir.mkdir(parents=True, exist_ok=True)
    safe_name = Path(file.filename or "spool.stl").name
    (stl_dir / safe_name).write_bytes(raw)
    with db_session() as db:
        db.add(AuditLog(actor=user["sub"], action="UPLOAD_STL", resource_id=safe_name, details_json=qa))
    return {"filename": safe_name, **qa}


@app.get("/api/v1/audit")
async def list_audit_logs(limit: int = 50, _user: dict = Depends(require_user)) -> list[dict]:
    with db_session() as db:
        rows = db.scalars(select(AuditLog).order_by(desc(AuditLog.created_at)).limit(limit)).all()
        return [
            {"id": r.id, "actor": r.actor, "action": r.action, "resource_id": r.resource_id, "details": r.details_json, "created_at": r.created_at.isoformat()}
            for r in rows
        ]


@app.post("/api/v1/topology/upload/xml")
async def upload_piping_xml(file: UploadFile = File(...), _user: dict = Depends(require_user)) -> dict:
    raw = await file.read()
    try:
        return parse_piping_topology_xml(raw)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Piping XML parse error: {exc}") from exc


@app.post("/api/v1/jobs/des", status_code=202)
async def submit_des_job(req: DesJobCreateRequest, _user: dict = Depends(require_user)) -> dict:
    safe_line = "".join(c if c.isalnum() or c in "-_" else "_" for c in req.line_id)
    job_id = f"{safe_line}_{uuid4().hex[:8]}"
    spec_dict = req.model_dump()

    with db_session() as db:
        db.add(
            CfdJobRecord(
                job_id=job_id,
                line_id=req.line_id,
                case_type=req.case_type,
                stage="QUEUED",
                progress_pct=0.0,
                spec_json=spec_dict,
            )
        )

    await redis_async.set(
        f"job:{job_id}:state",
        json.dumps({"job_id": job_id, "stage": "QUEUED", "progress_pct": 0.0}),
        ex=86400 * 7,
    )
    task = celery_app.send_task(
        "ei.run_openfoam_des",
        args=[job_id, spec_dict],
        task_id=job_id,
        queue="cfd",
    )
    return {"job_id": job_id, "task_id": task.id, "case_type": req.case_type, "ws_url": f"/ws/jobs/{job_id}"}


@app.get("/api/v1/jobs")
async def list_des_jobs(limit: int = 30, _user: dict = Depends(require_user)) -> list[dict]:
    with db_session() as db:
        rows = db.scalars(select(CfdJobRecord).order_by(desc(CfdJobRecord.created_at)).limit(limit)).all()
        return [
            {
                "job_id": r.job_id,
                "line_id": r.line_id,
                "case_type": r.case_type,
                "stage": r.stage,
                "progress_pct": r.progress_pct,
                "qa_metrics": r.qa_metrics_json,
                "created_at": r.created_at.isoformat(),
            }
            for r in rows
        ]


@app.get("/api/v1/jobs/{job_id}", response_model=JobStatusResponse)
async def get_job_status(job_id: str, _user: dict = Depends(require_user)) -> JobStatusResponse:
    res = celery_app.AsyncResult(job_id)
    cached = await redis_async.get(f"job:{job_id}:state")
    state = json.loads(cached) if cached else {}

    with db_session() as db:
        rec = db.get(CfdJobRecord, job_id)
        db_stage = rec.stage if rec else res.status
        db_pct = rec.progress_pct if rec else 0.0
        db_artifacts = rec.artifacts_json if rec else None
        db_line = rec.line_id if rec else None
        db_case_type = rec.case_type if rec else None

    return JobStatusResponse(
        job_id=job_id,
        line_id=db_line,
        case_type=db_case_type,
        celery_state=res.status,
        stage=state.get("stage", db_stage),
        progress_pct=float(state.get("progress_pct", db_pct)),
        latest_telemetry=state.get("telemetry"),
        artifacts=db_artifacts or (res.result if res.successful() else None),
    )


@app.post("/api/v1/jobs/{job_id}/cancel")
async def cancel_des_job(job_id: str, _user: dict = Depends(require_user)) -> dict:
    await redis_async.set(f"job:{job_id}:cancel", "1", ex=3600)
    celery_app.control.revoke(job_id, terminate=True)
    with db_session() as db:
        rec = db.get(CfdJobRecord, job_id)
        if rec is not None and rec.stage not in {"COMPLETED", "FAILED"}:
            rec.stage = "CANCELLED"
    return {"job_id": job_id, "status": "CANCEL_REQUESTED"}


@app.post("/api/v1/jobs/{job_id}/reprocess")
async def reprocess_job_loads(
    job_id: str,
    req: ReprocessRequest,
    _user: dict = Depends(require_user),
) -> dict:
    case_dir = settings.cases_root / job_id
    if not case_dir.exists():
        raise HTTPException(status_code=404, detail="Case directory not found")

    with db_session() as db:
        rec = db.get(CfdJobRecord, job_id)
        if rec is None:
            raise HTTPException(status_code=404, detail="Job metadata not found in database")
        updated_spec = dict(rec.spec_json)
        updated_spec["burn_in_s"] = req.burn_in_s
        updated_spec["lowpass_cutoff_hz"] = req.lowpass_cutoff_hz
        updated_spec["target_fs_hz"] = req.target_fs_hz
        updated_spec["plant_rotation_deg"] = req.plant_rotation_deg.model_dump()

        try:
            artifacts = export_fea_packages(case_dir, updated_spec)
        except Exception as exc:
            raise HTTPException(status_code=400, detail=f"Reprocess failed: {exc}") from exc

        rec.spec_json = updated_spec
        rec.artifacts_json = {**(rec.artifacts_json or {}), **{k: v for k, v in artifacts.items() if k != "summary"}}

    return artifacts["summary"]


@app.get("/api/v1/jobs/{job_id}/report")
async def get_job_report(job_id: str, _user: dict = Depends(require_user)) -> dict:
    """Return primary analysis report JSON regardless of case_type (FIT PSD / FIP SPL / VIV Fatigue)."""
    export_dir = settings.cases_root / job_id / "exports"
    for fname in ("psd_spectra.json", "fip_spl_report.json", "viv_fatigue_report.json"):
        p = export_dir / fname
        if p.exists():
            return json.loads(p.read_text(encoding="utf-8"))
    raise HTTPException(status_code=404, detail="Analysis report not ready")


@app.get("/api/v1/jobs/{job_id}/psd")
async def get_job_psd(job_id: str, _user: dict = Depends(require_user)) -> dict:
    return await get_job_report(job_id, _user)


@app.get("/api/v1/jobs/{job_id}/export/{fmt}")
async def download_fea_export(
    job_id: str,
    fmt: str,
    token: str | None = Query(default=None),
):
    if settings.auth_enabled:
        if not token:
            raise HTTPException(status_code=401, detail="Missing token query parameter")
        try:
            verify_access_token(token)
        except ValueError as exc:
            raise HTTPException(status_code=401, detail=str(exc)) from exc

    file_map = {
        "calculix": "exports/calculix_loads.inp",
        "caesar_csv": "exports/caesar_time_history.csv",
        "psd_json": "exports/psd_spectra.json",
        "neutral_xml": "exports/neutral_loads.xml",
        "fip_spl_json": "exports/fip_spl_report.json",
        "viv_report_json": "exports/viv_fatigue_report.json",
        "case_bundle_zip": "exports/case_bundle.zip",
    }
    if fmt not in file_map:
        raise HTTPException(status_code=400, detail="Unsupported export format")
    target = settings.cases_root / job_id / file_map[fmt]
    if not target.exists():
        raise HTTPException(status_code=404, detail="Export artifact not ready")
    return FileResponse(path=target, filename=f"{job_id}_{Path(file_map[fmt]).name}")


@app.websocket("/ws/jobs/{job_id}")
async def job_telemetry_ws(websocket: WebSocket, job_id: str, token: str | None = None):
    if settings.auth_enabled:
        if not token:
            await websocket.close(code=1008)
            return
        try:
            verify_access_token(token)
        except ValueError:
            await websocket.close(code=1008)
            return

    await websocket.accept()
    pubsub = redis_async.pubsub()
    channel = f"job:{job_id}:events"
    await pubsub.subscribe(channel)

    try:
        snapshot = await redis_async.get(f"job:{job_id}:state")
        if snapshot:
            await websocket.send_text(snapshot)

        while True:
            msg = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if msg and msg.get("data"):
                await websocket.send_text(msg["data"])
                payload = json.loads(msg["data"])
                if payload.get("stage") in {"COMPLETED", "FAILED", "CANCELLED"}:
                    break
            else:
                await websocket.send_json({"type": "heartbeat"})
            await asyncio.sleep(0.05)
    except WebSocketDisconnect:
        pass
    finally:
        await pubsub.unsubscribe(channel)
        await pubsub.close()
