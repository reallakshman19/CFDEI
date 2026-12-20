"""Native two-way adapter benchmark. Separate from the dry modal/CFD receipts."""
import argparse
import json
import os
from pathlib import Path
import signal
import subprocess
import time
import numpy as np
from app.services.thermowell_builder import build_thermowell_viv_case
from app.services.openfoam_runtime import mesh_receipt,solver_diagnostics
from app.services.signal_history import read_force,read_restarts
from app.services.calculix_history import extract_tip_displacement


def process_pair(commands, timeout):
    procs=[]
    try:
        for cmd,cwd,path in commands:
            with path.open("wb") as log:
                p=subprocess.Popen(cmd,cwd=cwd,stdout=log,stderr=subprocess.STDOUT,start_new_session=True)
            procs.append(p)
        until=time.monotonic()+timeout
        while time.monotonic()<until:
            states=[p.poll() for p in procs]
            if any(x not in (None,0) for x in states):
                raise RuntimeError(f"Native coupling participant failure: {states}")
            if all(x==0 for x in states):return
            time.sleep(.25)
        raise TimeoutError("Native coupling exceeded benchmark duration")
    finally:
        for p in procs:
            if p.poll() is None:
                os.killpg(p.pid,signal.SIGTERM)
                try:p.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    os.killpg(p.pid,signal.SIGKILL);p.wait()


def run(cmd,cwd,log):
    with log.open("wb") as f:subprocess.run(cmd,cwd=cwd,stdout=f,stderr=subprocess.STDOUT,check=True,timeout=600)
    return log.read_text(errors="replace")


def native_tw(level,case,timeout):
    case=case.resolve();case.mkdir(parents=True,exist_ok=False)
    rec=dict(status="FAIL",level=level,provenance="NATIVE_TWO_PARTICIPANT_ATTEMPT",coupled_fsi=False)
    try:
        i=("coarse","medium","fine").index(level)
        spec=dict(line_id="tw-coupled",case_type="thermowell_viv_fsi",pipe_id_m=.3334,
           density_kg_m3=998.,viscosity_pa_s=.001,inlet_velocity_m_s=3.,
           sim_duration_s=.006,burn_in_s=.001,target_fs_hz=2000.,lowpass_cutoff_hz=800.,
           dry_run=False,thermowell_spec=dict(insertion_length_m=.20,root_od_m=.024,
           tip_od_m=.024,bore_id_m=.008,tip_thickness_m=.003,youngs_modulus_pa=193e9,
           solid_density_kg_m3=8000.,poisson_ratio=.30,structural_damping_ratio=.0005))
        meta=build_thermowell_viv_case(case,spec,mpi_procs=1,
            mesh_counts=dict(n_side=(4,6,8)[i],n_radial=(5,8,12)[i],n_axial=(8,12,16)[i],n_clear=(3,4,5)[i]),
            solid_counts=dict(n_axial=(8,12,16)[i],n_sector=(8,16,24)[i]))
        # Benchmark-only native interface observations. Force is nodal/face total
        # (N), not traction density; direct sums must not be area-weighted again.
        cfg=case/"precice-config.xml"
        content=cfg.read_text()
        content=content.replace('    <write-data name="Force" mesh="Fluid-Force" />','    <write-data name="Force" mesh="Fluid-Force" />\n    <watch-integral name="NetForce" mesh="Fluid-Force" scale-with-connectivity="false" />\n    <export:csv directory="precice-exports" every-n-time-windows="1" />')
        content=content.replace('    <write-data name="Displacement" mesh="Solid-Mesh" />','    <write-data name="Displacement" mesh="Solid-Mesh" />\n    <watch-integral name="NetForce" mesh="Solid-Mesh" scale-with-connectivity="false" />\n    <export:csv directory="precice-exports" every-n-time-windows="1" />')
        cfg.write_text(content)
        (case/"fixture.json").write_text(json.dumps(dict(spec=spec,meta=meta),indent=2))
        fluid,solid=case/"Fluid",case/"Solid"
        run(["blockMesh","-case",str(fluid)],fluid,case/"log.blockMesh")
        rec["mesh_qa"]=mesh_receipt(run(["checkMesh","-case",str(fluid)],fluid,case/"log.checkMesh"))
        run(["precice-config-validate",str(cfg),"Fluid","1"],fluid,case/"log.validate-fluid")
        run(["precice-config-validate",str(cfg),"Solid","1"],solid,case/"log.validate-solid")
        process_pair([(["pimpleFoam","-case",str(fluid)],fluid,case/"log.fluid"),
                      (["ccx_preCICE","-i","thermowell","-precice-participant","Solid"],solid,case/"log.solid")],timeout)
        flog=(case/"log.fluid").read_text(errors="replace");slog=(case/"log.solid").read_text(errors="replace")
        if "\nEnd" not in flog:raise RuntimeError("Native fluid did not complete")
        rec["solver_diagnostics"]=solver_diagnostics(flog)
        forces=read_restarts(fluid/"postProcessing/thermowellForces","force.dat",read_force)
        out=extract_tip_displacement(solid/"thermowell.dat",solid/"tip_displacement.csv",meta["solid"]["tip_nodes"])
        disp=np.loadtxt(out,delimiter=",",skiprows=1)
        rec.update(fluid_rows=len(forces),solid_rows=len(disp),last_fluid_time_s=float(forces[-1,0]),
            last_solid_time_s=float(disp[-1,0]),max_tip_displacement_m=float(np.max(np.linalg.norm(disp[:,1:],axis=1))),
            fluid_peak_force_n=float(np.max(np.linalg.norm(forces[:,1:],axis=1))))
        if min(forces[-1,0],disp[-1,0])<spec["sim_duration_s"]-2*meta["delta_t"]:
            raise RuntimeError("Incomplete coupled histories")
        if rec["max_tip_displacement_m"]<=0 or rec["fluid_peak_force_n"]<=0:
            raise RuntimeError("No resolved coupled response")
        rec.update(coupled_fsi=True,status="PASS",qualification="Short adapter execution only, not wet-mode or interface-work validation")
    except BaseException as e:rec["error"]=str(e);raise
    finally:
        (case/"receipt.json").write_text(json.dumps(rec,indent=2)); print("COUPLED_RECEIPT",json.dumps(rec),flush=True)


def tutorial(root,output,timeout):
    import shutil
    case=output.resolve();case.mkdir(parents=True,exist_ok=False)
    rec=dict(status="FAIL",provenance="UPSTREAM_COUPLED_SHORT_REPLAY")
    try:
        shutil.copytree(root.resolve()/"perpendicular-flap",case,dirs_exist_ok=True)
        # Use the unchanged upstream participants with a short explicitly reported
        # end-time only, not an entire reference transient.
        xml=case/"precice-config.xml"
        import re
        source=xml.read_text()
        changed,n=re.subn(r'(<max-time\s+value=")[^"]+(")',r'\g<1>0.05\2',source,count=1)
        if n!=1:raise RuntimeError("Upstream max-time format changed")
        xml.write_text(changed)
        fluid,solid=case/"fluid-openfoam",case/"solid-calculix"
        run(["blockMesh","-case",str(fluid)],fluid,case/"log.blockMesh")
        process_pair([(["pimpleFoam","-case",str(fluid)],fluid,case/"log.fluid"),
                      (["ccx_preCICE","-i","flap","-precice-participant","Solid"],solid,case/"log.solid")],timeout)
        if "\nEnd" not in (case/"log.fluid").read_text(errors="replace"):raise RuntimeError("Tutorial fluid did not finish")
        rec.update(status="PASS",end_time_s=.05)
    except BaseException as exc:
        rec["error"]=str(exc)
        raise
    finally:
        (case/"receipt.json").write_text(json.dumps(rec,indent=2))
        print("TUTORIAL_RECEIPT",json.dumps(rec),flush=True)


if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--level",choices=("coarse","medium","fine","tutorial"),required=True)
    p.add_argument("--output",type=Path,required=True);p.add_argument("--tutorial",type=Path)
    p.add_argument("--timeout",type=int,default=1800);a=p.parse_args()
    if os.environ.get("WM_PROJECT_VERSION") not in ("2512","v2512"):raise RuntimeError("v2512 required")
    if a.level=="tutorial":tutorial(a.tutorial,a.output,a.timeout)
    else:native_tw(a.level,a.output,a.timeout)
