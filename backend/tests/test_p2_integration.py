"""Actual PostgreSQL/Redis/Celery integration. Run with P2_INTEGRATION=1 and migrated DB."""
import io
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
import redis
from starlette.websockets import WebSocketDisconnect

from app.auth import create_access_token
from app.celery_app import celery_app
from app.config import settings
from app.db import db_session
from app.job_state import claim, publish_progress, JobCancelled, finish_cancel
from app.main import app
from app.models import AuditLog, CfdJobRecord, ScreeningBatch, ScreeningLineRecord
from app.resource_security import job_dir
from app.tasks.process_runner import run_commands

pytestmark = pytest.mark.skipif(os.getenv("P2_INTEGRATION") != "1", reason="Requires actual running PostgreSQL, Redis and workers")
STL = b"solid s\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid s\n"
CSV = b"Line_ID,Pipe_ID_mm,Wall_Thickness_mm\nP2-1,100,5\n"
JOB = {"line_id":"P2/plant", "pipe_id_m":.3048, "density_kg_m3":48.5, "viscosity_pa_s":1.45e-5,
       "inlet_velocity_m_s":22, "sim_duration_s":1.0, "burn_in_s":.2, "dry_run":True}
AUTH = {"Authorization": "Bearer " + create_access_token(settings.admin_username)} if os.getenv("P2_INTEGRATION")=="1" else {}
OTHER = {"Authorization": "Bearer " + create_access_token("other-engineer")} if AUTH else {}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def wait_for(c, job, stages, timeout=45):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        response=c.get(f"/api/v1/jobs/{job}",headers=AUTH)
        assert response.status_code==200,response.text
        data=response.json()
        if data["stage"] in stages:return data
        time.sleep(.15)
    pytest.fail(f"Job {job} not in {stages}: {data}")


def status(c, method, route, expected, **kwargs):
    r=c.request(method, route, **kwargs)
    assert r.status_code == expected, (route,r.status_code,r.text[:300])
    return r


@pytest.mark.parametrize("path",["/api/v1/jobs","/api/v1/screening/batches","/api/v1/audit",
                                  "/api/v1/jobs/missing","/api/v1/jobs/missing/report",
                                  "/api/v1/jobs/missing/export/calculix","/api/v1/screening/ei/missing"])
def test_http_auth(client,path):
    status(client,"GET",path,401)


@pytest.mark.parametrize("headers",[{"Authorization":"Bearer junk"},{"Authorization":"Bearer a.b.c"}])
def test_malformed_tokens(client,headers):
    status(client,"GET","/api/v1/jobs",401,headers=headers)


@pytest.mark.parametrize("name,body,route",[
    ("../escape.stl",STL,"stl"),("..\\escape.stl",STL,"stl"),("empty.stl",b"","stl"),
    ("partial.stl",STL.replace(b"endfacet\n",b""),"stl"),("nan.stl",STL.replace(b"vertex 1",b"vertex nan"),"stl"),
    ("degenerate.stl",STL.replace(b"vertex 1 0 0",b"vertex 0 0 0"),"stl"),
    ("bad.xml",b'<!DOCTYPE x [<!ENTITY a "evil">]><Line>&a;</Line>',"xml"),
    ("traversal.xml",b'<Root><Line id="L"><Elbow id="../evil"/></Line></Root>',"xml"),
    ("bad.csv",b"not,a,line\n1,2,3\n","csv"),
])
def test_unsafe_uploads(client,name,body,route):
    prefix="screening/upload" if route=="csv" else "topology/upload"
    status(client,"POST",f"/api/v1/{prefix}/{route}",400,headers=AUTH,files={"file":(name,body)})


def test_upload_limits(client):
    previous=settings.max_upload_bytes
    try:
        settings.max_upload_bytes=64
        status(client,"POST","/api/v1/topology/upload/stl",413,headers=AUTH,files={"file":("x.stl",STL)})
    finally:settings.max_upload_bytes=previous
    old=settings.max_request_bytes
    try:
        settings.max_request_bytes=64
        status(client,"POST","/api/v1/jobs/des",413,headers=AUTH,json=JOB)
    finally:settings.max_request_bytes=old


@pytest.mark.parametrize("change",[
    {"bends":[{"bend_id":"../evil"}]}, {"bends":[{"bend_id":"A","patch_name":"p; #include bad"}]},
    {"line_id":"a\nb"}, {"stl_spool_spec":{"stl_filename":"../../etc/passwd"}},
    {"sim_duration_s":1e9}, {"burn_in_s":2}, {"lowpass_cutoff_hz":200},
])
def test_job_validation(client,change):
    status(client,"POST","/api/v1/jobs/des",422,headers=AUTH,json={**JOB,**change})


def test_owner_and_real_stl(client):
    a=status(client,"POST","/api/v1/topology/upload/stl",200,headers=AUTH,files={"file":("same.stl",STL)}).json()
    binary=b"solid binary".ljust(80,b" ")+struct.pack("<I12fH",1,0,0,1,0,0,0,1,0,0,0,1,0,0)
    b=status(client,"POST","/api/v1/topology/upload/stl",200,headers=OTHER,files={"file":("same.stl",binary)}).json()
    assert a["filename"]!=b["filename"] and a["format"]=="ascii" and b["format"]=="binary"
    status(client,"POST","/api/v1/jobs/des",404,headers=OTHER,json={**JOB,"case_type":"stl_spool_des",
           "stl_spool_spec":{"stl_filename":a["filename"],"location_in_mesh":[0,0,0]}})
    # No synthetic geometry can stand in for absent upload.
    status(client,"POST","/api/v1/jobs/des",422,headers=AUTH,json={**JOB,"case_type":"stl_spool_des"})


def test_real_screening_four_jvms(client):
    tasks=[]
    for name,phase,p,t in (("methane","gas",20,40),("n-decane","liquid",20,40),
                          ("nitrogen","gas",10,20),("propane","gas",1,20)):
        row={"line_id":name,"fluid_type":phase,"composition":{name:1},"eos":"srk","press_bara":p,"temp_c":t,
             "mass_flow_kg_s":1,"pipe_id_m":.1,"wall_thickness_m":.005,"support_class":"medium_stiff"}
        created=status(client,"POST","/api/v1/screening/ei",200,headers=AUTH,json=[row]).json()
        tasks.append((created,row))
    evidence=[]
    for created,row in tasks:
        tid,bid=created["task_id"],created["batch_id"]
        status(client,"GET",f"/api/v1/screening/ei/{tid}",404,headers=OTHER)
        status(client,"GET",f"/api/v1/screening/batches/{bid}",404,headers=OTHER)
        result=celery_app.AsyncResult(tid).get(timeout=90)
        assert result[0]["thermo_engine"]=="neqsim" and result[0]["fit_lof"] is not None
        # Actual duplicate message delivery must not duplicate persisted lines.
        celery_app.send_task("ei.screen_batch",args=[bid,[row],"duplicate"],task_id=tid,queue="screening")
        response=status(client,"GET",f"/api/v1/screening/ei/{tid}",200,headers=AUTH).json()
        assert response["status"]=="SUCCESS" and len(response["results"])==1
        evidence.append({"batch_id":bid,"task_id":tid,"result":result[0]})
    time.sleep(1)
    with db_session() as db:
        for created,_ in tasks:
            assert len(db.get(ScreeningBatch,created["batch_id"]).lines)==1
    assert status(client,"GET","/api/v1/screening/batches",200,headers=OTHER).json()==[]
    print("REAL_NEQSIM_RESULTS "+json.dumps(evidence))


def test_job_lifecycle_and_artifact_ownership(client):
    created=status(client,"POST","/api/v1/jobs/des",202,headers=AUTH,json=JOB).json()
    job=created["job_id"]
    for route in (f"/{job}",f"/{job}/report",f"/{job}/export/calculix"):
        status(client,"GET","/api/v1/jobs"+route,404,headers=OTHER)
    status(client,"POST",f"/api/v1/jobs/{job}/cancel",404,headers=OTHER)
    status(client,"POST",f"/api/v1/jobs/{job}/reprocess",404,headers=OTHER,json={"burn_in_s":.2})
    status(client,"GET",f"/api/v1/jobs/{job}/export/calculix?token={AUTH['Authorization'][7:]}",401)
    with client.websocket_connect(f"/ws/jobs/{job}") as ws:
        ws.send_json({"type":"authenticate","token":OTHER["Authorization"][7:]})
        with pytest.raises(WebSocketDisconnect):ws.receive_json()
    with client.websocket_connect(f"/ws/jobs/{job}") as ws:
        ws.send_json({"type":"authenticate","token":AUTH["Authorization"][7:]})
        first=ws.receive_json()
        assert first["job_id"]==job and first["run_kind"]=="SYNTHETIC_REGRESSION"
    redis_client=redis.from_url(settings.redis_url)
    for _ in range(30):
        if redis_client.pubsub_numsub(f"job:{job}:events")[0][1]==0:break
        time.sleep(.1)
    assert redis_client.pubsub_numsub(f"job:{job}:events")[0][1]==0
    redis_client.set(f"job:{job}:state",json.dumps({"stage":"FAILED","progress_pct":0}))
    redis_client.close()
    result=wait_for(client,job,{"COMPLETED","FAILED"})
    assert result["stage"]=="COMPLETED",result
    assert result["run_kind"]=="SYNTHETIC_REGRESSION"
    report=status(client,"GET",f"/api/v1/jobs/{job}/report",200,headers=AUTH).json()
    assert report["run_kind"]=="SYNTHETIC_REGRESSION"
    content=status(client,"GET",f"/api/v1/jobs/{job}/export/calculix",200,headers=AUTH).content
    assert b"*AMPLITUDE" in content and b"SYNTHETIC_REGRESSION" in content
    original_hash=__import__("hashlib").sha256(content).hexdigest()
    duplicate=celery_app.send_task("ei.run_openfoam_des",args=[job,JOB],queue="cfd")
    assert duplicate.get(timeout=20)["stage"]=="DUPLICATE_OR_TERMINAL"
    assert __import__("hashlib").sha256(status(client,"GET",f"/api/v1/jobs/{job}/export/calculix",200,headers=AUTH).content).hexdigest()==original_hash
    # Cancel after completion must not overwrite it.
    assert status(client,"POST",f"/api/v1/jobs/{job}/cancel",200,headers=AUTH).json()["status"]=="COMPLETED"
    old=status(client,"GET",f"/api/v1/jobs/{job}/export/psd_json",200,headers=AUTH).content
    new=status(client,"POST",f"/api/v1/jobs/{job}/reprocess",200,headers=AUTH,json={"burn_in_s":.25}).json()
    assert new["export_revision"] and new["run_kind"]=="SYNTHETIC_REGRESSION"
    assert old!=status(client,"GET",f"/api/v1/jobs/{job}/export/psd_json",200,headers=AUTH).content
    # failed reprocess leaves published result alone
    status(client,"POST",f"/api/v1/jobs/{job}/reprocess",400,headers=AUTH,json={"burn_in_s":.9999})
    assert status(client,"GET",f"/api/v1/jobs/{job}/report",200,headers=AUTH).json()["export_revision"]==new["export_revision"]
    with db_session() as db:
        rec=db.get(CfdJobRecord,job)
        assert rec.qa_metrics_json["passed"] is None
        actions=set(db.scalars(select(AuditLog.action).where(AuditLog.resource_id==job)).all())
        assert {"JOB_SUBMITTED","JOB_CLAIMED","JOB_COMPLETED","REPROCESS_COMPLETED","REPROCESS_FAILED","EXPORT_DOWNLOADED"}<=actions
        qa=rec.qa_metrics_json
    print("REAL_JOB "+json.dumps({"job_id":job,"qa":qa,"actions":sorted(actions),"revision":new["export_revision"]}))


def seed_job(stage="QUEUED"):
    job="job_"+uuid4().hex
    with db_session() as db:
        db.add(CfdJobRecord(job_id=job,owner=settings.admin_username,line_id="race",case_type="elbow_fit_des",
                            stage=stage,progress_pct=0,spec_json=JOB,run_kind="SYNTHETIC_REGRESSION"))
    return job


def test_atomic_claim_and_queued_cancel(client):
    job=seed_job()
    with ThreadPoolExecutor(max_workers=6) as pool:
        results=list(pool.map(lambda _:claim(job),range(6)))
    assert sum(r is not None for r in results)==1
    status(client,"POST",f"/api/v1/jobs/{job}/cancel",200,headers=AUTH)
    with pytest.raises(JobCancelled):publish_progress(job,"COMPLETED",100)
    finish_cancel(job)
    assert wait_for(client,job,{"CANCELLED"})["stage"]=="CANCELLED"
    queued=seed_job()
    assert status(client,"POST",f"/api/v1/jobs/{queued}/cancel",200,headers=AUTH).json()["status"]=="CANCELLED"
    assert claim(queued) is None
    assert not job_dir(queued).exists()


def test_silent_child_group_cancel(client,tmp_path):
    job=seed_job()
    assert claim(job)
    marker=tmp_path/"child.pid"
    # Real OS process creates a silent grandchild, never a fake CFD result.
    code="import subprocess,time,sys; p=subprocess.Popen([sys.executable,'-c','import time; time.sleep(60)']); open(sys.argv[1],'w').write(str(p.pid)); time.sleep(60)"
    with ThreadPoolExecutor(max_workers=1) as pool:
        future=pool.submit(run_commands,job,[([sys.executable,"-c",code,str(marker)],None,tmp_path/"process.log")])
        for _ in range(100):
            if marker.exists():break
            time.sleep(.05)
        assert marker.exists()
        pid=int(marker.read_text())
        started=time.monotonic()
        status(client,"POST",f"/api/v1/jobs/{job}/cancel",200,headers=AUTH)
        with pytest.raises(JobCancelled):future.result(timeout=10)
        elapsed=time.monotonic()-started
        finish_cancel(job)
        proc=Path(f"/proc/{pid}/stat")
        assert not proc.exists() or proc.read_text().split()[2]=="Z"
        print("PROCESS_CANCEL_SECONDS",elapsed)


def test_actual_worker_cancel(client):
    created=status(client,"POST","/api/v1/jobs/des",202,headers=AUTH,json=JOB).json()
    job=created["job_id"]
    wait_for(client,job,{"RUNNING_SOLVER"})
    assert status(client,"POST",f"/api/v1/jobs/{job}/cancel",200,headers=AUTH).json()["status"]=="CANCEL_REQUESTED"
    wait_for(client,job,{"CANCELLED"})
    assert not (job_dir(job)/"exports"/"case_bundle.zip").exists()
    status(client,"GET",f"/api/v1/jobs/{job}/report",409,headers=AUTH)


def test_authentication_and_websocket_origin(client):
    status(client,"POST","/api/v1/auth/token",401,json={"username":settings.admin_username,"password":"wrong"})
    data=status(client,"POST","/api/v1/auth/token",200,json={"username":settings.admin_username,"password":settings.admin_password}).json()
    status(client,"GET","/api/v1/jobs",200,headers={"Authorization":"Bearer "+data["access_token"]})
    expired=create_access_token(settings.admin_username,expires_minutes=-1)
    status(client,"GET","/api/v1/jobs",401,headers={"Authorization":"Bearer "+expired})
    job=seed_job()
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"/ws/jobs/{job}?token=obsolete"):pass
    with pytest.raises(WebSocketDisconnect):
        with client.websocket_connect(f"/ws/jobs/{job}",headers={"origin":"https://untrusted.example"}):pass


def test_worker_loss_watchdog(client,tmp_path):
    job=seed_job()
    marker=tmp_path/"worker-child.pid"
    code="""import sys
from app.job_state import claim
from app.tasks.worker_watchdog import start_watchdog
from app.tasks.process_runner import run_commands
assert claim(sys.argv[1])
w=start_watchdog('cfd',sys.argv[1])
child='import os,sys,time; open(sys.argv[1],"w").write(str(os.getpid())); time.sleep(60)'
run_commands(sys.argv[1],[([sys.executable,"-c",child,sys.argv[2]],None,sys.argv[2]+".log")])
"""
    parent=subprocess.Popen([sys.executable,"-c",code,job,str(marker)])
    try:
        for _ in range(120):
            if marker.exists():break
            time.sleep(.05)
        assert marker.exists()
        parent.kill();parent.wait()
        child_pid=int(marker.read_text())
        result=wait_for(client,job,{"FAILED"},timeout=15)
        proc=Path(f"/proc/{child_pid}/stat")
        assert not proc.exists() or proc.read_text().split()[2]=="Z"
        assert result["stage"]=="FAILED"
        with db_session() as db:
            assert db.get(CfdJobRecord,job).error_message=="Worker process lost"
    finally:
        if parent.poll() is None:parent.kill();parent.wait()


def test_positive_csv_xlsx_xml_and_quotas(client):
    import openpyxl
    csv=status(client,"POST","/api/v1/screening/upload/csv",200,headers=AUTH,files={"file":("valid.csv",CSV)}).json()
    result=celery_app.AsyncResult(csv["task_id"]).get(timeout=25)
    assert result[0]["assessment_status"]=="INCOMPLETE" and result[0]["fit_lof"] is None
    workbook=openpyxl.Workbook();sheet=workbook.active
    sheet.append(["Line_ID","Pipe_ID_mm","Wall_Thickness_mm"]);sheet.append(["P2-XLSX",100,5])
    raw=io.BytesIO();workbook.save(raw)
    xlsx=status(client,"POST","/api/v1/screening/upload/csv",200,headers=AUTH,files={"file":("valid.xlsx",raw.getvalue())}).json()
    assert celery_app.AsyncResult(xlsx["task_id"]).get(timeout=25)[0]["line_id"]=="P2-XLSX"
    xml=b'<Root project="P2"><Line id="P2-XML" pipe_id_m=".1"><Elbow id="A" patch_name="elbow_wall" node_id="1"/></Line></Root>'
    result=status(client,"POST","/api/v1/topology/upload/xml",200,headers=AUTH,files={"file":("valid.xml",xml)}).json()
    assert result["lines"][0]["bends"][0]["patch_name"]=="elbow_wall"
    limit=settings.max_screening_rows
    try:
        settings.max_screening_rows=1
        status(client,"POST","/api/v1/screening/upload/csv",400,headers=AUTH,files={"file":("over.csv",CSV+b"P2-2,100,5\n")})
    finally:settings.max_screening_rows=limit
    triangles=settings.max_stl_triangles
    try:
        settings.max_stl_triangles=1
        status(client,"POST","/api/v1/topology/upload/stl",400,headers=AUTH,files={"file":("over.stl",STL+STL)})
    finally:settings.max_stl_triangles=triangles
