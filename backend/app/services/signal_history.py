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
        if not vectors:
            raise ValueError(f"No force vector at {path}: {line[:80]}")
        time = float(line.split()[0])
        data = np.array([[float(v) for v in vector.split()] for vector in vectors])
        if data.ndim != 2 or data.shape[1] != 3:
            raise ValueError(f"Invalid force vectors in {path}")
        if "total_x" in header and len(data)==1:
            total = data[0]
        elif all(label in header for label in ("total","pressure","viscous")) and len(data) in (3,4):
            total = data[0]
            if not np.all(np.abs(total-data[1:].sum(axis=0)) <= 2e-5*np.abs(data[1:]).sum(axis=0)+1e-10):
                raise ValueError(f"Total force does not equal components: {path}")
        else:
            raise ValueError(f"Unsupported force header/vector layout: {header}")
        rows.append([time,*total])
    return validate_rows(rows,path)


def read_probe(path: Path):
    rows = []
    for line in path.read_text().splitlines():
        if line.strip() and not line.lstrip().startswith("#"):
            parts = line.split()
            if len(parts) != 2:
                raise ValueError(f"Expected one scalar pressure probe in {path}")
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
