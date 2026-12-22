"""Exercise exported job runner without invoking native binaries; verify actual deck parity."""
import hashlib,json,os,re,subprocess,sys,tempfile,types,zipfile
from pathlib import Path
from types import SimpleNamespace
archive=Path(sys.argv[1]).resolve();out=Path(sys.argv[2]).resolve();out.mkdir(parents=True,exist_ok=True)
repo=Path(__file__).resolve().parents[2];backend=repo/"backend"
sha=lambda b:hashlib.sha256(b).hexdigest()
kit=json.loads((repo/"frontend/public/assets/cfdei-native-kit/kit.json").read_text())
def extract(where):
    with zipfile.ZipFile(archive) as z:
        names=z.namelist();assert len(names)==len(set(names)) and len(names)<=128
        assert all(re.fullmatch(r"[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*",n) and not any(p in (".","..") for p in n.split("/")) for n in names)
        z.extractall(where)
    manifest=json.loads((where/"job-manifest.json").read_text())
    assert manifest["kit_sha256"]==sha((repo/"frontend/public/assets/cfdei-native-kit/kit.json").read_bytes())==sha((where/"kit-source.json").read_bytes())
    assert set(manifest["entries"])==set(names)-{"job-manifest.json"}
    for name,e in manifest["entries"].items():
        b=(where/name).read_bytes();assert len(b)==e["bytes"] and sha(b)==e["sha256"],name
    for name,e in kit["entries"].items():
        assert (where/name).read_bytes()==(repo/e["source"]).read_bytes(),name
    return manifest
def launch(directory,mode):
    # Absolute Python and empty PATH: native binaries cannot be invoked in this test.
    env={**os.environ,"PATH":"","PYTHONDONTWRITEBYTECODE":"1"}
    return subprocess.run([sys.executable,str(directory/"runner.py"),mode],cwd=directory,env=env,capture_output=True,text=True)
with tempfile.TemporaryDirectory(prefix="cfdei-r7-runner-") as tmp:
    tmp=Path(tmp);prepared=tmp/"prepare";prepared.mkdir();m=extract(prepared)
    result=launch(prepared,"prepare")
    assert result.returncode==0,result.stdout+"\n"+result.stderr
    assert not (prepared/"results.zip").exists()
    receipt=json.loads((prepared/"work/DECK_RECEIPT.json").read_text());assert receipt["native_mesh_executed"] is False and receipt["job_id"]==m["job_id"]
    # Independently invoke original repository builders + templates on the
    # serialized request. Minimal config/security grammar avoids DB imports.
    sys.path.insert(0,str(backend))
    cfg=types.ModuleType("app.config");cfg.settings=SimpleNamespace(max_upload_bytes=20*1024**2,max_stl_triangles=200000,max_history_samples=2000000,ei_lof_escalation_threshold=.5);sys.modules["app.config"]=cfg
    sec=types.ModuleType("app.resource_security")
    for name in ("IDENTIFIER","PATCH","STL_ID"):
        line=next(x for x in (backend/"app/resource_security.py").read_text().splitlines() if x.startswith(name+" = "))
        import ast
        setattr(sec,name,ast.literal_eval(line.split(" = ",1)[1]))
    sys.modules["app.resource_security"]=sec
    from app.schemas import DesJobCreateRequest
    from app.services.openfoam_builder import build_openfoam_case
    from app.services.deadleg_builder import build_deadleg_fip_case
    from app.services.thermowell_builder import build_thermowell_viv_case
    from app.services.snappy_builder import build_stl_snappy_case
    spec=DesJobCreateRequest.model_validate_json((prepared/"case.json").read_text()).model_dump(mode="json")
    direct=tmp/"direct";direct.mkdir();ranks=m["mpi_ranks"]
    family=spec["case_type"]
    if family=="elbow_fit_des":build_openfoam_case(direct,spec,mpi_procs=ranks)
    elif family=="deadleg_fip_les":build_deadleg_fip_case(direct,spec,mpi_procs=ranks)
    elif family=="thermowell_viv_fsi":build_thermowell_viv_case(direct,spec,mpi_procs=ranks)
    else:build_stl_snappy_case(direct,spec,stl_bytes=(prepared/"geometry/fluid-volume.stl").read_bytes(),mpi_procs=ranks)
    direct_files={str(p.relative_to(direct)):p for p in direct.rglob("*") if p.is_file()}
    assert set(receipt["files"])==set(direct_files)
    for name,e in receipt["files"].items():
        b=(prepared/"work"/name).read_bytes();assert len(b)==e["bytes"] and sha(b)==e["sha256"] and b==direct_files[name].read_bytes(),name
    if family=="stl_spool_des":
        native=json.loads((direct/"CASE_MODEL.json").read_text())["stl_qa"];browser=m["browser_surface_qa"]
        assert native["wall_region_mapping"]==browser["wall_region_mapping"]
        assert abs(native["volume_m3"]-browser["volume_m3"])<1e-10
        for port in ("inlet","outlet"):
            assert abs(native["ports"][port]["area_m2"]-browser["ports"][port]["area_m2"])<1e-10
    # Re-run refuses to overwrite.
    assert launch(prepared,"prepare").returncode!=0
    bad=tmp/"bad";bad.mkdir();extract(bad);(bad/"case.json").write_bytes((bad/"case.json").read_bytes()+b" ")
    rejected=launch(bad,"prepare");assert rejected.returncode!=0 and "mismatch" in rejected.stderr and not (bad/"work").exists()
    extra=tmp/"extra";extra.mkdir();extract(extra);(extra/"unexpected.py").write_text("# unexpected shadow file")
    refused=launch(extra,"prepare");assert refused.returncode!=0 and "Unexpected files" in refused.stderr and not (extra/"work").exists()
    report={"extraFileRejected":True,"family":family,"jobId":m["job_id"],"sourceFiles":len(kit["entries"]),"deckFiles":len(direct_files),"byteIdenticalDeck":True,"prepareNoSolver":True,"requestTamperRejected":True,"overwriteRejected":True,"nativeRuns":0,"synthetic":spec["dry_run"]}
    if spec["dry_run"]:
        actual=tmp/"synthetic";actual.mkdir();extract(actual);result=launch(actual,"run")
        assert result.returncode==0,result.stdout+"\n"+result.stderr
        data=(actual/"results.zip").read_bytes();(out/"results.zip").write_bytes(data)
        raw=(actual/"raw-histories.zip").read_bytes();(out/"raw-histories.zip").write_bytes(raw)
        with zipfile.ZipFile(actual/"raw-histories.zip") as archive_raw:
            rm=json.loads(archive_raw.read("raw-manifest.json"))
            assert rm["schema"]=="CFDEI-R8-raw/1" and rm["run_kind"]=="SYNTHETIC_REGRESSION" and rm["engineering_qualified"] is False and rm["job_manifest_sha256"]==sha((actual/"job-manifest.json").read_bytes())
            assert sha(archive_raw.read("case.json"))==m["case_sha256"]
            for k,v in rm["entries"].items(): bb=archive_raw.read(k);assert len(bb)==v["bytes"] and sha(bb)==v["sha256"]
            for segment in rm["histories"]:
                assert archive_raw.read(segment["path"])==(actual/"work"/segment["source"]).read_bytes()
            report["rawSegments"]=len(rm["histories"]);report["rawCustodyVerified"]=True

        with zipfile.ZipFile(actual/"results.zip") as z:
            result_m=json.loads(z.read("result-manifest.json"));assert result_m["run_kind"]=="SYNTHETIC_REGRESSION" and result_m["engineering_qualified"] is False and result_m["mesh_qa"]["passed"] is None
            assert result_m["job_manifest_sha256"]==sha((actual/"job-manifest.json").read_bytes())
            for k,v in result_m["entries"].items():b=z.read(k);assert len(b)==v["bytes"] and sha(b)==v["sha256"]
            report["resultArtifacts"]=len(result_m["entries"])
            # Correct ZIP CRC and structure but wrong artifact hash: browser must reject.
            names=z.namelist();target=next(k for k in names if k.startswith("exports/"))
            with zipfile.ZipFile(out/"tampered.zip","w",compression=zipfile.ZIP_STORED) as corrupt:
                for k in names:corrupt.writestr(k,z.read(k)+(b" " if k==target else b""))
            with zipfile.ZipFile(out/"wrong-kind.zip","w",compression=zipfile.ZIP_STORED) as corrupt:
                for k in names:
                    b=z.read(k)
                    if k=="result-manifest.json":
                        q=json.loads(b);q["run_kind"]="EXTERNAL_NATIVE_UNVERIFIED";b=json.dumps(q).encode()
                    corrupt.writestr(k,b)
            with zipfile.ZipFile(out/"unsafe.zip","w",compression=zipfile.ZIP_STORED) as corrupt:
                for k in names:corrupt.writestr(k,z.read(k))
                corrupt.writestr("../escape.txt",b"not allowed")
    (out/"runner-proof.json").write_text(json.dumps(report,indent=2))
    print(json.dumps(report))
