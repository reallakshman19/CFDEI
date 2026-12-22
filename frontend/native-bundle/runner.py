"""Standalone, explicit prepare/run contract reusing unchanged CFDEI builders.

No Celery, API, Redis, DB, credentials, or network. Native commands are only
invoked under explicit 'run' and non-synthetic request. No plant qualification.
"""
import argparse
import base64
import hashlib
import json
import math
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import zipfile

ROOT=Path(__file__).resolve().parent
WORK=ROOT/"work"
MAX_BYTES=64*1024**2
FAMILIES={"elbow_fit_des","deadleg_fip_les","thermowell_viv_fsi","stl_spool_des"}
ARTIFACTS={"elbow_fit_des":["psd_spectra.json","calculix_loads.inp","caesar_time_history.csv","neutral_loads.xml"],
           "stl_spool_des":["psd_spectra.json","calculix_loads.inp","caesar_time_history.csv","neutral_loads.xml"],
           "deadleg_fip_les":["fip_spl_report.json"],"thermowell_viv_fsi":["viv_fatigue_report.json"]}

def digest(data): return hashlib.sha256(data).hexdigest()
def js(value): return (json.dumps(value,indent=2,allow_nan=False)+"\n").encode()
def checked_path(name):
    if not isinstance(name,str) or not re.fullmatch(r"[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*",name) or any(p in (".","..") for p in name.split("/")):
        raise ValueError("Invalid bundle path")
    p=ROOT/name
    if p.is_symlink() or any(a.is_symlink() for a in p.parents if a!=ROOT.parent): raise ValueError("Symlink not allowed")
    return p

def manifest():
    raw=(ROOT/"job-manifest.json").read_bytes();m=json.loads(raw)
    if m.get("schema")!="CFDEI-R7-job/1" or m.get("case_type") not in FAMILIES: raise ValueError("Unsupported job manifest")
    entries=m["entries"];ranks=m["mpi_ranks"]
    if type(ranks) is not int or not 1<=ranks<=16 or len(entries)>128: raise ValueError("Invalid MPI ranks or manifest entry count")
    total=0
    for name,metadata in entries.items():
        p=checked_path(name);size=p.stat().st_size;total+=size
        if total>MAX_BYTES or size!=metadata["bytes"] or digest(p.read_bytes())!=metadata["sha256"]: raise ValueError("Job entry hash or byte mismatch: "+name)
    kit_raw=(ROOT/"kit-source.json").read_bytes()
    if digest(kit_raw)!=m["kit_sha256"]: raise ValueError("Execution kit hash mismatch")
    kit=json.loads(kit_raw)
    if kit.get("schema")!="CFDEI-R7-kit/1": raise ValueError("Invalid execution kit")
    expected=set(kit["entries"])|{"kit-source.json","case.json"}
    if m["stl_sha256"] is not None: expected.add("geometry/fluid-volume.stl")
    if set(entries)!=expected: raise ValueError("Unexpected job entry")
    for name,e in kit["entries"].items():
        data=base64.b64decode(e["base64"],validate=True)
        if len(data)!=e["bytes"] or digest(data)!=e["sha256"] or checked_path(name).read_bytes()!=data: raise ValueError("Execution kit entry mismatch: "+name)
    # Refuse extra files in the fresh extraction, including executable shadows.
    actual={str(p.relative_to(ROOT)).replace(os.sep,"/") for p in ROOT.rglob("*") if p.is_file() or p.is_symlink()}
    if actual!=expected|{"job-manifest.json"}: raise ValueError("Unexpected files in fresh job extraction")
    spec_bytes=(ROOT/"case.json").read_bytes();sha=digest(spec_bytes)
    gstl=ROOT/"geometry/fluid-volume.stl"
    geometry_sha=digest(gstl.read_bytes()) if gstl.exists() else None
    if sha!=m["case_sha256"] or geometry_sha!=m["stl_sha256"] or "case.json" not in entries or (geometry_sha is not None and "geometry/fluid-volume.stl" not in entries): raise ValueError("Case/STL custody mismatch")
    if digest(f"R7|{sha}|{m['kit_sha256']}|{geometry_sha or '-'}|{ranks}".encode())!=m["job_id"]: raise ValueError("Job identity mismatch")
    from app.schemas import DesJobCreateRequest
    spec=DesJobCreateRequest.model_validate(json.loads(spec_bytes)).model_dump(mode="json")
    if spec["case_type"]!=m["case_type"] or spec["dry_run"]!=m["synthetic_requested"]: raise ValueError("Request/manifest family or synthetic mismatch")
    if (spec["case_type"]=="stl_spool_des")!=(geometry_sha is not None): raise ValueError("STL custody mismatch")
    if len({b["node_id"] for b in spec["bends"]})!=len(spec["bends"]): raise ValueError("Duplicate mapped FEA nodes")
    return m,digest(raw),spec,ranks,gstl

def build(spec,ranks,gstl):
    from app.services.openfoam_builder import build_openfoam_case
    from app.services.deadleg_builder import build_deadleg_fip_case
    from app.services.thermowell_builder import build_thermowell_viv_case
    from app.services.snappy_builder import build_stl_snappy_case
    kind=spec["case_type"]
    if kind=="elbow_fit_des": return build_openfoam_case(WORK,spec,mpi_procs=ranks)
    if kind=="deadleg_fip_les": return build_deadleg_fip_case(WORK,spec,mpi_procs=ranks)
    if kind=="thermowell_viv_fsi": return build_thermowell_viv_case(WORK,spec,mpi_procs=ranks)
    return build_stl_snappy_case(WORK,spec,stl_bytes=gstl.read_bytes(),mpi_procs=ranks)

def command(args,cwd,log=None):
    # Fixed executable/argument arrays; no user strings interpolated into shell.
    log_path=cwd/(log or "log."+args[0])
    with log_path.open("w",encoding="utf-8") as output:
        p=subprocess.Popen(args,cwd=cwd,stdout=output,stderr=subprocess.STDOUT,start_new_session=True)
        try:
            if p.wait()!=0: raise RuntimeError("Native command failed: "+args[0]+"; inspect "+str(log_path))
        except BaseException:
            if p.poll() is None:
                os.killpg(p.pid,signal.SIGTERM)
                try:p.wait(timeout=5)
                except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait()
            raise
    return log_path.read_text(errors="replace") if args[0]=="checkMesh" else None

def coupled(commands):
    processes=[]
    try:
        for args,cwd,log in commands:
            with log.open("w",encoding="utf-8") as stream:
                processes.append(subprocess.Popen(args,cwd=cwd,stdout=stream,stderr=subprocess.STDOUT,start_new_session=True))
        import time
        while any(p.poll() is None for p in processes):
            if any(p.poll() not in (None,0) for p in processes): raise RuntimeError("Coupled participant failed; inspect logs")
            time.sleep(.25)
        if any(p.returncode!=0 for p in processes): raise RuntimeError("Coupled participant failed")
    finally:
        for p in processes:
            if p.poll() is None:
                os.killpg(p.pid,signal.SIGTERM)
        for p in processes:
            if p.poll() is None:
                try:p.wait(timeout=5)
                except subprocess.TimeoutExpired:os.killpg(p.pid,signal.SIGKILL);p.wait()

def external(spec,meta,ranks):
    from app.services.openfoam_runtime import decompose,mesh_receipt,run_precursor,solver_command
    from app.services.snappy_builder import validate_spool_boundary,layer_receipt
    from app.services.calculix_history import extract_tip_displacement
    kind=spec["case_type"];fluid=WORK/"Fluid" if kind=="thermowell_viv_fsi" else WORK
    mesh=lambda n: command([n,"-case",str(fluid)],fluid)
    mesh("blockMesh")
    if kind=="stl_spool_des" or kind=="deadleg_fip_les" and spec["dead_leg_spec"]["geometry"]=="circular_saddle":
        command(["snappyHexMesh","-overwrite","-case",str(fluid)],fluid)
    qa=mesh_receipt(mesh("checkMesh"))
    if kind=="elbow_fit_des": qa["mesh_orientation_qa"]=meta["mesh_orientation_qa"]
    if kind=="stl_spool_des":
        qa["native_patches"]=validate_spool_boundary(WORK,meta["stl_qa"])
        qa["prism_layers"]=layer_receipt((WORK/"log.snappyHexMesh").read_text(errors="replace"),int(spec["stl_spool_spec"]["n_prism_layers"]))
    if kind=="deadleg_fip_les": mesh("setFields")
    invoke=lambda args,name:command(args,fluid,name)
    if kind=="elbow_fit_des" and spec["run_precursor_rans"]: run_precursor(fluid,ranks,invoke)
    else: decompose(fluid,ranks,invoke)
    if kind=="thermowell_viv_fsi":
        coupled([(solver_command("pimpleFoam",fluid,ranks),fluid,WORK/"log.fluid"),
                 (["ccx_preCICE","-i","thermowell","-precice-participant","Solid"],WORK/"Solid",WORK/"log.solid")])
        extract_tip_displacement(WORK/"Solid/thermowell.dat",WORK/"Solid/tip_displacement.csv",meta["solid"]["tip_nodes"])
    else:
        solver="rhoPimpleFoam" if kind=="deadleg_fip_les" else "pimpleFoam"
        command(solver_command(solver,fluid,ranks),fluid,"log."+solver)
        # No successful archive on incomplete transient; require actual time at end.
        log=fluid/("log."+solver)
        last=None
        with log.open(errors="replace") as stream:
            for line in stream:
                match=re.match(r"^Time = ([0-9.eE+-]+)",line)
                if match:last=float(match.group(1))
        if last is None or abs(last-spec["sim_duration_s"])>max(1e-9,1e-5*spec["sim_duration_s"]): raise RuntimeError("Native solver did not reach requested end time")
    return qa

def synthesize(spec):
    from app.services.post_processor import synthesize_benchmark_force_dat
    from app.services.fip_post import synthesize_deadleg_probe_p
    from app.services.viv_post import synthesize_viv_displacement
    kind=spec["case_type"]
    if kind=="deadleg_fip_les": return synthesize_deadleg_probe_p(WORK,spec)
    if kind=="thermowell_viv_fsi": return synthesize_viv_displacement(WORK,spec)
    return synthesize_benchmark_force_dat(WORK,spec)

def process(spec):
    from app.services.post_processor import export_fea_packages
    from app.services.fip_post import analyze_deadleg_fip
    from app.services.viv_post import analyze_thermowell_viv
    kind=spec["case_type"]
    if kind=="deadleg_fip_les": return analyze_deadleg_fip(WORK,spec)
    if kind=="thermowell_viv_fsi": return analyze_thermowell_viv(WORK,spec)
    return export_fea_packages(WORK,spec)

def pack_raw_history(m,msha,spec,run_kind):
    """Separate, bounded archive of original history bytes. No report claims are trusted."""
    cap=32*1024**2
    data={"case.json":(ROOT/"case.json").read_bytes()}
    segments=[]
    total=len(data["case.json"])
    def include(path,kind,region,start):
        nonlocal total
        if not path.is_file() or path.is_symlink() or not path.resolve().is_relative_to(WORK.resolve()):
            raise ValueError("Missing or unsafe raw history")
        if len(segments)>=120 or total+path.stat().st_size>cap-1024*1024:
            raise ValueError("Raw history exceeds 32 MiB/120-entry browser quota; no truncation")
        name=f"raw/history-{len(segments):03d}.txt"
        b=path.read_bytes();total+=len(b);data[name]=b
        segments.append(dict(path=name,kind=kind,region=region,start=start,source=str(path.relative_to(WORK))))
    def restarts(directory,filename,kind,region,required):
        parts=[]
        for path in directory.glob("*/"+filename):
            try:start=float(path.parent.name)
            except ValueError:continue
            if math.isfinite(start):parts.append((start,path))
        if required and not parts: raise ValueError("Missing required raw "+kind+" history")
        if len({x[0] for x in parts})!=len(parts):raise ValueError("Duplicate restart start")
        for start,path in sorted(parts): include(path,kind,region,start)
    family=spec["case_type"]
    if family=="deadleg_fip_les":restarts(WORK/"postProcessing/deadlegProbes","p","pressure",None,True)
    elif family=="thermowell_viv_fsi":include(WORK/"Solid/tip_displacement.csv","tip",None,0)
    else:
        for b in spec["bends"]:
            region=b["bend_id"];directory=WORK/"postProcessing"/("forces_"+region)
            restarts(directory,"force.dat","force",region,True)
            restarts(directory,"moment.dat","moment",region,False)
    raw={"schema":"CFDEI-R8-raw/1","job_id":m["job_id"],"job_manifest_sha256":msha,"case_sha256":m["case_sha256"],
         "case_type":family,"run_kind":run_kind,"engineering_qualified":False,"histories":segments,
         "entries":{n:{"bytes":len(b),"sha256":digest(b)} for n,b in data.items()}}
    tmp=ROOT/"raw-histories.zip.partial"
    try:
        with zipfile.ZipFile(tmp,"x",compression=zipfile.ZIP_STORED,allowZip64=False) as z:
            z.writestr("raw-manifest.json",js(raw))
            for n,b in data.items():z.writestr(n,b)
        tmp.rename(ROOT/"raw-histories.zip")
    finally:
        if tmp.exists():tmp.unlink()
    return dict(status="EXPORTED",bytes=(ROOT/"raw-histories.zip").stat().st_size,segments=len(segments),sha256=digest((ROOT/"raw-histories.zip").read_bytes()))


def main():
    args=argparse.ArgumentParser();args.add_argument("mode",choices=["prepare","run"],default="prepare",nargs="?");mode=args.parse_args().mode
    if WORK.exists() or (ROOT/"results.zip").exists(): raise ValueError("Use a fresh extraction: work/results already exist")
    m,msha,spec,ranks,gstl=manifest()
    WORK.mkdir()
    meta=build(spec,ranks,gstl)
    deck={str(p.relative_to(WORK)):dict(bytes=p.stat().st_size,sha256=digest(p.read_bytes())) for p in WORK.rglob("*") if p.is_file() and not p.is_symlink()}
    deck_bytes=js({"schema":"CFDEI-R7-deck/1","job_id":m["job_id"],"files":deck,"native_mesh_executed":False})
    (WORK/"DECK_RECEIPT.json").write_bytes(deck_bytes)
    if mode=="prepare":
        print("Prepared deck files only, no native commands or results.zip.",len(deck));return
    qa={"passed":None,"mode":"synthetic_regression"} if spec["dry_run"] else external(spec,meta,ranks)
    if spec["dry_run"]: synthesize(spec)
    run_kind="SYNTHETIC_REGRESSION" if spec["dry_run"] else "EXTERNAL_NATIVE_UNVERIFIED"
    # Keep the raw handoff independent from report post-processing. If a bounded
    # package cannot be emitted, keep all originals on the external machine.
    try: raw_status=pack_raw_history(m,msha,spec,run_kind)
    except (ValueError,OSError) as exc:raw_status=dict(status="UNAVAILABLE",reason=str(exc))
    (ROOT/"raw-history-status.json").write_bytes(js(raw_status))
    print("R8 raw history:",raw_status["status"])
    process(spec)
    data={"deck-receipt.json":deck_bytes}
    for name in ARTIFACTS[spec["case_type"]]:
        path=WORK/"exports"/name
        if path.stat().st_size>MAX_BYTES: raise ValueError("External result file exceeds browser quota")
        content=path.read_bytes()
        if name.endswith(".json"):
            report=json.loads(content);report.update(run_kind=run_kind,engineering_qualified=False);content=js(report)
        data["exports/"+name]=content
    if sum(map(len,data.values()))>MAX_BYTES-1024*1024: raise ValueError("External result exceeds 64 MiB ZIP quota")
    result={"schema":"CFDEI-R7-result/1","job_id":m["job_id"],"job_manifest_sha256":msha,"case_sha256":m["case_sha256"],
            "case_type":spec["case_type"],"run_kind":run_kind,"engineering_qualified":False,"mesh_qa":qa,
            "entries":{n:{"bytes":len(b),"sha256":digest(b)} for n,b in data.items()}}
    # Stored only: bounded browser reader never decompresses or evaluates untrusted files.
    tmp=ROOT/"results.zip.partial"
    try:
        with zipfile.ZipFile(tmp,"x",compression=zipfile.ZIP_STORED,allowZip64=False) as z:
            z.writestr("result-manifest.json",js(result))
            for n,b in data.items(): z.writestr(n,b)
        tmp.rename(ROOT/"results.zip")
    finally:
        if tmp.exists():tmp.unlink()
    print("Created results.zip:",run_kind,"engineering_qualified=false")

if __name__=="__main__":
    main()
