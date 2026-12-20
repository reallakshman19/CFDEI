"""Actual fixed-fluid and structural native verification (NOT two-way FSI)."""
import argparse
import json
import math
import os
from pathlib import Path
import re
import subprocess
import numpy as np
from app.services.thermowell_builder import build_thermowell_viv_case
from app.services.openfoam_runtime import mesh_receipt,solver_diagnostics
from app.services.signal_history import read_force,read_restarts
from app.services.calculix_history import extract_tip_displacement


def execute(level,case):
    if os.environ.get("WM_PROJECT_VERSION") not in ("2512","v2512"):
        raise RuntimeError("v2512 required")
    case=case.resolve();case.mkdir(parents=True,exist_ok=False)
    rec=dict(level=level,provenance="ACTUAL_UNCOUPLED_NATIVE_SOLVERS",coupled_fsi=False,status="FAIL")
    try:
        idx=("coarse","medium","fine").index(level)
        spec=dict(line_id="tw-uniform", case_type="thermowell_viv_fsi",pipe_id_m=.3334,
             density_kg_m3=998.,viscosity_pa_s=.001,inlet_velocity_m_s=3.,
             sim_duration_s=.06,burn_in_s=.01,target_fs_hz=1000.,lowpass_cutoff_hz=400.,
             dry_run=False,thermowell_spec=dict(insertion_length_m=.20,root_od_m=.024,tip_od_m=.024,
             bore_id_m=.008,tip_thickness_m=.003,youngs_modulus_pa=193e9,solid_density_kg_m3=8000.,
             poisson_ratio=.30,structural_damping_ratio=.0005))
        mesh=dict(n_side=(4,6,8)[idx],n_radial=(5,8,12)[idx],n_axial=(8,12,16)[idx],n_clear=(3,4,5)[idx])
        solid=dict(n_axial=(8,12,16)[idx],n_sector=(8,16,24)[idx])
        meta=build_thermowell_viv_case(case,spec,mpi_procs=1,mesh_counts=mesh,solid_counts=solid)
        (case/"fixture.json").write_text(json.dumps(dict(spec=spec,meta=meta),indent=2))
        def run(args,name,cwd=None):
            with (case/name).open("wb") as log:
                subprocess.run(args,cwd=cwd,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=900)
            return (case/name).read_text(errors="replace")
        fluid,solid_dir=case/"Fluid",case/"Solid"
        run(["blockMesh","-case",str(fluid)],"log.blockMesh")
        rec["mesh_qa"]=mesh_receipt(run(["checkMesh","-case",str(fluid)],"log.checkMesh"))
        # Preserve the coupled dictionary, remove only the adapter function in
        # this explicitly uncoupled test. The actual moving-mesh fields remain.
        control=fluid/"system/controlDict"
        (fluid/"system/controlDict.coupled").write_bytes(control.read_bytes())
        run(["foamDictionary",str(control),"-entry","functions/preCICE_Adapter","-remove"],"log.remove-adapter")
        log=run(["pimpleFoam","-case",str(fluid)],"log.pimpleFoam",fluid)
        if "\nEnd" not in log:raise RuntimeError("No native fluid End")
        rec["solver_diagnostics"]=solver_diagnostics(log)
        forces=read_restarts(fluid/"postProcessing/thermowellForces","force.dat",read_force)
        rec["fluid_force_rows"]=len(forces);rec["final_fluid_time_s"]=float(forces[-1,0])
        rec["fluid_mean_force_n"]=forces[:,1:].mean(axis=0).tolist()
        run(["ccx","-i","thermowell_modal"],"log.ccx-modal",solid_dir)
        modal=(solid_dir/"thermowell_modal.dat").read_text(errors="replace")
        # Native CalculiX prints eigenvalue, angular frequency, frequency, imaginary part.
        frequencies=[]
        for line in modal.splitlines():
            parts=line.split()
            if len(parts)==5 and parts[0].isdigit():
                try:
                    mode,eigen,rad,hz,imag=map(float,parts)
                    if eigen>0 and hz>0 and abs(rad/(2*math.pi)-hz)<max(.01,hz*1e-4):
                        frequencies.append(hz)
                except ValueError:pass
        if not frequencies:raise RuntimeError("Missing native positive eigenfrequencies")
        tw=spec["thermowell_spec"]
        area=math.pi/4*(tw["tip_od_m"]**2-tw["bore_id_m"]**2)
        inertia=math.pi/64*(tw["tip_od_m"]**4-tw["bore_id_m"]**4)
        eb=1.875104068711961**2/(2*math.pi*tw["insertion_length_m"]**2)*math.sqrt(tw["youngs_modulus_pa"]*inertia/(tw["solid_density_kg_m3"]*area))
        rec.update(native_dry_frequencies_hz=frequencies,uniform_eb_hz=eb,native_first_mode_relative_error=abs(frequencies[0]-eb)/eb)
        # Independently prescribed unit force, distributed among real tip nodes.
        deck=(solid_dir/"thermowell.inp").read_text()
        load="*CLOAD\nNsurface, 1, 0.0\nNsurface, 2, 0.0\nNsurface, 3, 0.0"
        deck=deck.replace(load,f"*CLOAD\nNtip, 1, {1/len(meta['solid']['tip_nodes']):.12g}")
        (solid_dir/"thermowell_unit_load.inp").write_text(deck)
        run(["ccx","-i","thermowell_unit_load"],"log.ccx-dynamic",solid_dir)
        output=extract_tip_displacement(solid_dir/"thermowell_unit_load.dat",solid_dir/"unit_load_tip.csv",meta["solid"]["tip_nodes"])
        disp=np.loadtxt(output,delimiter=",",skiprows=1)
        rec.update(ccx_dynamic_rows=len(disp),ccx_unit_load_peak_x_m=float(abs(disp[:,1]).max()),ccx_last_time_s=float(disp[-1,0]))
        if rec["ccx_last_time_s"] < spec["sim_duration_s"]-2*meta["delta_t"]:
            raise RuntimeError("Native structural dynamic history incomplete")
        rec["status"]="PASS"
    except BaseException as exc:
        rec["error"]=str(exc);raise
    finally:
        (case/"receipt.json").write_text(json.dumps(rec,indent=2))
        print("P4_TW_RECEIPT",json.dumps(rec),flush=True)


if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--level",choices=("coarse","medium","fine"),required=True)
    p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();execute(a.level,a.output)
