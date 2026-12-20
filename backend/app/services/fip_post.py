"""Dead-Leg FIP acoustic probe parser, quarter-wave SPL/FFT analysis & dry-run synthesizer."""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from scipy.signal import welch

P_REF_PA = 20e-6  # Standard acoustic reference pressure (20 uPa)


def synthesize_deadleg_probe_p(case_dir: Path, spec: dict) -> Path:
    rng = np.random.default_rng(108)
    dl = spec.get("dead_leg_spec") or {}
    branch_l = float(dl.get("branch_length_m", 1.40))
    c_sound = float(dl.get("sound_speed_m_s", 415.0))
    p_op = float(dl.get("operating_pressure_pa", 6.5e6))
    edge_style = str(dl.get("junction_edge", "sharp"))

    f1 = c_sound / (4.0 * branch_l)
    f3 = 3.0 * f1
    rho = float(spec["density_kg_m3"])
    u_in = float(spec["inlet_velocity_m_s"])
    q_dyn = 0.5 * rho * (u_in ** 2)

    # Sharp tee locks in strongly (~1.2 * q_dyn); chamfered edge reduces tonal amplitude ~65%
    amp_scale = 0.40 if edge_style == "chamfered" else 1.25
    amp1 = amp_scale * q_dyn
    amp3 = 0.22 * amp1

    sim_t = float(spec["sim_duration_s"])
    fs = max(float(spec["target_fs_hz"]) * 2.0, 2000.0)
    t = np.arange(0.0, sim_t, 1.0 / fs)
    p_sig = (
        p_op
        + amp1 * np.sin(2.0 * np.pi * f1 * t)
        + amp3 * np.sin(2.0 * np.pi * f3 * t + 0.5)
        + 0.08 * q_dyn * rng.standard_normal(len(t))
    )

    out_dir = case_dir / "postProcessing" / "deadlegProbes" / "0"
    out_dir.mkdir(parents=True, exist_ok=True)
    fpath = out_dir / "p"
    lines = ["# Probe 0 (deadleg_cap)", "# Time  0"]
    for ti, pi in zip(t, p_sig):
        lines.append(f"{ti:.6f}\t{pi:.4f}")
    fpath.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return fpath


def analyze_deadleg_fip(case_dir: Path, spec: dict) -> dict:
    probe_file = case_dir / "postProcessing" / "deadlegProbes" / "0" / "p"
    if not probe_file.exists():
        raise FileNotFoundError(f"Missing OpenFOAM probe file: {probe_file}")

    times, vals = [], []
    for line in probe_file.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) >= 2:
            times.append(float(parts[0]))
            vals.append(float(parts[1]))

    t_arr = np.asarray(times)
    p_arr = np.asarray(vals)
    burn_in = float(spec.get("burn_in_s", 0.2))
    mask = t_arr >= burn_in
    t_arr, p_arr = t_arr[mask], p_arr[mask]

    fs = 1.0 / float(np.median(np.diff(t_arr)))
    p_fluct = p_arr - float(np.mean(p_arr))
    p_rms = float(np.sqrt(np.mean(p_fluct ** 2)))
    spl_db = 20.0 * math.log10(max(p_rms, 1e-9) / P_REF_PA)

    nperseg = min(2048, len(p_fluct))
    freqs, pxx = welch(p_fluct, fs=fs, window="hann", nperseg=nperseg, scaling="density")
    f_lim = freqs <= 600.0
    f_band, p_band = freqs[f_lim], pxx[f_lim]
    peak_idx = int(np.argmax(p_band)) if len(p_band) else 0
    peak_freq = float(f_band[peak_idx]) if len(f_band) else 0.0

    dl = spec.get("dead_leg_spec") or {}
    branch_l = float(dl.get("branch_length_m", 1.40))
    c_sound = float(dl.get("sound_speed_m_s", 415.0))
    f1_theory = c_sound / (4.0 * branch_l)
    lockin_confirmed = abs(peak_freq - f1_theory) / max(f1_theory, 1.0) <= 0.12 and spl_db >= 155.0

    report = {
        "line_id": spec["line_id"],
        "case_type": "deadleg_fip_les",
        "junction_edge": dl.get("junction_edge", "sharp"),
        "expected_quarter_wave_hz": round(f1_theory, 2),
        "measured_peak_freq_hz": round(peak_freq, 2),
        "p_rms_pa": round(p_rms, 2),
        "spl_db": round(spl_db, 2),
        "lockin_confirmed": lockin_confirmed,
        "mitigation_guidance": (
            "Severe tonal quarter-wave lock-in detected: test chamfered tee edge, shorten dead-leg stub, or relocate isolation valve."
            if lockin_confirmed
            else "Tonal acoustic pulsation within acceptable threshold."
        ),
        "spectrum": {
            "freq_hz": [round(float(x), 3) for x in f_band],
            "psd_pa2_hz": [float(f"{x:.6g}") for x in p_band],
        },
    }

    export_dir = case_dir / "exports"
    export_dir.mkdir(parents=True, exist_ok=True)
    out_path = export_dir / "fip_spl_report.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return {"fip_spl_json": str(out_path), "summary": report}
