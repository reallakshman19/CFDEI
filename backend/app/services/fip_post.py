"""Dead-Leg FIP acoustic probe parser, quarter-wave SPL/FFT analysis & dry-run synthesizer."""
from __future__ import annotations

import json
import math
from functools import partial
from pathlib import Path

import numpy as np
from app.services.signal_history import read_probe, read_restarts, resample_histories, spectrum, native_window_rms

from app.services.acoustic_diagnostics import pressure_window_diagnostics, pressure_probe_coherence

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


def read_deadleg_probes(case_dir: Path, spec: dict):
    """Use the configured native layout, with the cap probe in the first column."""
    fractions = (spec.get("dead_leg_spec") or {}).get("pressure_probe_fractions") or []
    probe_count = 1 if spec.get("dry_run") else 1 + len(fractions)
    parser = partial(read_probe, probe_count=probe_count)
    return read_restarts(case_dir / "postProcessing" / "deadlegProbes", "p", parser)


def analyze_deadleg_fip(case_dir: Path, spec: dict) -> dict:
    raw = read_deadleg_probes(case_dir, spec)
    fs=float(spec["target_fs_hz"])
    cutoff=float(spec.get("lowpass_cutoff_hz",.45*fs))
    t, [(mean, fluct, native_fs)] = resample_histories([raw],float(spec["burn_in_s"]),fs,cutoff)
    f_band,p_band,metrics = spectrum(fluct[:,0],fs)
    p_rms=metrics["rms"]
    spl_db=20*math.log10(p_rms/P_REF_PA) if p_rms>0 else None
    peak_freq=metrics["peak_freq_hz"]

    dl = spec.get("dead_leg_spec") or {}
    branch_l = float(dl.get("branch_length_m", 1.40))
    c_sound = float(dl.get("sound_speed_m_s", 415.0))
    f1_theory = c_sound / (4.0 * branch_l)
    resolved = metrics["resolution_hz"] <= .12*f1_theory and cutoff > f1_theory and (t[-1]-t[0])*f1_theory >= 10
    near_quarter = bool(resolved and peak_freq is not None and abs(peak_freq-f1_theory)<=.12*f1_theory)

    report = {
        "line_id": spec["line_id"],
        "run_kind":"SYNTHETIC_REGRESSION" if spec.get("dry_run") else "UNQUALIFIED_LIVE_OR_EXTERNAL",
        "case_type": "deadleg_fip_les",
        "junction_edge": dl.get("junction_edge", "sharp"),
        "expected_quarter_wave_hz": round(f1_theory, 2),
        "measured_peak_freq_hz": peak_freq,
        "spectral_resolution_hz":metrics["resolution_hz"],
        "native_supported_fs_hz":native_fs,"mean_pressure_pa":float(mean[0]),
        "native_window_rms_pa":float(native_window_rms(raw,t[0],t[-1])[0]),
        "analysis_window_s":[float(t[0]),float(t[-1])],"fs_hz":fs,"lowpass_cutoff_hz":cutoff,
        "window_diagnostics":pressure_window_diagnostics(fluct[:,0],fs,f1_theory,cutoff),
        "probe_coherence":pressure_probe_coherence(fluct,fs,f1_theory,cutoff),
        "quarter_wave_resolved":bool(resolved),"quarter_wave_candidate":near_quarter,
        "geometry":"circular_intersecting_cylinders" if dl.get("geometry")=="circular_saddle" else "area_equivalent_square_surrogate",
        "p_rms_pa": round(p_rms, 2),
        "spl_db": round(spl_db, 2) if spl_db is not None else None,
        "lockin_confirmed": False,
        "mitigation_guidance": "Quarter-wave candidate; confirm coherence and geometry independently." if near_quarter else
            "No resolved quarter-wave candidate; this is not evidence of safe acoustic pulsation.",
        "spectrum": {
            "freq_hz": [round(float(x), 3) for x in f_band],
            "psd_pa2_hz": [float(f"{x:.6g}") for x in p_band],
        },
    }

    model_file=case_dir/"CASE_MODEL.json"
    if model_file.exists():
        report["case_model"] = json.loads(model_file.read_text())
    export_dir = case_dir / "exports"
    export_dir.mkdir(parents=True, exist_ok=True)
    out_path = export_dir / "fip_spl_report.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return {"fip_spl_json": str(out_path), "summary": report}
