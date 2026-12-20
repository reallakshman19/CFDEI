"""Strict native OpenFOAM v2512 histories and time-domain spectral contracts."""
import re
from pathlib import Path

import numpy as np
from scipy.signal import butter, sosfiltfilt, welch


def read_force(path: Path):
    header = ""
    rows = []
    for line in path.read_text().splitlines():
        line = line.strip()
        if line.startswith("#"):
            if re.match(r"#\s*Time\b", line, re.I):
                header = line.lower()
            continue
        if not line:
            continue
        vectors = re.findall(r"\(([^()]*)\)",line)
        fields = header.lstrip("#").split()[1:]
        # v2512 native ASCII has flat total_x/y/z, pressure_x/y/z,
        # viscous_x/y/z (and optional porous_x/y/z). Older output uses tuples.
        flat_groups = [f"{group}_{axis}" for group in ("total","pressure","viscous") for axis in "xyz"]
        porous = [f"porous_{axis}" for axis in "xyz"]
        time = float(line.split()[0])
        if vectors:
            data = np.array([[float(v) for v in vector.split()] for vector in vectors])
            expected = (["total","pressure","viscous"],["total","pressure","viscous","porous"])
            # Explicit legacy tuple dialect: three force vectors followed by three moments.
            if fields in (["(pressure","viscous","porous)"],
                          ["forces(pressure","viscous","porous)","moment(pressure","viscous","porous)"]):
                if data.shape != (6,3) or not np.isfinite(data).all():
                    raise ValueError(f"Invalid legacy force/moment vectors: {path}")
                rows.append([time,*data[:3].sum(axis=0)])
                continue
            if fields == ["total_x","total_y","total_z"] and len(data)==1:
                groups=1
            elif fields in expected:
                groups=len(fields)
            else:
                raise ValueError(f"Unsupported parenthesized force header: {header}")
        else:
            if fields not in (flat_groups,flat_groups+porous):
                raise ValueError(f"Unsupported flat force header: {header}")
            values = [float(v) for v in line.split()[1:]]
            groups=len(fields)//3
            if len(values)!=len(fields):
                raise ValueError(f"Wrong number of flat force columns in {path}")
            data=np.asarray(values).reshape(groups,3)
        if data.shape != (groups,3):
            raise ValueError(f"Invalid force vectors in {path}")
        total=data[0]
        if groups>1 and not np.all(np.abs(total-data[1:].sum(axis=0)) <= 2e-5*np.abs(data[1:]).sum(axis=0)+1e-10):
            raise ValueError(f"Total force does not equal components: {path}")
        rows.append([time,*total])
    return validate_rows(rows,path)


def read_legacy_force_moment(path: Path):
    """Explicit legacy six-vector records: force N, moment N m, unchanged reference."""
    fields = None
    rows = []
    for raw in path.read_text().splitlines():
        line = raw.strip()
        if re.match(r"#\s*Time\b", line, re.I):
            fields = line.lower().lstrip("#").split()[1:]
        if not line or line.startswith("#"):
            continue
        if fields not in (["(pressure","viscous","porous)"],
                          ["forces(pressure","viscous","porous)","moment(pressure","viscous","porous)"]):
            raise ValueError("Unsupported legacy force/moment dialect")
        vectors = np.asarray([[float(x) for x in v.split()] for v in re.findall(r"\(([^()]*)\)",line)])
        if vectors.shape != (6,3) or not np.isfinite(vectors).all():
            raise ValueError("Invalid legacy load component record")
        rows.append([float(line.split()[0]), *vectors[:3].sum(axis=0), *vectors[3:].sum(axis=0)])
    return validate_rows(rows,path)


def transform_force_moment(force, moment, rotation, old_origin_from_new):
    """Rigid transform to new axes and origin: M_new = R M_old + r(new→old) × R F."""
    force, moment, rotation, arm = map(np.asarray, (force,moment,rotation,old_origin_from_new))
    if (force.shape[-1:]!=(3,) or moment.shape!=force.shape or rotation.shape!=(3,3)
            or arm.shape!=(3,) or not all(np.isfinite(x).all() for x in (force,moment,rotation,arm))
            or not np.allclose(rotation.T@rotation,np.eye(3),atol=1e-10)
            or not np.isclose(np.linalg.det(rotation),1,atol=1e-10)):
        raise ValueError("Invalid rigid load transform")
    transformed = force@rotation.T
    return transformed, moment@rotation.T + np.cross(arm,transformed)


def read_probe(path: Path, probe_count: int = 1):
    rows = []
    for line in path.read_text().splitlines():
        if line.strip() and not line.lstrip().startswith("#"):
            parts = line.split()
            if len(parts) != probe_count + 1:
                raise ValueError(f"Expected {probe_count} scalar pressure probe(s) in {path}")
            rows.append([float(x) for x in parts])
    return validate_rows(rows,path)


def validate_rows(rows,path):
    data = np.asarray(rows,dtype=float)
    if data.ndim != 2 or len(data)<2 or not np.isfinite(data).all():
        raise ValueError(f"Missing or non-finite history in {path}")
    if np.any(np.diff(data[:,0])<=0):
        raise ValueError(f"Non-increasing timestamps in {path}")
    return data


def read_restarts(directory, filename, parser):
    segments = []
    for path in directory.glob(f"*/{filename}"):
        try:
            start = float(path.parent.name)
        except ValueError:
            continue
        if np.isfinite(start):
            segments.append((start,path))
    if not segments:
        raise FileNotFoundError(f"Missing {filename.replace('.dat', '')} history in {directory}")
    merged = None
    for _,path in sorted(segments):
        data = parser(path)
        merged = data if merged is None else np.concatenate((merged[merged[:,0]<data[0,0]],data))
    return validate_rows(merged,directory)


def resample_histories(histories, burn_in, fs, cutoff):
    """Intersection only; filter at a conservative raw rate before downsampling."""
    if not 0 < cutoff < fs/2:
        raise ValueError("low-pass cutoff must be strictly below target Nyquist")
    trimmed = [d[d[:,0]>=burn_in] for d in histories]
    if any(len(d)<16 for d in trimmed):
        raise ValueError("Insufficient history after burn-in")
    t0 = max(d[0,0] for d in trimmed)
    t1 = min(d[-1,0] for d in trimmed)
    count = int(np.floor((t1-t0)*fs+1e-9))+1
    if count<16:
        raise ValueError("Insufficient common history after burn-in")
    target = t0+np.arange(count)/fs
    result=[]
    for d in trimmed:
        # Conservative rate based on largest observed gap (not median adaptive step).
        native_fs=1/np.max(np.diff(d[:,0]))
        if native_fs < fs*(1-1e-6):
            raise ValueError(f"Requested {fs:g} Hz exceeds supported raw rate {native_fs:g} Hz")
        raw_count=int(np.floor((d[-1,0]-d[0,0])*native_fs+1e-9))+1
        # Uniform grid includes endpoints, ensuring interpolation never extrapolates.
        uniform=np.linspace(d[0,0],d[-1,0],raw_count)
        actual_fs=(raw_count-1)/(uniform[-1]-uniform[0])
        if actual_fs <= 2*cutoff or raw_count<16:
            raise ValueError("Insufficient native rate or record for filtering")
        signals=np.column_stack([np.interp(uniform,d[:,0],col) for col in d[:,1:].T])
        sos=butter(4,cutoff,fs=actual_fs,output="sos")
        filtered=sosfiltfilt(sos,signals,axis=0,padlen=min(15,len(signals)-1))
        values=np.column_stack([np.interp(target,uniform,col) for col in filtered.T])
        # Integrate unfiltered original signal over common window; retain physical static mean.
        mask=(d[:,0]>target[0])&(d[:,0]<target[-1])
        time=np.r_[target[0],d[mask,0],target[-1]]
        raw=np.column_stack([np.interp(time,d[:,0],col) for col in d[:,1:].T])
        mean=np.trapezoid(raw,time,axis=0)/(time[-1]-time[0]) if hasattr(np,"trapezoid") else np.trapz(raw,time,axis=0)/(time[-1]-time[0])
        fluct=values-values.mean(axis=0)
        result.append((mean,fluct,float(native_fs)))
    return target,result


def spectrum(fluct,fs):
    nperseg=min(1024,len(fluct))
    freq,psd=welch(fluct,fs=fs,window="hann",nperseg=nperseg,noverlap=nperseg//2,scaling="density")
    df=float(freq[1]-freq[0])
    rms=float(np.sqrt(np.mean(fluct**2)))
    peak=float(freq[1+int(np.argmax(psd[1:]))]) if rms>1e-14 else None
    return freq,psd,{"peak_freq_hz":peak,"resolution_hz":df,"rms":rms,"integrated_psd":float(psd.sum()*df)}


def native_window_rms(history, start, end, rotation=None):
    """Time-weighted native RMS, exact for piecewise-linear sample interpolation.

    Compare on the identical retained output time interval; no filtering or
    extrapolation. This is an observed bandwidth diagnostic, not convergence.
    """
    if not history[0,0] <= start < end <= history[-1,0] + 1e-10:
        raise ValueError("Native RMS window outside recorded history")
    end=min(end,history[-1,0])
    t=history[:,0]; mask=(t>start)&(t<end)
    time=np.r_[start,t[mask],end]
    values=np.column_stack([np.interp(time,t,col) for col in history[:,1:].T])
    # Remove a datum before rotation/integration to preserve small fluctuations.
    values=values-values[0]
    if rotation is not None:values=values@rotation.T
    dt=np.diff(time)[:,None]; duration=end-start
    mean=np.sum(dt*(values[1:]+values[:-1])/2,axis=0)/duration
    v=values-mean; a,b=v[:-1],v[1:]
    return np.sqrt(np.sum(dt*(a*a+a*b+b*b)/3,axis=0)/duration)
