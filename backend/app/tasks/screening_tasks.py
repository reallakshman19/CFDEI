from app.celery_app import celery_app
from app.db import db_session
from app.models import ScreeningBatch, ScreeningLineRecord
from app.schemas import LineScreeningInput
from app.services.ei_screening import screen_line


@celery_app.task(name="ei.screen_batch")
def screen_batch(batch_id: str, lines_payload: list[dict], source_name: str = "manual") -> list[dict]:
    results = []
    escalated = 0
    for raw in lines_payload:
        inp = LineScreeningInput.model_validate(raw)
        res = screen_line(inp)
        if res.escalate_to_cfd:
            escalated += 1
        results.append(res.model_dump())

    with db_session() as db:
        batch = db.get(ScreeningBatch, batch_id)
        if batch is None:
            batch = ScreeningBatch(
                id=batch_id,
                source_name=source_name,
                line_count=len(results),
                escalated_count=escalated,
            )
            db.add(batch)
        else:
            batch.line_count = len(results)
            batch.escalated_count = escalated

        for r in results:
            db.add(
                ScreeningLineRecord(
                    batch_id=batch_id,
                    line_id=r["line_id"],
                    fit_lof=r["fit_lof"],
                    aiv_lof=r["aiv_lof"],
                    aiv_pwl_db=r["aiv_pwl_db"],
                    fip_lockin_risk=r["fip_lockin_risk"],
                    escalate_to_cfd=r["escalate_to_cfd"],
                    result_json=r,
                )
            )
    return results
