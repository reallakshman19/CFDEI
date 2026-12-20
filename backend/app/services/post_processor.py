"""OpenFOAM force.dat parser, plant coordinate transform, momentum sign-check, Welch PSD & FEA exporters."""
from __future__ import annotations

import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.signal import coherence
from app.services.signal_history import read_force, read_legacy_force_moment, read_restarts, resample_histories, spectrum, native_window_rms


def rotation_matrix_xyz(rx_deg: float = 0.0, ry_deg: float = 0.0, rz_deg: float = 0.0) -> np.ndarray:
    """Active right-handed local-to-plant rotation Rz @ Ry @ Rx (column vector)."""
    rx, ry, rz = math.radians(rx_deg), math.radians(ry_deg), math.radians(rz_deg)
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)
    rot_x = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]], dtype=float)
    rot_y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], dtype=float)
    rot_z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], dtype=float)
    return rot_z @ rot_y @ rot_x


def parse_force_dat(force_file: Path) -> pd.DataFrame:
    return pd.DataFrame(read_force(force_file), columns=["time", "fx", "fy", "fz"])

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
        "diagnostic_only": True,
        "note": "Bend-wall integral includes pressure; inertial scale is not a control-volume balance",
        "expected_momentum_force_n": round(f_mom, 2),
        "measured_static_fx_n": round(static_fx_n, 2),
        "measured_static_fy_n": round(static_fy_n, 2),
        "sign_convention_ok": sign_ok,
        "within_momentum_band": sign_ok and max(rel_err_x, rel_err_y) <= tolerance_ratio,
    }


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
        "case_type":spec.get("case_type","elbow_fit_des"),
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
    histories = [read_restarts(case_dir/"postProcessing"/f"forces_{b['bend_id']}", "force.dat", read_force)
                 for b in spec["bends"]]
    t_shared, processed = resample_histories(histories, burn_in, fs, cutoff)
    psd_summary["analysis_window_s"] = [float(t_shared[0]),float(t_shared[-1])]
    psd_summary["bandwidth_note"] = "Native RMS is time-weighted, piecewise-linear, unfiltered on the same time window. Filtered/native RMS ratio is diagnostic only; native rate and mesh/time sensitivity still limit interpretation."
    t_zero = t_shared-t_shared[0]
    amplitude_lines, cload_lines = [], []
    for b, raw_history, (local_mean, local_fluct, native_fs) in zip(spec["bends"], histories, processed):
        bend_id = b["bend_id"]
        node_id = int(b["node_id"])
        mom_check = verify_elbow_momentum_sign(
            float(local_mean[0]),float(local_mean[1]),float(spec["density_kg_m3"]),
            float(spec["inlet_velocity_m_s"]),float(spec["pipe_id_m"])) if spec.get("case_type","elbow_fit_des")=="elbow_fit_des" else {
            "diagnostic_only":True,"sign_convention_ok":None,"within_momentum_band":None,
            "note":"Single-elbow momentum sign diagnostic does not apply to arbitrary STL wall regions."}
        plant_mean = rot_mat @ local_mean
        plant_fluct = local_fluct @ rot_mat.T
        raw_rms=native_window_rms(raw_history,t_shared[0],t_shared[-1],rot_mat)
        bend_psd: dict = {"node_id": node_id, "axes": {}, "momentum_check": mom_check, "native_supported_fs_hz":native_fs}
        bend_df = pd.DataFrame({"time_s": t_zero})
        bend_xml = ET.SubElement(xml_root, "Bend", attrib={"id": bend_id, "node_id": str(node_id)})
        fluct_series_by_bend[bend_id] = {}

        for dof_idx, axis in enumerate(("fx", "fy", "fz"), start=1):
            mean_val = float(plant_mean[dof_idx-1])
            fluct = plant_fluct[:,dof_idx-1]
            fluct_series_by_bend[bend_id][axis] = fluct
            bend_df[f"{bend_id}_{axis}_N"] = fluct
            freq, pxx, metrics = spectrum(fluct,fs)
            peak_freq = metrics["peak_freq_hz"]
            bend_psd["axes"][axis] = {
                "static_mean_n": mean_val, "rms_n": metrics["rms"],
                "native_window_rms_n":float(raw_rms[dof_idx-1]),
                "filtered_to_native_rms_ratio":float(metrics["rms"]/raw_rms[dof_idx-1]) if raw_rms[dof_idx-1]>0 else None,
                "peak_freq_hz": peak_freq, "resolution_hz":metrics["resolution_hz"],
                "integrated_psd_n2":metrics["integrated_psd"],
                "freq_hz":freq.tolist(), "psd_n2_hz":pxx.tolist(),
            }

            amp_name = f"{bend_id}_{axis.upper()}"
            amplitude_lines.append(f"*AMPLITUDE, NAME={amp_name}")
            pairs = [f"{ti:.12g}, {fi:.12g}" for ti, fi in zip(t_zero, fluct)]
            for i in range(0, len(pairs), 4):
                amplitude_lines.append(", ".join(pairs[i : i + 4]))
            cload_lines.append(f"*CLOAD, AMPLITUDE={amp_name}")
            cload_lines.append(f"{node_id}, {dof_idx}, 1.0")

            axis_el = ET.SubElement(
                bend_xml,
                "Axis",
                attrib={
                    "name": axis,
                    "static_mean_n": str(round(mean_val, 3)),
                    "rms_n": str(bend_psd["axes"][axis]["rms_n"]),
                    "peak_freq_hz": str(peak_freq) if peak_freq is not None else "",
                },
            )
            ET.SubElement(axis_el, "TimeHistory").text = ",".join(f"{v:.12g}" for v in fluct)

        # Moment data is optional, not fabricated. No rotational CLOAD assumed.
        force_dir=case_dir/"postProcessing"/f"forces_{bend_id}"
        try:
            if list(force_dir.glob("*/moment.dat")):
                raw_moment=read_restarts(force_dir,"moment.dat",read_force)
            else:
                raw_moment=read_restarts(force_dir,"force.dat",lambda p:read_legacy_force_moment(p)[:,[0,4,5,6]])
            moment_time,moment_processed=resample_histories([raw_history,raw_moment],burn_in,fs,cutoff)
            if len(moment_time)!=len(t_shared) or not np.allclose(moment_time,t_shared,rtol=0,atol=1e-10):
                raise ValueError("Moment history does not cover the common force window")
            moment_mean,moment_fluct,_=moment_processed[1]
            moment_mean=rot_mat@moment_mean
            moment_fluct=moment_fluct@rot_mat.T
            bend_psd["moments_at_recorded_origin"]={
                "reference_local_m":b.get("cof_r"),"units":"N m",
                "static_mean_nm":moment_mean.tolist(),
                "rms_nm":np.sqrt(np.mean(moment_fluct**2,axis=0)).tolist(),
                "basis":"Recorded origin; rotated only, no automatic translation to structural node."}
            moments=ET.SubElement(bend_xml,"MomentHistory",attrib={"units":"N m","reference":"recorded CFD origin"})
            for i,axis in enumerate(("mx","my","mz")):
                bend_df[f"{bend_id}_{axis}_Nm"]=moment_fluct[:,i]
                axis_el=ET.SubElement(moments,"Axis",attrib={"name":axis,"static_mean_nm":str(moment_mean[i])})
                axis_el.text=",".join(f"{v:.12g}" for v in moment_fluct[:,i])
        except (ValueError,FileNotFoundError,OSError) as exc:
            bend_psd["moment_note"]="Moment unavailable or incompatible; force export retained: "+str(exc)

        psd_summary["bends"][bend_id] = bend_psd
        caesar_frames.append(bend_df.set_index("time_s"))

    bend_ids = list(fluct_series_by_bend.keys())
    if len(bend_ids)>1:
        # Do not add RMS values or imply total spool/pipe load for unselected walls.
        # Time-aligned regional histories preserve their actual phase/covariance.
        distinct_patches=len({b["patch_name"] for b in spec["bends"]})==len(bend_ids)
        if distinct_patches:
            axes={}
            for axis in ("fx","fy","fz"):
                v=np.stack([fluct_series_by_bend[b][axis] for b in bend_ids])
                resultant=v.sum(axis=0)
                _,_,m=spectrum(resultant,fs)
                axes[axis]={"rms_n":m["rms"],"peak_freq_hz":m["peak_freq_hz"],
                    "rss_uncorrelated_rms_n":float(np.sqrt(np.mean(v*v,axis=1).sum())),
                    "static_mean_n":sum(psd_summary["bends"][b]["axes"][axis]["static_mean_n"] for b in bend_ids)}
            psd_summary["selected_region_resultant"]={"regions":bend_ids,"axes":axes,
                "basis":"Vector sum of distinct selected wall regions on common time grid; diagnostic only, not additional FEA load."}
        # A single Welch segment produces identically unit coherence at nonzero
        # power, regardless of dependence. Use >=4 overlapping segments with an
        # explicit frequency resolution or label the evidence insufficient.
        nperseg=min(256,2*len(t_shared)//5)
        if nperseg<16:
            psd_summary["coherence_observation"]="Unresolved: fewer than four usable Welch segments"
        else:
            overlap=nperseg//2
            segments=1+(len(t_shared)-nperseg)//(nperseg-overlap)
            psd_summary["coherence_observation"]={"segments":segments,"resolution_hz":fs/nperseg,
                "note":"Estimated magnitude-squared coherence; not statistical proof of coupling."}
            if segments>=4:
                for i,b1 in enumerate(bend_ids):
                    for b2 in bend_ids[i+1:]:
                        for axis in ("fx","fy","fz"):
                            with np.errstate(divide="ignore",invalid="ignore"):
                                freq,cxy=coherence(fluct_series_by_bend[b1][axis],fluct_series_by_bend[b2][axis],
                                    fs=fs,nperseg=nperseg,noverlap=overlap)
                            valid=(freq>0)&(freq<=cutoff)&np.isfinite(cxy)
                            if not valid.any():continue
                            max_coh=float(np.max(cxy[valid]))
                            if max_coh>0.30:
                                psd_summary["coherence_alerts"].append({"pair":f"{b1}-{b2}","axis":axis,
                                    "max_coherence":round(max_coh,3),"segments":segments,
                                    "note":"Estimated coherence > 0.30: retain phase-preserved time history."})

    psd_path = export_dir / "psd_spectra.json"
    psd_path.write_text(json.dumps(psd_summary, indent=2), encoding="utf-8")

    ccx_path = export_dir / "calculix_loads.inp"
    ccx_path.write_text("\n".join(calculix_lines + amplitude_lines + ["** Place CLOAD cards in the intended dynamic STEP; CSV is neutral, not a native CAESAR import"] + cload_lines) + "\n", encoding="utf-8")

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
