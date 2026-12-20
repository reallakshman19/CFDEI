"""Detect a local worker-child loss even if Celery acknowledges the killed task."""
import os
from pathlib import Path
import subprocess
import sys
import time


def start_watchdog(kind: str, key: str):
    return subprocess.Popen(
        [sys.executable, "-m", "app.tasks.worker_watchdog", kind, key, str(os.getpid())],
        cwd=Path(__file__).resolve().parents[2], start_new_session=True,
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )


def stop_watchdog(watcher):
    if watcher is not None:
        watcher.terminate()
        try:
            watcher.wait(timeout=2)
        except subprocess.TimeoutExpired:
            watcher.kill()
            watcher.wait()


def main():
    kind, key, parent = sys.argv[1:]
    while os.getppid() == int(parent):
        time.sleep(.25)
    # Child solver supervisors stop sessions on parent death; allow cleanup before terminal status.
    time.sleep(3)
    from sqlalchemy import update
    from app.db import db_session
    from app.models import ScreeningBatch, CfdJobRecord
    from app.resource_security import audit
    from app.job_state import ACTIVE
    with db_session() as db:
        if kind == "cfd":
            rec = db.get(CfdJobRecord, key)
            if rec and rec.stage in ACTIVE | {"CANCEL_REQUESTED"}:
                stage = "CANCELLED" if rec.stage == "CANCEL_REQUESTED" else "FAILED"
                if db.execute(update(CfdJobRecord).where(CfdJobRecord.job_id == key,
                    CfdJobRecord.stage == rec.stage).values(stage=stage, error_message="Worker process lost")).rowcount:
                    audit(db, rec.owner or "worker", "WORKER_LOST", key, {"stage": stage})
        elif kind == "screening":
            rec = db.get(ScreeningBatch, key)
            if rec and db.execute(update(ScreeningBatch).where(ScreeningBatch.id == key,
                    ScreeningBatch.status == "RUNNING").values(status="FAILURE")).rowcount:
                audit(db, rec.owner or "worker", "WORKER_LOST", key)
    # No automatic retry: an unobserved remote solver or whole-host loss cannot be safely inferred.


if __name__ == "__main__":
    main()
