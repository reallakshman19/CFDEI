"""Accepted native tip response; never identify a forced spectral peak as a wet mode."""
from pathlib import Path
import numpy as np


def accepted_tip_response(path: Path, accepted_load: np.ndarray):
    with path.open() as stream:
        if stream.readline().strip() != "time_s,ux_m,uy_m,uz_m":
            raise ValueError("Unexpected native tip displacement header")
        tip = np.loadtxt(stream, delimiter=",", ndmin=2)
    times = accepted_load[1:, 0]
    if (tip.shape != (len(times), 4) or len(times) < 5
        or not np.isfinite(tip).all() or not np.isfinite(accepted_load).all()
        or np.any(np.diff(times) <= 0)):
        raise ValueError("Missing or nonphysical accepted tip response")
    dt = float(np.median(np.diff(accepted_load[:, 0])))
    # Native tip CSV prints ~7 significant digits, match its clock, not row count alone.
    if np.max(np.abs(tip[:, 0] - times)) > dt * 1e-3:
        raise ValueError("Tip displacement clock does not match accepted force windows")
    if np.max(np.abs(np.diff(times) - dt)) > dt * 1e-3:
        raise ValueError("Nonuniform accepted time grid; uniform FFT not applicable")
    n = len(times)
    frequencies = np.fft.rfftfreq(n, dt)
    taper = np.hanning(n)
    # Remove linear trend to avoid calling startup ramp a modal frequency.
    x = (times - times[0]) / (times[-1] - times[0])
    modes = []
    for axis, u, force in zip("xyz", tip[:, 1:].T, accepted_load[1:, 1:].T):
        def amplitude(v):
            detrended = v - np.polyval(np.polyfit(x, v, 1), x)
            return np.abs(np.fft.rfft(detrended * taper))
        spectrum = amplitude(u)
        power = amplitude(force)
        i = int(np.argmax(spectrum[1:]) + 1)
        j = int(np.argmax(power[1:]) + 1)
        modes.append(dict(axis=axis, peak_displacement_m=float(np.max(np.abs(u))),
                          rms_displacement_m=float(np.sqrt(np.mean(u*u))),
                          dominant_response_hz=float(frequencies[i]) if spectrum[i] > 0 else None,
                          dominant_force_hz=float(frequencies[j]) if power[j] > 0 else None,
                          cycles_at_response_peak=float(i),
                          spectral_amplitude_m=float(2*spectrum[i]/taper.sum())))
    return dict(status="FORCED_RESPONSE_OBSERVED", samples=n,
                duration_s=float(accepted_load[-1, 0]), dt_s=dt,
                frequency_bin_hz=float(frequencies[1]), axes=modes,
                wet_modal_frequency_hz=None,
                basis="Native accepted-window force and CCX tip response; detrended Hann FFT. Forced/startup peaks are not eigenfrequencies; wet modal identification needs free-decay or coupled eigenanalysis.")
