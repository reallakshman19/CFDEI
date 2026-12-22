"""An owned persisted job supplies its own mesh provenance, not a current UI draft."""
from contextlib import contextmanager
from types import SimpleNamespace

from app.api import jobs
from app.job_state import snapshot


def test_authenticated_status_and_socket_snapshot_keep_same_case_receipt(monkeypatch):
    qa = dict(passed=True, cells=2080, min_volume_m3=1e-7, max_non_orthogonality_deg=31.)
    rec = SimpleNamespace(job_id="h3-fixture", line_id="A1", case_type="elbow_fit_des",
                          stage="MESH_QA_PASSED", progress_pct=20., spec_json={"mesh_profile": "coarse"},
                          qa_metrics_json=qa, telemetry_json={"note": "mesh only"}, run_kind="LIVE_SOLVER")
    db = object()

    @contextmanager
    def mock_session():
        yield db

    def mock_owned(db_arg, model, job_id, actor):
        assert model is jobs.CfdJobRecord
        assert (db_arg, job_id, actor) == (db, rec.job_id, "owner")
        return rec

    monkeypatch.setattr(jobs,"db_session",mock_session)
    monkeypatch.setattr(jobs,"owned",mock_owned)
    status = jobs.get_job_status(rec.job_id,{"sub":"owner"}).model_dump()
    ws = snapshot(rec)
    for payload in (status, ws):
        assert payload["job_id"] == rec.job_id
        assert payload["case_type"] == rec.case_type
        assert payload["mesh_profile"] == "coarse"
        assert payload["qa_metrics"] == qa
        assert payload["run_kind"] == "LIVE_SOLVER"
        assert payload["stage"] != "COMPLETED"
    rec.spec_json = {}
    rec.qa_metrics_json = {"passed":None,"mode":"synthetic_regression"}
    rec.stage = "MESH_QA_UNVERIFIED"
    rec.run_kind = "SYNTHETIC_REGRESSION"
    for payload in (jobs.get_job_status(rec.job_id,{"sub":"owner"}).model_dump(),snapshot(rec)):
        assert payload["mesh_profile"] is None
        assert payload["qa_metrics"]["passed"] is None
        assert payload["run_kind"] == "SYNTHETIC_REGRESSION"
