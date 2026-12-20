from sqlalchemy import update

from app.celery_app import celery_app
from app.db import db_session
from app.models import ScreeningBatch, ScreeningLineRecord
from app.schemas import LineScreeningInput
from app.services.ei_screening import screen_line
from app.resource_security import audit
from app.tasks.worker_watchdog import start_watchdog, stop_watchdog


@celery_app.task(name="ei.screen_batch", bind=True)
def screen_batch(self, batch_id: str, lines_payload: list[dict], source_name: str = "manual") -> list[dict]:
    with db_session() as db:
        batch = db.get(ScreeningBatch, batch_id)
        if batch is None:
            # CLI benchmark execution is retained, but unowned results are not exposed by HTTP.
            batch = ScreeningBatch(id=batch_id, source_name=source_name, line_count=len(lines_payload),
                                   task_id=self.request.id, status="QUEUED")
            db.add(batch)
            db.flush()
        if batch.task_id not in (None, self.request.id):
            return []
        claimed = db.execute(update(ScreeningBatch).where(ScreeningBatch.id == batch_id,
                             ScreeningBatch.status == "QUEUED").values(status="RUNNING")).rowcount
        if not claimed:
            return [line.result_json for line in batch.lines] if batch.status == "SUCCESS" else []
    watchdog = None
    try:
        watchdog = start_watchdog("screening", batch_id)
        results = [screen_line(LineScreeningInput.model_validate(raw)).model_dump() for raw in lines_payload]
        with db_session() as db:
            batch = db.get(ScreeningBatch, batch_id)
            batch.line_count = len(results)
            batch.escalated_count = sum(r["escalate_to_cfd"] for r in results)
            batch.status = "SUCCESS"
            for r in results:
                db.add(ScreeningLineRecord(batch_id=batch_id, line_id=r["line_id"], fit_lof=r["fit_lof"],
                       aiv_lof=r["aiv_lof"], aiv_pwl_db=r["aiv_pwl_db"], fip_lockin_risk=r["fip_lockin_risk"],
                       escalate_to_cfd=r["escalate_to_cfd"], result_json=r))
            audit(db, batch.owner or "worker", "SCREENING_COMPLETED", batch_id)
        return results
    except Exception:
        with db_session() as db:
            batch = db.get(ScreeningBatch, batch_id)
            batch.status = "FAILURE"
            audit(db, batch.owner or "worker", "SCREENING_FAILED", batch_id)
        raise

    finally:
        stop_watchdog(watchdog)
