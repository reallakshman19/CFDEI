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
from app.services.signal_history import read_force, read_restarts, resample_histories, spectrum
from run_p3_live_benchmarks import ELBOW, TEE
from app.services.fip_post import read_deadleg_probes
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


def measure(raw, spec):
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
                analysis_duration_s=float(t[-1]-t[0]), metrics=metrics)


def measure_fip_histories(case: Path, spec: dict, period: float) -> dict:
    pressure = read_deadleg_probes(case, spec)
    force = read_restarts(case / "postProcessing" / "teeForces", "force.dat", read_force)
    fs, cutoff = spec["target_fs_hz"], spec["lowpass_cutoff_hz"]
    _, [(_, fluct, _)] = resample_histories([pressure], spec["burn_in_s"], fs, cutoff)
    return {
        "pressure": measure(pressure, spec),
        "force": measure(force, spec),
        "history_rows": len(pressure),
        "final_time_s": float(min(pressure[-1, 0], force[-1, 0])),
        "acoustic_windows": pressure_window_diagnostics(fluct[:, 0], fs, 1 / period, cutoff),
        "probe_coherence": pressure_probe_coherence(fluct, fs, 1 / period, cutoff),
    }


def execute(geometry, level, case, ranks, timeout, **fixture_options):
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
        if elbow:
            root=case/"postProcessing"/"forces_ELB_01"
            force=read_restarts(root,"force.dat",read_force)
            moment=read_restarts(root,"moment.dat",read_force)
            receipt.update(force=measure(force,spec),moment=measure(moment,spec),history_rows=len(force))
            final_time=float(force[-1,0])
        else:
            receipt.update(measure_fip_histories(case, spec, period))
            final_time=receipt["final_time_s"]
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
    a=p.parse_args()
    execute(a.geometry,a.level,a.output,a.ranks,a.timeout,velocity=a.velocity,branch_length=a.branch_length,branch_diameter=a.branch_diameter,retained_periods=a.retained_periods,burn_periods=a.burn_periods,sample_rate=a.sample_rate,cutoff=a.cutoff,probe_fractions=a.probe_fractions)
