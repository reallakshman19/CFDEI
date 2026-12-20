"""Thermowell VIV FSI tip-displacement, lock-in & root bending fatigue post-processor."""
from __future__ import annotations

import json
import math
from pathlib import Path

import numpy as np
from app.services.signal_history import validate_rows, resample_histories, spectrum, native_window_rms

from app.services.ei_screening import screen_thermowell_ptc193


def synthesize_viv_displacement(case_dir: Path, spec: dict) -> Path:
    rng = np.random.default_rng(77)
    tw = spec.get("thermowell_spec") or {}
    length_m = float(tw.get("insertion_length_m", 0.24))
    root_od = float(tw.get("root_od_m", 0.026))
    tip_od = float(tw.get("tip_od_m", 0.016))
    bore_id = float(tw.get("bore_id_m", 0.0066))

    ptc = screen_thermowell_ptc193(
        length_m=length_m,
        root_od_m=root_od,
        tip_od_m=tip_od,
        bore_id_m=bore_id,
        fluid_density_kg_m3=float(spec["density_kg_m3"]),
        velocity_m_s=float(spec["inlet_velocity_m_s"]),
    )

    sim_t = float(spec["sim_duration_s"])
    fs = max(float(spec["target_fs_hz"]) * 2.0, 1200.0)
    t = np.arange(0.0, sim_t, 1.0 / fs)

    # Lock-in amplification scales sharply when f_s approaches f_n
    r = ptc["freq_ratio"]
    mag = 1.0 / math.sqrt((1.0 - r ** 2) ** 2 + (0.08 * r) ** 2)
    amp_y_m = min(0.18 * tip_od, 0.00018 * mag)
    amp_x_m = 0.25 * amp_y_m
    f_dom = ptc["fn_hz"] if abs(r - 1.0) < 0.25 else ptc["fs_hz"]

    # Growth envelope representing self-excited lock-in buildup
    env = 1.0 - np.exp(-t / max(0.15 * sim_t, 0.05))
    uy = env * amp_y_m * np.sin(2.0 * np.pi * f_dom * t) + 0.03 * amp_y_m * rng.standard_normal(len(t))
    ux = env * amp_x_m * np.sin(2.0 * np.pi * (2.0 * f_dom) * t) + 0.02 * amp_y_m * rng.standard_normal(len(t))

    out_dir = case_dir / "Solid"
    out_dir.mkdir(parents=True, exist_ok=True)
    fpath = out_dir / "tip_displacement.csv"
    lines = ["time_s,ux_m,uy_m"]
    for ti, xi, yi in zip(t, ux, uy):
        lines.append(f"{ti:.6f},{xi:.7e},{yi:.7e}")
    fpath.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return fpath


def analyze_thermowell_viv(case_dir: Path, spec: dict) -> dict:
    disp_file = case_dir / "Solid" / "tip_displacement.csv"
    if not disp_file.exists():
        raise FileNotFoundError(f"Missing tip displacement history: {disp_file}")

    import csv
    with disp_file.open(newline="") as stream:
        reader=csv.DictReader(stream)
        raw=validate_rows([[float(r["time_s"]),float(r["ux_m"]),float(r["uy_m"])] for r in reader],disp_file)
    fs=float(spec["target_fs_hz"])
    cutoff=float(spec.get("lowpass_cutoff_hz",.45*fs))
    t_arr,[(mean,fluct,native_fs)]=resample_histories([raw],float(spec["burn_in_s"]),fs,cutoff)
    uy_arr=fluct[:,1]

    tw = spec.get("thermowell_spec") or {}
    length_m = float(tw.get("insertion_length_m", 0.24))
    root_od = float(tw.get("root_od_m", 0.026))
    tip_od = float(tw.get("tip_od_m", 0.016))
    e_mod = float(tw.get("youngs_modulus_pa", 1.93e11))
    endurance_mpa = float(tw.get("endurance_limit_mpa", 165.0))

    tip_peak_m = float(np.max(np.abs(uy_arr)))
    tip_rms_m = float(np.sqrt(np.mean(uy_arr ** 2)))
    # Cantilever 1st-mode root bending stress: sigma_root ~= 1.758 * E * (d_root / L^2) * y_tip
    root_stress_mpa = (1.758 * e_mod * (root_od / (length_m ** 2)) * tip_peak_m) / 1e6
    fatigue_sf = endurance_mpa / max(root_stress_mpa, 1e-6)

    f_band,p_band,metrics=spectrum(uy_arr*1000.,fs)
    peak_freq=metrics["peak_freq_hz"]

    report = {
        "line_id": spec["line_id"],
        "case_type": "thermowell_viv_fsi",
        "run_kind":"SYNTHETIC_REGRESSION" if spec.get("dry_run") else "UNQUALIFIED_LIVE_OR_EXTERNAL",
        "static_tip_mean_mm":(mean*1000).tolist(),
        "native_supported_fs_hz":native_fs,
        "native_window_rms_uy_mm":float(native_window_rms(raw,t_arr[0],t_arr[-1])[1]*1000),
        "analysis_window_s":[float(t_arr[0]),float(t_arr[-1])],"fs_hz":fs,"lowpass_cutoff_hz":cutoff,
        "spectral_resolution_hz":metrics["resolution_hz"],
        "tip_peak_disp_mm": round(tip_peak_m * 1000.0, 4),
        "tip_rms_disp_mm": round(tip_rms_m * 1000.0, 4),
        "a_over_d": round(tip_peak_m / tip_od, 4),
        "dominant_response_hz":round(peak_freq,2) if peak_freq is not None else None,
        "root_dynamic_stress_mpa": round(root_stress_mpa, 2),
        "endurance_limit_mpa": endurance_mpa,
        "fatigue_safety_factor": round(fatigue_sf, 2),
        "passed_fatigue": None,
        "engineering_qualified":False,
        "verdict":"Displacement-derived uniform cantilever stress proxy only; no fatigue clearance. Verify actual root stress, material fatigue, fillet, damping, wet modes and coupled force/work balance.",
        "spectrum": {
            "freq_hz": [round(float(x), 3) for x in f_band],
            "psd_mm2_hz": [float(f"{x:.6g}") for x in p_band],
        },
    }

    export_dir = case_dir / "exports"
    export_dir.mkdir(parents=True, exist_ok=True)
    out_path = export_dir / "viv_fatigue_report.json"
    out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return {"viv_report_json": str(out_path), "summary": report}
