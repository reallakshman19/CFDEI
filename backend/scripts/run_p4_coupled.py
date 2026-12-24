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
from app.services.signal_history import resample_histories,spectrum
from app.services.calculix_history import extract_tip_displacement
from app.services.coupling_observations import observe_coupling,accepted_force_history
from app.services.viv_post import analyze_thermowell_viv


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


def measure_completed_tw(fluid,solid,meta,spec,rec):
    rec["solver_completed"]=True
    forces=accepted_force_history(fluid,solid)
    rec["fluid_force_basis"]="Native preCICE accepted time-window watch-integral (N); excludes rejected implicit iterations"
    out=extract_tip_displacement(solid/"thermowell.dat",solid/"tip_displacement.csv",meta["solid"]["tip_nodes"])
    disp=np.loadtxt(out,delimiter=",",skiprows=1)
    rec.update(fluid_rows=len(forces),solid_rows=len(disp),last_fluid_time_s=float(forces[-1,0]),
        last_solid_time_s=float(disp[-1,0]),max_tip_displacement_m=float(np.max(np.linalg.norm(disp[:,1:],axis=1))),
        fluid_peak_force_n=float(np.max(np.linalg.norm(forces[:,1:],axis=1))))
    if min(forces[-1,0],disp[-1,0])<spec["sim_duration_s"]-2*meta["delta_t"]:
        raise RuntimeError("Incomplete coupled histories")
    if rec["max_tip_displacement_m"]<=0 or rec["fluid_peak_force_n"]<=0:
        raise RuntimeError("No resolved coupled response")
    rec["interface_observations"]=observe_coupling(fluid,solid)
    if rec["interface_observations"].get("windows")!=len(forces)-1:
        raise RuntimeError("Accepted coupling force and interface export windows differ")
    # Report a resolved response spectrum only if actual retained history
    # supports it. It is not an eigenfrequency or a validated wet mode.
    try:
        times,[(_,fluct,_)] = resample_histories([disp],spec["burn_in_s"],spec["target_fs_hz"],spec["lowpass_cutoff_hz"])
        _,_,metrics=spectrum(fluct[:,1],spec["target_fs_hz"])
        rec["response_spectrum"]={**metrics,"retained_s":float(times[-1]-times[0]),
            "basis":"Actual transverse tip response; not a wet eigenmode"}
    except ValueError as exc:
        rec["response_spectrum"]={"status":"UNRESOLVED","reason":str(exc)}
    rec.update(coupled_fsi=True,status="PASS",qualification="Short adapter execution only, not wet-mode or full fluid/solid work-balance validation")


def native_tw(level,case,timeout,duration=.006,burn=.001,window_refinement=1):
    case=case.resolve();case.mkdir(parents=True,exist_ok=False)
    rec=dict(status="FAIL",level=level,provenance="NATIVE_TWO_PARTICIPANT_ATTEMPT",coupled_fsi=False)
    try:
        i=("coarse","medium","fine").index(level)
        spec=dict(line_id="tw-coupled",case_type="thermowell_viv_fsi",pipe_id_m=.3334,
           density_kg_m3=998.,viscosity_pa_s=.001,inlet_velocity_m_s=3.,
           sim_duration_s=duration,burn_in_s=burn,target_fs_hz=2000.,lowpass_cutoff_hz=800.,
           dry_run=False,capture_interface_windows=True,thermowell_spec=dict(insertion_length_m=.20,root_od_m=.024,
           tip_od_m=.024,bore_id_m=.008,tip_thickness_m=.003,youngs_modulus_pa=193e9,
           solid_density_kg_m3=8000.,poisson_ratio=.30,structural_damping_ratio=.0005))
        meta=build_thermowell_viv_case(case,spec,mpi_procs=1,
            mesh_counts=dict(n_side=(4,6,8)[i],n_radial=(5,8,12)[i],n_axial=(8,12,16)[i],n_clear=(3,4,5)[i]),
            solid_counts=dict(n_axial=(8,12,16)[i],n_sector=(8,16,24)[i]),explicit_window_refinement=window_refinement)
        cfg=case/"precice-config.xml"
        if os.environ.get("CFDEI_E4_NODE_FORCE_CANDIDATE")=="1":
            from scripts.ir03_e4c.candidate_config import configure_candidate
            configure_candidate(case)
            meta["coupling"]="EXPERIMENTAL: same reference point space, affine RBF consistent/conservative pair, integrated FV loads scattered by reference face shape weights"
            (case/"CASE_MODEL.json").write_text(json.dumps(meta,indent=2))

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
        measure_completed_tw(fluid,solid,meta,spec,rec)
        app_report=analyze_thermowell_viv(case,spec)["summary"]
        rec["production_report"]={k:app_report[k] for k in ("spectrum_status","observed_peak_tip_resultant_mm","coupling_observations")}
        if app_report["coupling_observations"]["windows"]!=meta["planned_time_windows"]:
            raise ValueError("Production report missed planned native windows")
    except BaseException as e:rec.update(status="FAIL",error=str(e));raise
    finally:
        (case/"receipt.json").write_text(json.dumps(rec,indent=2)); print("COUPLED_RECEIPT",json.dumps(rec),flush=True)


def tutorial(root,output,timeout):
    import shutil
    case=output.resolve();case.mkdir(parents=True,exist_ok=False)
    rec=dict(status="FAIL",provenance="UPSTREAM_COUPLED_SHORT_REPLAY")
    try:
        # Copy only actual participant inputs. The pinned tutorial root has
        # dangling cleanup-script symlinks when extracted without shared tools.
        reference=root.resolve()/"perpendicular-flap"
        shutil.copy2(reference/"precice-config.xml",case/"precice-config.xml")
        for participant in ("fluid-openfoam","solid-calculix"):
            shutil.copytree(reference/participant,case/participant,
                            ignore_dangling_symlinks=True)
        for required in ("fluid-openfoam/system/blockMeshDict","fluid-openfoam/system/controlDict",
                         "fluid-openfoam/0/U","fluid-openfoam/0/p",
                         "solid-calculix/flap.inp","solid-calculix/all.msh",
                         "solid-calculix/fix1_beam.nam","solid-calculix/interface_beam.nam"):
            if not (case/required).is_file():
                raise FileNotFoundError(f"Pinned upstream solver input missing: {required}")
        # Use the unchanged upstream participants with a short explicitly reported
        # end-time only, not an entire reference transient.
        xml=case/"precice-config.xml"
        import re
        source=xml.read_text()
        changed,n=re.subn(r'(<max-time\s+value=")[^"]+(")',r'\g<1>0.05\2',source,count=1)
        if n!=1:raise RuntimeError("Upstream max-time format changed")
        xml.write_text(changed)
        fluid,solid=case/"fluid-openfoam",case/"solid-calculix"
        # Both solver end times must match the shortened upstream exchange.
        control=fluid/"system/controlDict"
        ctrl,n=re.subn(r"(\bendTime\s+)[^;]+;",r"\g<1>0.05;",control.read_text(),count=1)
        if n!=1:raise RuntimeError("Upstream controlDict endTime missing")
        control.write_text(ctrl)
        deck=solid/"flap.inp"
        text,n=re.subn(r"(\*DYNAMIC[^\n]*\n[^,\n]+,\s*)[^\n]+",r"\g<1>0.05",deck.read_text(),count=1)
        if n!=1:raise RuntimeError("Upstream CalculiX dynamic step missing")
        deck.write_text(text)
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
    p.add_argument("--timeout",type=int,default=1800)
    p.add_argument("--duration-s",type=float,default=.006);p.add_argument("--burn-in-s",type=float,default=.001);p.add_argument("--window-refinement",type=int,choices=(1,2,4),default=1);a=p.parse_args()
    if not 0<=a.burn_in_s<a.duration_s:raise ValueError("Invalid coupled observation interval")
    if os.environ.get("WM_PROJECT_VERSION") not in ("2512","v2512"):raise RuntimeError("v2512 required")
    if a.level=="tutorial":tutorial(a.tutorial,a.output,a.timeout)
    else:native_tw(a.level,a.output,a.timeout,a.duration_s,a.burn_in_s,a.window_refinement)
