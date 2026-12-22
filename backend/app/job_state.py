"""Persist state transitions before optional Redis telemetry; database is authoritative."""
import json
import logging

import redis
from sqlalchemy import update

from app.config import settings
from app.db import db_session
from app.models import CfdJobRecord
from app.resource_security import audit

log = logging.getLogger(__name__)
redis_sync = redis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=1, socket_timeout=1)
TERMINAL = {"COMPLETED", "FAILED", "CANCELLED"}
ACTIVE = {"BUILDING_CASE", "CASE_GENERATED", "MESHING", "MESH_QA_PASSED", "MESH_QA_UNVERIFIED",
          "PRECURSOR_RANS", "RUNNING_SOLVER", "POST_PROCESSING", "SOLVER_QUALIFICATION_PENDING"}


class JobCancelled(Exception):
    pass


def snapshot(rec):
    return {"job_id": rec.job_id, "stage": rec.stage, "progress_pct": rec.progress_pct,
            "run_kind": rec.run_kind or "LEGACY_UNVERIFIED", "telemetry": rec.telemetry_json or {},
            "case_type": rec.case_type, "mesh_profile": (rec.spec_json or {}).get("mesh_profile"),
            "qa_metrics": rec.qa_metrics_json}


def notify(payload):
    # Notification is advisory only. Lost/out-of-order messages cannot alter persisted state.
    try:
        redis_sync.publish(f"job:{payload['job_id']}:events", json.dumps(payload))
    except redis.RedisError:
        log.warning("Redis notification unavailable for job %s", payload["job_id"])


def claim(job_id):
    with db_session() as db:
        changed = db.execute(update(CfdJobRecord).where(CfdJobRecord.job_id == job_id,
                            CfdJobRecord.stage == "QUEUED").values(stage="BUILDING_CASE", progress_pct=5)).rowcount
        if not changed:
            return None
        rec = db.get(CfdJobRecord, job_id)
        audit(db, rec.owner or "worker", "JOB_CLAIMED", job_id)
        payload, spec, owner = snapshot(rec), dict(rec.spec_json), rec.owner
    notify(payload)
    return spec, owner


def check_cancel(job_id):
    with db_session() as db:
        rec = db.get(CfdJobRecord, job_id)
        if rec is None or rec.stage in {"CANCEL_REQUESTED", "CANCELLED"}:
            raise JobCancelled(job_id)
        if rec.stage not in ACTIVE:
            raise RuntimeError(f"Job is no longer active: {rec.stage}")


def publish_progress(job_id, stage, progress_pct, telemetry=None, qa_metrics=None, artifacts=None, error_message=None):
    values = {"stage": stage, "progress_pct": round(progress_pct, 2), "telemetry_json": telemetry or {}}
    for field, value in (("qa_metrics_json", qa_metrics), ("artifacts_json", artifacts), ("error_message", error_message)):
        if value is not None:
            values[field] = value
    with db_session() as db:
        allowed = ACTIVE if stage != "CANCELLED" else {"CANCEL_REQUESTED"}
        changed = db.execute(update(CfdJobRecord).where(CfdJobRecord.job_id == job_id,
                            CfdJobRecord.stage.in_(allowed)).values(**values)).rowcount
        if not changed:
            raise JobCancelled(job_id)
        rec = db.get(CfdJobRecord, job_id)
        if stage in TERMINAL:
            audit(db, rec.owner or "worker", "JOB_" + stage, job_id)
        payload = snapshot(rec)
    notify(payload)


def request_cancel(db, rec):
    current = rec.stage
    if current in TERMINAL or current == "CANCEL_REQUESTED":
        return current
    if current == "REPROCESSING":
        return current
    target = "CANCELLED" if current == "QUEUED" else "CANCEL_REQUESTED"
    changed = db.execute(update(CfdJobRecord).where(CfdJobRecord.job_id == rec.job_id,
                         CfdJobRecord.stage == current).values(stage=target)).rowcount
    if not changed:
        db.refresh(rec)
        return request_cancel(db, rec)
    audit(db, rec.owner, "JOB_CANCEL_REQUESTED", rec.job_id, {"stage": target})
    return target


def finish_cancel(job_id):
    try:
        publish_progress(job_id, "CANCELLED", 0, {"note": "Worker stopped"})
    except JobCancelled:
        pass
