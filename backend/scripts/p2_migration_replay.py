"""Run on a DISPOSABLE empty database URL; preserve actual pre-P2 rows across migrations."""
import json
import os
import subprocess
import sys

from sqlalchemy import create_engine, text

url = os.environ["DATABASE_URL"]
engine = create_engine(url)


def alembic(*args):
    subprocess.run([sys.executable, "-m", "alembic", *args], check=True)


alembic("upgrade", "0003_nullable_fit")
with engine.begin() as conn:
    conn.execute(text("INSERT INTO screening_batches (id, source_name, line_count) VALUES ('legacy-batch','legacy',1)"))
    conn.execute(text("INSERT INTO screening_lines (batch_id,line_id,fit_lof,result_json) VALUES "
                      "('legacy-batch','legacy-line',NULL,'{}')"))
    conn.execute(text("INSERT INTO cfd_jobs (job_id,line_id,case_type,stage,spec_json) VALUES "
                      "('legacy-job','legacy-line','elbow_fit_des','COMPLETED','{}')"))
alembic("upgrade", "head")
alembic("check")
with engine.connect() as conn:
    legacy = conn.execute(text("SELECT b.owner,l.fit_lof,l.line_id FROM screening_batches b JOIN screening_lines l ON b.id=l.batch_id")).one()
    job = conn.execute(text("SELECT owner,run_kind,stage FROM cfd_jobs WHERE job_id='legacy-job'")).one()
    assert tuple(legacy)==(None,None,"legacy-line") and tuple(job)==(None,None,"COMPLETED")
alembic("downgrade", "0003_nullable_fit")
alembic("upgrade", "head")
alembic("check")
with engine.connect() as conn:
    assert conn.execute(text("SELECT count(*) FROM screening_lines")).scalar()==1
    assert conn.execute(text("SELECT count(*) FROM cfd_jobs")).scalar()==1
with engine.begin() as conn:
    conn.execute(text("UPDATE cfd_jobs SET owner='test-engineer' WHERE job_id='legacy-job'"))
# Deliberate refusal: authorization metadata must not be silently discarded.
attempt=subprocess.run([sys.executable,"-m","alembic","downgrade","0003_nullable_fit"],capture_output=True,text=True)
assert attempt.returncode!=0 and "Export owned resources" in attempt.stderr
with engine.connect() as conn:
    assert conn.execute(text("SELECT owner FROM cfd_jobs")).scalar()=="test-engineer"
print(json.dumps({"dialect":engine.dialect.name,"preexisting_nullable_screening_line_preserved":True,
                  "legacy_job_preserved_unowned":True,"downgrade_upgrade_preserved_records":True,
                  "owned_downgrade_refused":True,"schema_drift":False}))
