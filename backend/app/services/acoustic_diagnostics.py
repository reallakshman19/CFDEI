"""Window stability and nominal acoustic-band diagnostics, not lock-in proof."""
import numpy as np
from scipy.signal import detrend
from app.services.signal_history import spectrum

def pressure_window_diagnostics(fluct,fs,nominal_hz,cutoff):
    # Reuse the existing ±12% nominal quarter-wave and ten-cycle criteria.
    # Primary undetrended/mean-removed report is unchanged.
    band_lo,band_hi=nominal_hz*.88,nominal_hz*1.12
    def window(y):
        f,p,m=spectrum(y-y.mean(),fs)
        total=float(p.sum())
        band=(f>=band_lo)&(f<=band_hi)&(f>0)
        supported=bool(cutoff>band_hi and m["resolution_hz"]<=.12*nominal_hz
                       and (len(y)-1)/fs*nominal_hz>=10 and band.any())
        peak=float(f[band][np.argmax(p[band])]) if supported and total>0 else None
        return dict(samples=len(y),duration_s=(len(y)-1)/fs,rms_pa=m["rms"],
            global_peak_hz=m["peak_freq_hz"],resolution_hz=m["resolution_hz"],
            linear_detrended_rms_pa=float(np.std(detrend(y,type="linear"))),
            low_frequency_energy_fraction=float(p[f<.5*nominal_hz].sum()/total) if total>0 else None,
            nominal_band_peak_hz=peak,
            nominal_band_energy_fraction=float(p[band].sum()/total) if supported and total>0 else None,
            nominal_band_resolved=supported)
    y=np.asarray(fluct,dtype=float)
    if y.ndim!=1 or len(y)<16 or not np.isfinite(y).all() or fs<=0 or nominal_hz<=0:
        raise ValueError("Invalid acoustic history")
    first,second=np.array_split(y,2)
    a,b=window(first),window(second)
    return dict(full=window(y),first_half=a,second_half=b,
        mean_shift_pa=float(second.mean()-first.mean()),
        half_rms_change_pct=100*(b["rms_pa"]/a["rms_pa"]-1) if a["rms_pa"]>0 else None,
        nominal_band_hz=[band_lo,band_hi],
        interpretation="Window and nominal-band diagnostics only; coherent physical lock-in remains unverified.")
