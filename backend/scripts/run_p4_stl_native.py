"""Run original STL geometry, snappyHexMesh, checkMesh and real v2512 loads."""
import argparse
import json
import os
from pathlib import Path
import re
import subprocess
from app.services.snappy_builder import build_stl_snappy_case
from app.services.openfoam_runtime import mesh_receipt,solver_diagnostics
from app.services.signal_history import read_force,read_restarts
from app.services.post_processor import export_fea_packages
from stl_benchmark_fixtures import fixture


def execute(kind,case):
    if os.environ.get("WM_PROJECT_VERSION") not in ("2512","v2512"):
        raise RuntimeError("v2512 required")
    case=case.resolve()
    case.mkdir(parents=True,exist_ok=False)
    receipt=dict(status="FAIL",kind=kind,provenance="ACTUAL_SOLVER")
    try:
        raw,cfg=fixture(kind)
        spec=dict(line_id=kind,case_type="stl_spool_des",pipe_id_m=.08,
                  density_kg_m3=998.,viscosity_pa_s=.001,inlet_velocity_m_s=2.,
                  sim_duration_s=.10,burn_in_s=.02,target_fs_hz=500.,lowpass_cutoff_hz=200.,
                  dry_run=False,stl_spool_spec=cfg,
                  bends=[dict(bend_id="SPOOL",patch_name="wall_0",node_id=1020,cof_r=[0,0,0])])
        if kind=="multi":
            spec["bends"].append(dict(bend_id="PIPE",patch_name="wall_1",node_id=1030,cof_r=[0,0,0]))
        meta=build_stl_snappy_case(case,spec,stl_bytes=raw,mpi_procs=1)
        (case/"fixture.json").write_text(json.dumps(dict(spec=spec,meta=meta),indent=2))
        def run(args,name):
            with (case/name).open("wb") as log:
                subprocess.run(args,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=900)
            return (case/name).read_text(errors="replace")
        run(["blockMesh","-case",str(case)],"log.blockMesh")
        run(["snappyHexMesh","-overwrite","-case",str(case)],"log.snappyHexMesh")
        receipt["mesh_qa"]=mesh_receipt(run(["checkMesh","-case",str(case)],"log.checkMesh"))
        # Check actual solver boundary, not just the rendered dictionary.
        boundary=(case/"constant/polyMesh/boundary").read_text()
        actual={name:(typ,int(n)) for name,typ,n in re.findall(r"(?m)^\s*(\w+)\s*\{\s*type\s+(\w+);[^{}]*?nFaces\s+(\d+);",boundary)}
        expected={"inlet":"patch","outlet":"patch",**{p:"wall" for p in meta["stl_qa"]["wall_region_mapping"].values()}}
        if any(p not in actual or actual[p][0]!=typ or actual[p][1]<=0 for p,typ in expected.items()):
            raise RuntimeError(f"Unexpected/missing native boundary: {actual}")
        if any(n>0 and p not in expected for p,(_,n) in actual.items()):
            raise RuntimeError(f"Unmapped native boundary: {actual}")
        receipt["native_patches"]=actual
        log=run(["pimpleFoam","-case",str(case)],"log.pimpleFoam")
        receipt["solver_diagnostics"]=solver_diagnostics(log)
        if "\nEnd" not in log:raise RuntimeError("Solver did not reach End")
        receipt["histories"]={}
        for b in spec["bends"]:
            directory=case/"postProcessing"/("forces_"+b["bend_id"])
            force=read_restarts(directory,"force.dat",read_force)
            moment=read_restarts(directory,"moment.dat",read_force)
            if force[-1,0]<spec["sim_duration_s"]-2*meta["delta_t"]:
                raise RuntimeError("Incomplete force time history")
            receipt["histories"][b["bend_id"]]=dict(force_rows=len(force),moment_rows=len(moment),final_time_s=float(force[-1,0]))
        export_fea_packages(case,spec)
        receipt["status"]="PASS"
    except BaseException as exc:
        receipt["error"]=str(exc)
        raise
    finally:
        (case/"receipt.json").write_text(json.dumps(receipt,indent=2))
        print("P4_STL_RECEIPT",json.dumps(receipt),flush=True)


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--kind",choices=("binary","bend","multi"),required=True)
    p.add_argument("--output",type=Path,required=True)
    args=p.parse_args();execute(args.kind,args.output)
