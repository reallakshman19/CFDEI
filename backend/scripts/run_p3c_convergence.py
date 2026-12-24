"""Native numerical sensitivity campaign; execute one geometry/level per job.

All analysis consumes native OpenFOAM histories. The target is a diagnostic,
not a plant clearance or a new solver default. Mesh sensitivity is distinct
from temporal sensitivity and from validation against a physical experiment.
"""
import argparse
import json
import math
import os
from pathlib import Path
import subprocess
import time

import numpy as np
from app.services.openfoam_builder import build_openfoam_case
from app.services.deadleg_builder import build_deadleg_fip_case
from app.services.openfoam_runtime import (decompose, mesh_receipt, run_precursor,
                                           solver_command, solver_diagnostics)
from app.services.signal_history import read_force, read_probe, read_restarts, resample_histories, spectrum, native_window_rms
from run_p3_live_benchmarks import ELBOW, TEE
from app.services.acoustic_diagnostics import pressure_window_diagnostics, pressure_probe_coherence


def fixture(geometry, level, *, velocity=None, branch_length=None, branch_diameter=None, retained_periods=None, burn_periods=None, sample_rate=None, cutoff=None, probe_fractions=None):
    elbow = geometry == "elbow"
    d, u = .12, 5. if elbow else 10.
    if velocity is not None:u=velocity
    length=.22 if branch_length is None else branch_length
    diameter=.055 if branch_diameter is None else branch_diameter
    if not u>0 or not length>0 or not 0<diameter<d: raise ValueError("Invalid explicit fixture velocity/branch dimensions")
    # One full nominal flow-through removed, then five retained. For tee,
    # ten periods removed plus fifty retained at the nominal 1-D frequency.
    period = (15 + 1.5 * math.pi / 2) * d / u if elbow else 4*length/347.2
    burn_count=(1 if elbow else 10) if burn_periods is None else burn_periods
    retained=(5 if elbow else 50) if retained_periods is None else retained_periods
    if not burn_count>=0 or not retained>0:raise ValueError("Invalid requested periods")
    burn=burn_count*period
    duration=burn+retained*period
    spec = dict(line_id=f"{geometry}-{level}", case_type="elbow_fit_des" if elbow else "deadleg_fip_les",
                pipe_id_m=d, density_kg_m3=998. if elbow else 1.1766,
                viscosity_pa_s=.001 if elbow else 1.85e-5,
                inlet_velocity_m_s=u, sim_duration_s=duration, burn_in_s=burn,
                target_fs_hz=(500. if elbow else 2000.) if sample_rate is None else sample_rate, lowpass_cutoff_hz=(200. if elbow else 800.) if cutoff is None else cutoff,
                dry_run=False, run_precursor_rans=True, bend_radius_d=1.5,
                bends=[dict(bend_id="ELB_01",patch_name="elbow_01_wall",node_id=1050,cof_r=[0,0,0])])
    if not elbow:
        spec["dead_leg_spec"] = dict(branch_length_m=length,branch_id_m=diameter,junction_edge="sharp",
                                    chamfer_radius_m=0.,sound_speed_m_s=347.2,
                                    operating_pressure_pa=101325.,operating_temp_k=300.,
                                    molar_mass_kg_kmol=28.97,enable_libacoustics=False,pressure_probe_fractions=probe_fractions)
    return spec, period


def exact_window(raw,start,end):
    """Matched physical analysis window, with interpolation only where recorded."""
    t=np.asarray(raw[:,0]);values=np.asarray(raw[:,1:]);
    if t[0]>start or t[-1]<end or not start<end or np.any(np.diff(t)<=0):raise ValueError("Exact analysis window not covered by native history")
    inside=(t>start)&(t<end);tt=np.r_[start,t[inside],end]
    return np.column_stack([tt,*[np.interp(tt,t,c) for c in values.T]])


def measure(raw, spec, *, match_window=False):
    if match_window:raw=exact_window(raw,spec["burn_in_s"],spec["sim_duration_s"])
    fs, cutoff = spec["target_fs_hz"], spec["lowpass_cutoff_hz"]
    t, [(mean, fluct, native_fs)] = resample_histories([raw],spec["burn_in_s"],fs,cutoff)
    metrics = []
    for i, y in enumerate(fluct.T):
        freq, psd, m = spectrum(y,fs)
        halves = np.array_split(y,2)
        m["mean"] = float(mean[i])
        m["half_window_rms"] = [float(np.std(part)) for part in halves]
        m["freq_hz"] = freq.tolist()
        m["psd_density"] = psd.tolist()
        metrics.append(m)
    return dict(sample_rows=len(t), native_supported_fs_hz=native_fs,
                analysis_duration_s=float(t[-1]-t[0]), analysis_window_s=[float(t[0]),float(t[-1])], metrics=metrics,
                native_unfiltered_rms=native_window_rms(raw,float(t[0]),float(t[-1])).tolist())


def prescribed_inlet(mean, frequency_hz, duration, fraction=.01):
    """Explicit validation experiment only: time table, never production default."""
    if not all(math.isfinite(x) and x>0 for x in (mean,frequency_hz,duration,fraction)) or fraction>=.25:
        raise ValueError("Invalid prescribed inlet excitation")
    count=math.ceil(duration*frequency_hz*128)
    t=np.linspace(0.,duration,count+1)
    velocity=mean*(1+fraction*np.sin(2*math.pi*frequency_hz*t))
    table=" ".join(f"({x:.12g} ({u:.12g} 0 0))" for x,u in zip(t,velocity))
    return "{ type uniformFixedValue; uniformValue table ("+table+"); value uniform ("+str(mean)+" 0 0); }",dict(frequency_hz=frequency_hz,mean_velocity_m_s=mean,amplitude_m_s=mean*fraction,table_rows=len(t),duration_s=duration)


def synchronous_pressure(raw, frequency_hz, burn, end):
    """Signed synchronous fit against declared inlet sine; no manufactured resonance."""
    t=np.asarray(raw[:,0]);y=np.asarray(raw[:,1:]);period=1/frequency_hz
    if len(t)<3 or not np.isfinite(raw).all() or np.any(np.diff(t)<=0) or np.max(np.diff(t))>period/16:
        raise ValueError("Native source history has an invalid time base or too few points per excitation period")
    results=[]
    for a,b in ((burn,end), (burn,(burn+end)/2), ((burn+end)/2,end)):
        # Interpolate only within actual native time coverage, uniformly sample at
        # <= 1/64 period. No FFT-bin substitution or extrapolation.
        lo=max(a,float(t[0]));hi=min(b,float(t[-1]));n=math.floor((hi-lo)*frequency_hz*64)+1
        if hi-lo<5*period or n<320:raise ValueError("Less than five actual excitation periods in fit window")
        tt=np.linspace(lo,hi,n);yy=np.column_stack([np.interp(tt,t,y[:,j]) for j in range(y.shape[1])]);w=2*math.pi*frequency_hz*tt
        Z=np.column_stack((np.ones(len(tt)),np.sin(w),np.cos(w)))
        beta=np.linalg.lstsq(Z,yy,rcond=None)[0];res=yy-Z@beta
        results.append(dict(start_s=lo,end_s=hi,rows=n,periods=(hi-lo)*frequency_hz,mean_pa=beta[0].tolist(),sine_pa=beta[1].tolist(),cosine_pa=beta[2].tolist(),amplitude_pa=np.hypot(beta[1],beta[2]).tolist(),phase_deg=np.degrees(np.arctan2(beta[2],beta[1])).tolist(),residual_rms_pa=np.sqrt(np.mean(res**2,axis=0)).tolist()))
    return results


def execute(geometry, level, case, ranks, timeout, *, explicit_dt_s=None, excitation_ratio=None, **fixture_options):
    if os.environ.get("WM_PROJECT_VERSION") not in ("2512","v2512"):
        raise RuntimeError("Real OpenFOAM v2512 environment required")
    case = case.resolve()
    case.mkdir(parents=True,exist_ok=False)
    spec, period = fixture(geometry,level,**fixture_options)
    idx = {"coarse":0,"medium":1,"fine":2,"medium-half-dt":1}[level]
    elbow = geometry == "elbow"
    # Keep one common maximum step for the three spatial levels, sized for
    # the fine mesh; halve it only for the separate medium time experiment.
    receipt = dict(geometry=geometry,level=level,ranks=ranks,
                   period_s=period,fixture_inputs={"velocity_m_s":spec["inlet_velocity_m_s"],"dead_leg_spec":spec.get("dead_leg_spec"),"duration_s":spec["sim_duration_s"],"burn_in_s":spec["burn_in_s"]},fixture_kind="ACTUAL_SOLVER",engineering_qualified=False)
    started = time.monotonic()
    def run(args,name):
        with (case/name).open("wb") as log:
            subprocess.run(args,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=timeout)
        return (case/name).read_text(errors="replace")
    try:
        if elbow:
            meta = build_openfoam_case(case,spec,ranks,mesh_counts=ELBOW[idx],precursor_iterations=250)
            max_dt = min(meta["delta_t"],.0002)
            solver="pimpleFoam"
        else:
            if geometry=="circular-tee":
                spec["dead_leg_spec"].update(geometry="circular_saddle",circular_cells_per_diameter=(6,8,10)[idx])
            meta = build_deadleg_fip_case(case,spec,ranks,mesh_counts=TEE[idx])
            # Fine nominal cell spacing at short-tee level gives dt ~ O(10 us).
            # Use a common acoustic step, not a convective CFL alone.
            max_dt = min(meta["delta_t"], 6.5e-6)
            solver="rhoPimpleFoam"
        if level == "medium-half-dt":
            max_dt *= .5
        if explicit_dt_s is not None:
            if not math.isfinite(explicit_dt_s) or not 0<explicit_dt_s<=max_dt:
                raise ValueError(f"Explicit dt {explicit_dt_s} exceeds builder/common stability cap {max_dt}")
            max_dt=explicit_dt_s
            run(["foamDictionary",str(case/"system"/"controlDict"),"-entry","adjustTimeStep","-set","no"],"log.set-fixed-time-step")
            for field in ("timePrecision","writePrecision"):
                run(["foamDictionary",str(case/"system"/"controlDict"),"-entry",field,"-set","12"],f"log.set-{field}")
            # Round only solver execution horizon upward to a complete step;
            # every physical comparison is clipped to the declared same interval.
            native_end=math.ceil(spec["sim_duration_s"]/max_dt)*max_dt
            run(["foamDictionary",str(case/"system"/"controlDict"),"-entry","endTime","-set",str(native_end)],"log.set-complete-step-end")
            receipt["native_execution_end_s"]=native_end
            if elbow:
                run(["foamDictionary",str(case/"system"/"controlDict"),"-entry","functions/forces_ELB_01/writeInterval","-set","1"],"log.set-every-step-force")
        receipt["time_basis"]="EXPLICIT_FIXED_DT" if explicit_dt_s is not None else "ADAPTIVE_MAXIMUM_DT"
        receipt["requested_dt_s"]=max_dt
        if excitation_ratio is not None:
            if elbow or not .5<=excitation_ratio<=1.5:raise ValueError("Prescribed acoustic excitation requires circular/tee case and ratio within .5–1.5")
            condition,source=prescribed_inlet(spec["inlet_velocity_m_s"],excitation_ratio/period,receipt.get("native_execution_end_s",spec["sim_duration_s"]))
            # Preserve original and use a file rather than a shell argument for
            # the long time table. OpenFOAM's parser verifies the modified input.
            import re
            path=case/"0"/"U";original=path.read_text();(case/"0"/"U.unforced").write_text(original)
            revised,count=re.subn(r"(?m)^\s*inlet\s*\{[^{}]*\}","\n    inlet "+condition,original)
            if count!=1:raise ValueError("Expected exactly one generated inlet entry")
            path.write_text(revised)
            parsed=run(["foamDictionary",str(path),"-entry","boundaryField/inlet/type","-value"],"log.set-excitation")
            if "uniformFixedValue" not in parsed:raise ValueError("Native inlet syntax not verified")
            receipt["prescribed_inlet"]=source

        for field in ("deltaT","maxDeltaT"):
            run(["foamDictionary",str(case/"system"/"controlDict"),"-entry",field,
                 "-set",str(max_dt)],f"log.set-{field}")
        (case/"fixture.json").write_text(json.dumps(dict(spec=spec,meta=meta,max_delta_t_s=max_dt,
                                                        period_s=period,ranks=ranks),indent=2))
        run(["blockMesh","-case",str(case)],"log.blockMesh")
        if geometry=="circular-tee":
            run(["snappyHexMesh","-overwrite","-case",str(case)],"log.snappyHexMesh")
        receipt["mesh_qa"] = mesh_receipt(run(["checkMesh","-case",str(case)],"log.checkMesh"))
        if elbow:
            receipt["precursor"] = run_precursor(case,ranks,run)
        else:
            run(["setFields","-case",str(case)],"log.setFields")
            decompose(case,ranks,run)
        log = run(solver_command(solver,case,ranks),f"log.{solver}")
        if "\nEnd" not in log:
            raise RuntimeError("No normal solver completion marker")
        receipt["solver_diagnostics"]=solver_diagnostics(log)
        if explicit_dt_s is not None:
            import re
            times=[float(v) for v in re.findall(r"^Time = ([0-9.eE+-]+)\s*$",log,re.M)]
            diffs=np.diff(times)
            if len(diffs)<2:raise ValueError("Native fixed-step history missing")
            receipt["realized_dt_s"]={"min":float(diffs.min()),"median":float(np.median(diffs)),"max":float(diffs.max()),"steps":len(times)}
            if not np.allclose(diffs,explicit_dt_s,rtol=1e-3,atol=1e-10):raise ValueError("Native log time increments do not match fixed step")

        if elbow:
            root=case/"postProcessing"/"forces_ELB_01"
            force=read_restarts(root,"force.dat",read_force)
            moment=read_restarts(root,"moment.dat",read_force)
            receipt.update(force=measure(force,spec,match_window=explicit_dt_s is not None),moment=measure(moment,spec,match_window=explicit_dt_s is not None),history_rows=len(force))
            final_time=float(force[-1,0])
        else:
            pressure=read_restarts(case/"postProcessing"/"deadlegProbes","p",read_probe)
            force=read_restarts(case/"postProcessing"/"teeForces","force.dat",read_force)
            receipt.update(pressure=measure(pressure,spec,match_window=explicit_dt_s is not None),force=measure(force,spec,match_window=explicit_dt_s is not None),history_rows=len(pressure))
            compared_pressure=exact_window(pressure,spec["burn_in_s"],spec["sim_duration_s"]) if explicit_dt_s is not None else pressure
            _,[(_,fluct,_)] = resample_histories([compared_pressure],spec["burn_in_s"],spec["target_fs_hz"],spec["lowpass_cutoff_hz"])
            receipt["acoustic_windows"]=pressure_window_diagnostics(fluct[:,0],spec["target_fs_hz"],1/period,spec["lowpass_cutoff_hz"])
            receipt["probe_coherence"]=pressure_probe_coherence(fluct,spec["target_fs_hz"],1/period,spec["lowpass_cutoff_hz"])
            final_time=float(pressure[-1,0])
            if excitation_ratio is not None:
                receipt["synchronous_pressure_fit"]=synchronous_pressure(pressure,receipt["prescribed_inlet"]["frequency_hz"],spec["burn_in_s"],min(final_time,spec["sim_duration_s"]))

        receipt.update(final_time_s=final_time,nominal_retained_periods=(final_time-spec["burn_in_s"])/period)
        if final_time < spec["sim_duration_s"]-max_dt*2:
            raise RuntimeError("Incomplete native history")
        receipt["status"]="PASS"
    except BaseException as exc:
        receipt.update(status="FAIL",error=str(exc))
        raise
    finally:
        receipt["elapsed_s"]=time.monotonic()-started
        (case/"receipt.json").write_text(json.dumps(receipt,indent=2))
        print("P3C_RECEIPT",json.dumps({k:v for k,v in receipt.items() if k not in ("force","moment","pressure")}),flush=True)


if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("--geometry",choices=("elbow","tee","circular-tee"),required=True)
    p.add_argument("--level",choices=("coarse","medium","fine","medium-half-dt"),required=True)
    p.add_argument("--output",type=Path,required=True)
    p.add_argument("--ranks",type=int,required=True)
    p.add_argument("--timeout",type=int,required=True)
    p.add_argument("--velocity",type=float)
    p.add_argument("--branch-length",type=float)
    p.add_argument("--branch-diameter",type=float)
    p.add_argument("--retained-periods",type=float)
    p.add_argument("--burn-periods",type=float)
    p.add_argument("--sample-rate",type=float)
    p.add_argument("--cutoff",type=float)
    p.add_argument("--probe-fractions",type=lambda s:[float(v) for v in s.split(",")])
    p.add_argument("--explicit-dt-s",type=float)
    p.add_argument("--excitation-ratio",type=float)
    a=p.parse_args()
    execute(a.geometry,a.level,a.output,a.ranks,a.timeout,velocity=a.velocity,branch_length=a.branch_length,branch_diameter=a.branch_diameter,retained_periods=a.retained_periods,burn_periods=a.burn_periods,sample_rate=a.sample_rate,cutoff=a.cutoff,probe_fractions=a.probe_fractions,explicit_dt_s=a.explicit_dt_s,excitation_ratio=a.excitation_ratio)
