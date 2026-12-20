from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from sqlalchemy import desc, select

from app.auth import require_user
from app.celery_app import celery_app
from app.config import settings
from app.db import db_session
from app.models import AuditLog, ScreeningBatch
from app.resource_security import audit, owned, read_upload, stl_path
from app.schemas import LineScreeningInput
from app.services.importers import parse_line_list_file, parse_piping_topology_xml
from app.services.stl_inspector import inspect_stl_bytes

router = APIRouter(prefix="/api/v1")


def enqueue_screening(items, source, actor):
    if not 1 <= len(items) <= settings.max_screening_rows:
        raise HTTPException(422, "Line count outside configured quota")
    batch_id, task_id = f"batch_{uuid4().hex}", uuid4().hex
    with db_session() as db:
        db.add(ScreeningBatch(id=batch_id, owner=actor, task_id=task_id, status="QUEUED",
                             source_name=source, line_count=len(items)))
        audit(db, actor, "SCREENING_SUBMITTED", batch_id, {"line_count": len(items)})
    try:
        celery_app.send_task("ei.screen_batch", args=[batch_id, [i.model_dump() for i in items], source],
                             task_id=task_id, queue="screening")
    except Exception:
        with db_session() as db:
            rec = db.get(ScreeningBatch, batch_id)
            if rec.status == "QUEUED":
                rec.status = "FAILURE"
            audit(db, actor, "SCREENING_DISPATCH_FAILED", batch_id)
        raise HTTPException(503, "Screening queue unavailable")
    return {"batch_id": batch_id, "task_id": task_id, "line_count": len(items), "status": "QUEUED"}


@router.post("/screening/ei")
def submit_ei_screening(lines: list[LineScreeningInput], user: dict = Depends(require_user)):
    return enqueue_screening(lines, "api_json", user["sub"])


@router.post("/screening/upload/csv")
async def upload_line_list_csv(file: UploadFile = File(...), user: dict = Depends(require_user)):
    name, raw = await read_upload(file, {".csv", ".xlsx"})
    try:
        items = parse_line_list_file(name, raw)
    except (ValueError, UnicodeError, OSError) as exc:
        raise HTTPException(400, "Invalid line-list data") from exc
    except Exception as exc:
        raise HTTPException(400, "Unreadable line-list file") from exc
    return enqueue_screening(items, name, user["sub"])


@router.get("/screening/ei/{task_id}")
def get_screening_result(task_id: str, user: dict = Depends(require_user)):
    with db_session() as db:
        batch = db.scalar(select(ScreeningBatch).where(ScreeningBatch.task_id == task_id, ScreeningBatch.owner == user["sub"]))
        if batch is None:
            raise HTTPException(404, "Resource not found")
        return {"task_id": task_id, "status": batch.status, "results":
                [line.result_json for line in batch.lines] if batch.status == "SUCCESS" else None}


@router.get("/screening/batches")
def list_screening_batches(limit: int = Query(25, ge=1, le=100), user: dict = Depends(require_user)):
    with db_session() as db:
        rows = db.scalars(select(ScreeningBatch).where(ScreeningBatch.owner == user["sub"])
                          .order_by(desc(ScreeningBatch.created_at)).limit(limit)).all()
        return [{"batch_id": r.id, "source_name": r.source_name, "line_count": r.line_count,
                 "status": r.status, "escalated_count": r.escalated_count, "created_at": r.created_at.isoformat()} for r in rows]


@router.get("/screening/batches/{batch_id}")
def get_screening_batch(batch_id: str, user: dict = Depends(require_user)):
    with db_session() as db:
        batch = owned(db, ScreeningBatch, batch_id, user["sub"])
        return {"batch_id": batch.id, "source_name": batch.source_name, "status": batch.status,
                "created_at": batch.created_at.isoformat(), "results": [line.result_json for line in batch.lines]}


@router.post("/topology/upload/stl")
async def upload_spool_stl(file: UploadFile = File(...), user: dict = Depends(require_user)):
    name, raw = await read_upload(file, {".stl"})
    try:
        qa = inspect_stl_bytes(raw)
    except (ValueError, UnicodeError, OverflowError) as exc:
        raise HTTPException(400, "Invalid STL geometry") from exc
    file_id = uuid4().hex + ".stl"
    target = stl_path(user["sub"], file_id)
    target.parent.mkdir(parents=True, exist_ok=True)
    with target.open("xb") as stream:
        stream.write(raw)
    try:
        with db_session() as db:
            audit(db, user["sub"], "UPLOAD_STL", file_id, {"name": name, **qa})
    except Exception:
        target.unlink(missing_ok=True)
        raise
    return {"filename": file_id, "original_name": name, **qa}


@router.post("/topology/upload/xml")
async def upload_piping_xml(file: UploadFile = File(...), user: dict = Depends(require_user)):
    name, raw = await read_upload(file, {".xml"})
    try:
        result = parse_piping_topology_xml(raw)
    except Exception as exc:
        raise HTTPException(400, "Invalid or unsafe piping XML") from exc
    with db_session() as db:
        audit(db, user["sub"], "UPLOAD_XML", uuid4().hex, {"name": name, "lines": len(result["lines"])})
    return result


@router.get("/audit")
def list_audit_logs(limit: int = Query(50, ge=1, le=100), user: dict = Depends(require_user)):
    with db_session() as db:
        rows = db.scalars(select(AuditLog).where(AuditLog.actor == user["sub"])
                          .order_by(desc(AuditLog.created_at)).limit(limit)).all()
        return [{"id": r.id, "actor": r.actor, "action": r.action, "resource_id": r.resource_id,
                 "details": r.details_json, "created_at": r.created_at.isoformat()} for r in rows]
