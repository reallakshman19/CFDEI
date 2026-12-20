"""OpenFOAM force.dat parser, plant coordinate transform, momentum sign-check, Welch PSD & FEA exporters."""
from __future__ import annotations

import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.signal import butter, coherence, filtfilt, welch


def rotation_matrix_xyz(rx_deg: float = 0.0, ry_deg: float = 0.0, rz_deg: float = 0.0) -> np.ndarray:
    """Intrinsic Z-Y-X Euler rotation mapping local CFD force vectors to global plant (N/E/U) axes."""
    rx, ry, rz = math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    rot_x = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]], dtype=float)
    rot_y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], dtype=float)
    rot_z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], dtype=float)
    return rot_z @ rot_y @ rot_x


def parse_force_dat(force_file: Path) -> pd.DataFrame:
    rows: list[tuple[float, float, float, float]] = []
    for raw_line in force_file.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#"):
            continue
        cleaned = line.replace("(", " ").replace(")", " ")
        vals = [float(x) for x in cleaned.split()]
        if len(vals) >= 4:
            rows.append((vals[0], vals[1], vals[2], vals[3]))
    if not rows:
        raise ValueError(f"No numeric force records found in {force_file}")
    return pd.DataFrame(rows, columns=["time", "fx", "fy", "fz"])


def verify_elbow_momentum_sign(
    static_fx_n: float,
    static_fy_n: float,
    density_kg_m3: float,
    velocity_m_s: float,
    pipe_id_m: float,
    tolerance_ratio: float = 0.35,
) -> dict:
    area = 0.25 * math.pi * (pipe_id_m ** 2)
    f_mom = density_kg_m3 * area * (velocity_m_s ** 2)
    sign_ok = (static_fx_n > 0.0) and (static_fy_n < 0.0)
    rel_err_x = abs(static_fx_n - f_mom) / max(f_mom, 1e-6)
    rel_err_y = abs(static_fy_n - (-f_mom)) / max(f_mom, 1e-6)
    return {
        "expected_momentum_force_n": round(f_mom, 2),
        "measured_static_fx_n": round(static_fx_n, 2),
        "measured_static_fy_n": round(static_fy_n, 2),
        "sign_convention_ok": sign_ok,
        "within_momentum_band": sign_ok and max(rel_err_x, rel_err_y) <= tolerance_ratio,
    }


def _lowpass_filter(sig: np.ndarray, fs_hz: float, cutoff_hz: float) -> np.ndarray:
    nyq = 0.5 * fs_hz
    if cutoff_hz <= 0 or cutoff_hz >= 0.95 * nyq or len(sig) < 18:
        return sig
    b, a = butter(4, cutoff_hz / nyq, btype="low")
    return filtfilt(b, a, sig)


def synthesize_benchmark_force_dat(case_dir: Path, spec: dict) -> list[Path]:
    rng = np.random.default_rng(42)
    pipe_d = float(spec["pipe_id_m"])
    rho = float(spec["density_kg_m3"])
    u_in = float(spec["inlet_velocity_m_s"])
    area = 0.25 * math.pi * (pipe_d ** 2)
    f_mom = rho * area * (u_in ** 2)
    f_st = 0.5 * u_in / pipe_d

    sim_t = float(spec["sim_duration_s"])
    fs_raw = max(float(spec["target_fs_hz"]) * 2.0, 800.0)
    t = np.arange(0.0, sim_t, 1.0 / fs_raw)

    created: list[Path] = []
    for idx, bend in enumerate(spec["bends"]):
        bend_id = bend["bend_id"]
        phase = idx * 0.7
        amp = 0.08 * f_mom
        fx = f_mom + amp * np.sin(2.0 * np.pi * f_st * t + phase) + 0.025 * f_mom * rng.standard_normal(len(t))
        fy = -f_mom + amp * np.cos(2.0 * np.pi * f_st * t + phase) + 0.025 * f_mom * rng.standard_normal(len(t))
        fz = 0.65 * amp * np.sin(2.0 * np.pi * (0.45 * f_st) * t + phase) + 0.02 * f_mom * rng.standard_normal(len(t))

        out_dir = case_dir / "postProcessing" / f"forces_{bend_id}" / "0"
        out_dir.mkdir(parents=True, exist_ok=True)
        fpath = out_dir / "force.dat"
        lines = ["# Time total_x total_y total_z"]
        for ti, xi, yi, zi in zip(t, fx, fy, fz):
            lines.append(f"{ti:.6f}\t({xi:.5f} {yi:.5f} {zi:.5f})")
        fpath.write_text("\n".join(lines) + "\n", encoding="utf-8")
        created.append(fpath)
    return created


def export_fea_packages(case_dir: Path, spec: dict, export_dir: Path | None = None) -> dict:
    export_dir = export_dir or case_dir / "exports"
    export_dir.mkdir(parents=True, exist_ok=True)

    fs = float(spec["target_fs_hz"])
    burn_in = float(spec["burn_in_s"])
    cutoff = float(spec.get("lowpass_cutoff_hz", 180.0))
    rot_cfg = spec.get("plant_rotation_deg") or {"rx_deg": 0.0, "ry_deg": 0.0, "rz_deg": 0.0}
    rot_mat = rotation_matrix_xyz(
        rx_deg=float(rot_cfg.get("rx_deg", 0.0)),
        ry_deg=float(rot_cfg.get("ry_deg", 0.0)),
        rz_deg=float(rot_cfg.get("rz_deg", 0.0)),
    )

    run_kind = "SYNTHETIC_REGRESSION" if spec.get("dry_run") else "UNQUALIFIED_LIVE_OR_EXTERNAL"
    psd_summary: dict = {
        "run_kind": run_kind,
        "line_id": spec["line_id"],
        "fs_hz": fs,
        "burn_in_s": burn_in,
        "lowpass_cutoff_hz": cutoff,
        "plant_rotation_deg": rot_cfg,
        "bends": {},
        "coherence_alerts": [],
    }
    caesar_frames: list[pd.DataFrame] = []
    calculix_lines = [
        f"** {run_kind}; NOT ENGINEERING QUALIFIED",
        f"** Auto-generated EI DES Dynamic Pipe Forces (N) for {spec['line_id']}",
        f"** Burn-in trim={burn_in}s | Low-pass={cutoff}Hz | Plant rotation={rot_cfg}",
        "** Zero-mean fluctuating loads (apply static_mean_n in operating static load case)",
    ]
    xml_root = ET.Element(
        "DynamicPipeLoads",
        attrib={
            "line_id": spec["line_id"],
            "run_kind": run_kind,
            "fs_hz": str(fs),
            "burn_in_s": str(burn_in),
            "lowpass_cutoff_hz": str(cutoff),
        },
    )

    fluct_series_by_bend: dict[str, dict[str, np.ndarray]] = {}
    t_shared: np.ndarray | None = None

    for b in spec["bends"]:
        bend_id = b["bend_id"]
        node_id = int(b["node_id"])
        fpath = case_dir / "postProcessing" / f"forces_{bend_id}" / "0" / "force.dat"
        if not fpath.exists():
            raise FileNotFoundError(f"Missing force history for {bend_id}")

        df = parse_force_dat(fpath)
        df = df[df["time"] >= burn_in].copy()
        if len(df) < 16:
            raise ValueError(f"Insufficient samples after burn_in={burn_in}s for {bend_id}")

        t_orig = df["time"].to_numpy()
        if t_shared is None:
            t_shared = np.arange(t_orig[0], t_orig[-1], 1.0 / fs)
        t_zero = t_shared - t_shared[0]

        # Interpolate local CFD forces first so momentum check runs in local CFD elbow axes
        local_fx = np.interp(t_shared, t_orig, df["fx"].to_numpy())
        local_fy = np.interp(t_shared, t_orig, df["fy"].to_numpy())
        local_fz = np.interp(t_shared, t_orig, df["fz"].to_numpy())
        mom_check = verify_elbow_momentum_sign(
            static_fx_n=float(np.mean(local_fx)),
            static_fy_n=float(np.mean(local_fy)),
            density_kg_m3=float(spec["density_kg_m3"]),
            velocity_m_s=float(spec["inlet_velocity_m_s"]),
            pipe_id_m=float(spec["pipe_id_m"]),
        )

        # Rotate into global plant coordinates (N/E/U)
        local_mat = np.vstack([local_fx, local_fy, local_fz])  # shape (3, N)
        plant_mat = rot_mat @ local_mat
        plant_signals = {"fx": plant_mat[0], "fy": plant_mat[1], "fz": plant_mat[2]}

        bend_psd: dict = {"node_id": node_id, "axes": {}, "momentum_check": mom_check}
        bend_df = pd.DataFrame({"time_s": t_zero})
        bend_xml = ET.SubElement(xml_root, "Bend", attrib={"id": bend_id, "node_id": str(node_id)})
        fluct_series_by_bend[bend_id] = {}

        for dof_idx, axis in enumerate(("fx", "fy", "fz"), start=1):
            sig = plant_signals[axis]
            mean_val = float(np.mean(sig))
            fluct = _lowpass_filter(sig - mean_val, fs_hz=fs, cutoff_hz=cutoff)
            fluct_series_by_bend[bend_id][axis] = fluct
            bend_df[f"{bend_id}_{axis}_N"] = fluct

            nperseg = min(1024, len(fluct))
            freqs, pxx = welch(
                fluct,
                fs=fs,
                window="hann",
                nperseg=nperseg,
                noverlap=nperseg // 2,
                scaling="density",
            )
            mask = freqs <= min(200.0, cutoff * 1.1)
            f_band = freqs[mask]
            p_band = pxx[mask]
            peak_idx = int(np.argmax(p_band)) if len(p_band) else 0
            peak_freq = float(f_band[peak_idx]) if len(f_band) else 0.0

            bend_psd["axes"][axis] = {
                "static_mean_n": round(mean_val, 3),
                "rms_n": round(float(np.sqrt(np.mean(fluct ** 2))), 3),
                "peak_freq_hz": round(peak_freq, 3),
                "freq_hz": [round(float(x), 4) for x in f_band],
                "psd_n2_hz": [float(f"{x:.6g}") for x in p_band],
            }

            amp_name = f"{bend_id}_{axis.upper()}"
            calculix_lines.append(f"*AMPLITUDE, NAME={amp_name}")
            pairs = [f"{ti:.5f}, {fi:.4f}" for ti, fi in zip(t_zero, fluct)]
            for i in range(0, len(pairs), 4):
                calculix_lines.append(", ".join(pairs[i : i + 4]))
            calculix_lines.append(f"*CLOAD, AMPLITUDE={amp_name}")
            calculix_lines.append(f"{node_id}, {dof_idx}, 1.0")

            axis_el = ET.SubElement(
                bend_xml,
                "Axis",
                attrib={
                    "name": axis,
                    "static_mean_n": str(round(mean_val, 3)),
                    "rms_n": str(bend_psd["axes"][axis]["rms_n"]),
                    "peak_freq_hz": str(round(peak_freq, 3)),
                },
            )
            ET.SubElement(axis_el, "TimeHistory").text = ",".join(f"{v:.4f}" for v in fluct)

        psd_summary["bends"][bend_id] = bend_psd
        caesar_frames.append(bend_df.set_index("time_s"))

    bend_ids = list(fluct_series_by_bend.keys())
    for i in range(len(bend_ids) - 1):
        b1, b2 = bend_ids[i], bend_ids[i + 1]
        _, cxy = coherence(fluct_series_by_bend[b1]["fx"], fluct_series_by_bend[b2]["fx"], fs=fs)
        max_coh = float(np.max(cxy)) if len(cxy) else 0.0
        if max_coh > 0.30:
            psd_summary["coherence_alerts"].append(
                {
                    "pair": f"{b1}-{b2}",
                    "max_coherence": round(max_coh, 3),
                    "note": "Coherence > 0.30: prefer phase-preserved time-history over uncorrelated PSD.",
                }
            )

    psd_path = export_dir / "psd_spectra.json"
    psd_path.write_text(json.dumps(psd_summary, indent=2), encoding="utf-8")

    ccx_path = export_dir / "calculix_loads.inp"
    ccx_path.write_text("\n".join(calculix_lines) + "\n", encoding="utf-8")

    csv_path = export_dir / "caesar_time_history.csv"
    if caesar_frames:
        pd.concat(caesar_frames, axis=1).reset_index().to_csv(csv_path, index=False)

    xml_path = export_dir / "neutral_loads.xml"
    ET.ElementTree(xml_root).write(xml_path, encoding="utf-8", xml_declaration=True)

    return {
        "psd_json": str(psd_path),
        "calculix_inp": str(ccx_path),
        "caesar_csv": str(csv_path),
        "neutral_xml": str(xml_path),
        "summary": psd_summary,
    }
