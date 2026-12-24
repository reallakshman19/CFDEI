"""Re-reduce complete native FIP histories without re-running the CFD solver.
Only explicit multi-probe experiments use this reader; production scalar contract remains unchanged.
"""
import argparse
import json
import math
import re
from pathlib import Path
import numpy as np
from app.services.signal_history import read_force, read_restarts, validate_rows, resample_histories, spectrum, native_window_rms
from app.services.acoustic_diagnostics import pressure_window_diagnostics, pressure_probe_coherence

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



def read_native_probes(path, expected_xyz):
    coords={}; header=None; data=[]
    for line in path.read_text().splitlines():
        line=line.strip()
        if not line:continue
        if line.startswith("#"):
            match=re.match(r"#\s*Probe\s+(\d+)\s*\(([^()]*)\)\s*$",line)
            if match:
                idx=int(match[1])
                if idx in coords:raise ValueError("Duplicate native probe identity")
                coords[idx]=[float(x) for x in match[2].split()]
            elif re.match(r"#\s*Time\b",line):
                if header is not None:raise ValueError("Duplicate native Time header")
                header=[int(x) for x in line.lstrip("#").split()[1:]]
            continue
        if header is None:raise ValueError("Missing native probe Time header")
        parts=line.split()
        if len(parts)!=len(header)+1:raise ValueError("Native probe column count mismatch")
        data.append([float(x) for x in parts])
    expected=np.asarray(expected_xyz,dtype=float)
    ids=list(range(len(expected)))
    if expected.ndim!=2 or expected.shape[1]!=3 or not len(expected) or header!=ids or sorted(coords)!=ids:
        raise ValueError("Native probe identity/order mismatch")
    actual=np.array([coords[i] for i in ids])
    if actual.shape!=expected.shape or not np.isfinite(actual).all() or not np.allclose(actual,expected,rtol=1e-8,atol=1e-9):
        raise ValueError("Native probe coordinate mismatch")
    if len(np.unique(actual,axis=0))!=len(expected):raise ValueError("Duplicate native probe locations")
    return validate_rows(data,path)


def experimental_probe_coherence(fluct, fs, nominal_hz, cutoff):
    """E3-specific acoustic diagnostic, not a source criterion or lock-in proof.

    Preserve the original four-cycle cross-spectrum as a coarse-bin diagnostic.
    Report a band-resolved estimate only for sufficient resolution, three
    non-overlapping segment lengths, and majority in-band full-window power
    in BOTH probes. The 50% criterion is declared developer diagnostic scope,
    not an EI acceptance limit. No prescribed source fit is changed.
    """
    from scipy.signal import coherence, csd, welch
    v=np.asarray(fluct,dtype=float)
    old=pressure_probe_coherence(v,fs,nominal_hz,cutoff)
    lo,hi=.88*nominal_hz,1.12*nominal_hz
    old["interpretation"]="Four-cycle coarse-bin diagnostic only; bin centre is not evidence of nominal-band signal."
    for p in old.get("pairs",[]):
        if p["status"]=="OBSERVED": p["status"]="COARSE_BIN_ONLY"
    n=max(16,math.ceil(12*fs/nominal_hz))
    df=fs/n
    out=dict(status="UNRESOLVED",samples=len(v),segment_samples=n,segment_duration_s=n/fs,
             bin_width_hz=df,nonoverlap_segment_count=len(v)//n,
             nominal_band_hz=[lo,hi],minimum_full_window_band_power_fraction=.5,
             phase_convention="Other probe phase relative to reference, angle(conj(reference)*other), degrees",
             coarse_bin_diagnostic=old,pairs=[],engineering_qualified=False,
             interpretation="Band-resolved cross-spectrum diagnostic only; spontaneous lock-in and plant qualification remain unverified.")
    if v.shape[1]<2 or len(v)//n<3 or df>.12*nominal_hz or cutoff<=hi:
        out["reason"]="Insufficient independent segment lengths, frequency resolution, probe count or retained bandwidth"
        return out
    powers=[pressure_window_diagnostics(v[:,j],fs,nominal_hz,cutoff)["full"] for j in range(v.shape[1])]
    out["full_window_probe_band_power_fraction"]=[p["nominal_band_energy_fraction"] for p in powers]
    out["full_window_probe_global_peak_hz"]=[p["global_peak_hz"] for p in powers]
    for j in range(1,v.shape[1]):
        a,b=powers[0],powers[j]
        pair=dict(reference_probe=0,other_probe=j,status="UNRESOLVED",
                  reference_band_power_fraction=a["nominal_band_energy_fraction"],
                  other_band_power_fraction=b["nominal_band_energy_fraction"])
        out["pairs"].append(pair)
        if any(p["nominal_band_energy_fraction"] is None or p["nominal_band_energy_fraction"]<.5 or
               p["global_peak_hz"] is None or not lo<=p["global_peak_hz"]<=hi for p in (a,b)):
            pair["reason"]="Both probes must have a dominant, resolved full-window in-band signal; no nominal coherence inferred"
            continue
        f,c=coherence(v[:,0],v[:,j],fs=fs,nperseg=n,noverlap=n//2)
        _,z=csd(v[:,0],v[:,j],fs=fs,nperseg=n,noverlap=n//2)
        _,pa=welch(v[:,0],fs=fs,nperseg=n,noverlap=n//2)
        _,pb=welch(v[:,j],fs=fs,nperseg=n,noverlap=n//2)
        valid=np.flatnonzero((f>=lo)&(f<=hi)&np.isfinite(c)&np.isfinite(z)&(pa>0)&(pb>0))
        if len(valid)<2:
            pair["reason"]="Fewer than two supported nominal-band spectral bins"
            continue
        i=valid[np.argmax((pa[valid]/pa.sum())*(pb[valid]/pb.sum()))]
        pair.update(status="BAND_DIAGNOSTIC",frequency_hz=float(f[i]),coherence=float(c[i]),phase_deg=float(np.angle(z[i],deg=True)),
                    reference_segment_bin_power_fraction=float(pa[i]/pa.sum()),other_segment_bin_power_fraction=float(pb[i]/pb.sum()))
    if any(p["status"]=="BAND_DIAGNOSTIC" for p in out["pairs"]):out["status"]="DIAGNOSTIC"
    return out


def reduce_pressure_case(case,spec,meta,receipt,period,explicit_dt_s,excitation_ratio=None):
    expected=meta["pressure_probe_xyz"]
    pressure=read_restarts(case/"postProcessing"/"deadlegProbes","p",lambda p:read_native_probes(p,expected))
    force=read_restarts(case/"postProcessing"/"teeForces","force.dat",read_force)
    receipt.update(pressure=measure(pressure,spec,match_window=explicit_dt_s is not None),force=measure(force,spec,match_window=explicit_dt_s is not None),history_rows=len(pressure),
                   pressure_probe_xyz=expected,pressure_probe_basis="actual native ordered probe IDs and XYZ verified against generated fixture")
    compared=exact_window(pressure,spec["burn_in_s"],spec["sim_duration_s"]) if explicit_dt_s is not None else pressure
    _,[(_,fluct,_)] = resample_histories([compared],spec["burn_in_s"],spec["target_fs_hz"],spec["lowpass_cutoff_hz"])
    receipt["acoustic_windows"]=pressure_window_diagnostics(fluct[:,0],spec["target_fs_hz"],1/period,spec["lowpass_cutoff_hz"])
    receipt["probe_coherence"]=experimental_probe_coherence(fluct,spec["target_fs_hz"],1/period,spec["lowpass_cutoff_hz"])
    final_time=float(pressure[-1,0])
    if excitation_ratio is not None:
        receipt["synchronous_pressure_fit"]=synchronous_pressure(pressure,receipt["prescribed_inlet"]["frequency_hz"],spec["burn_in_s"],min(final_time,spec["sim_duration_s"]))
    return final_time

def reduce_existing(case):
    source=json.loads((case/"receipt.json").read_text())
    fixture=json.loads((case/"fixture.json").read_text())
    if source.get("fixture_kind")!="ACTUAL_SOLVER" or source.get("geometry") not in ("tee","circular-tee") or not source.get("mesh_qa",{}).get("passed") or source.get("error","").split(" in ")[0]!="Expected one scalar pressure probe":
        raise ValueError("Only completed actual multi-probe parser failures may be re-reduced")
    log=(case/"log.rhoPimpleFoam").read_text(errors="replace")
    if "\nEnd" not in log:raise ValueError("Native solver did not end")
    dt=source["requested_dt_s"];observed=source["realized_dt_s"]
    if source["time_basis"]!="EXPLICIT_FIXED_DT" or not all(math.isclose(observed[k],dt,rel_tol=1e-3,abs_tol=1e-10) for k in ("min","median","max")):
        raise ValueError("Native fixed-step evidence invalid")
    spec,meta,period=fixture["spec"],fixture["meta"],fixture["period_s"]
    if not math.isclose(period,source["period_s"],rel_tol=1e-12):raise ValueError("Wrong native fixture period")
    if not math.isclose(spec["sim_duration_s"],source["fixture_inputs"]["duration_s"],rel_tol=1e-12):raise ValueError("Wrong native fixture duration")
    receipt=dict(source);receipt["original_status"]=receipt.pop("status");receipt["original_error"]=receipt.pop("error")
    prescribed=receipt.get("prescribed_inlet")
    excitation_ratio=prescribed["frequency_hz"]*period if prescribed else None
    final=reduce_pressure_case(case,spec,meta,receipt,period,dt,excitation_ratio)
    if final<spec["sim_duration_s"]-dt*2:raise ValueError("Incomplete native history")
    receipt.update(status="PASS",postprocessing_basis="RE_REDUCED_ORIGINAL_ACTUAL_NATIVE_ARTIFACT",final_time_s=final,nominal_retained_periods=(final-spec["burn_in_s"])/period)
    return receipt

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("case",type=Path);a=p.parse_args()
    receipt=reduce_existing(a.case)
    (a.case/"receipt-reduced.json").write_text(json.dumps(receipt,indent=2))
    print(json.dumps({k:v for k,v in receipt.items() if k not in ("pressure","force","moment")}))
