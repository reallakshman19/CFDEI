#!/usr/bin/env python3
"""
Live OpenFOAM container V&V qualification script for the 90-degree elbow DES pipeline.
Run inside worker-cfd:
  docker compose exec worker-cfd bash -lc \
    "source /usr/lib/openfoam/openfoam2512/etc/bashrc && python3 /app/scripts/verify_openfoam_benchmark.py"
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from app.services.openfoam_builder import build_openfoam_case
from app.services.post_processor import export_fea_packages


def main() -> int:
    with tempfile.TemporaryDirectory(prefix="ei_vv_bench_") as tmp:
        case_dir = Path(tmp) / "elbow_90_vv"
        spec = {
            "line_id": "VV-90DEG-BENCH",
            "case_type": "elbow_fit_des",
            "pipe_id_m": 0.15,
            "bend_radius_d": 1.5,
            "upstream_len_d": 4.0,
            "downstream_len_d": 8.0,
            "density_kg_m3": 45.0,
            "viscosity_pa_s": 1.5e-5,
            "inlet_velocity_m_s": 18.0,
            "sim_duration_s": 0.25,
            "burn_in_s": 0.08,
            "target_fs_hz": 400.0,
            "lowpass_cutoff_hz": 180.0,
            "bends": [{"bend_id": "ELB_01", "patch_name": "elbow_01_wall", "node_id": 1001, "cof_r": [0.0, 0.0, 0.0]}],
        }
        ic = build_openfoam_case(case_dir, spec, mpi_procs=2)
        print(f"[1/5] Built OpenFOAM case: Re={ic['re']:.2e}, mesh_qa={ic['mesh_orientation_qa']}")

        subprocess.run(["blockMesh", "-case", str(case_dir)], check=True)
        print("[2/5] blockMesh succeeded.")

        chk = subprocess.run(["checkMesh", "-case", str(case_dir)], capture_output=True, text=True, check=False)
        if chk.returncode != 0 or "Failed" in chk.stdout:
            print(chk.stdout)
            raise RuntimeError("checkMesh failed V&V gate")
        print("[3/5] checkMesh QA gate PASSED.")

        subprocess.run(["decomposePar", "-force", "-case", str(case_dir)], check=True)
        subprocess.run(["mpirun", "-np", "2", "pimpleFoam", "-parallel", "-case", str(case_dir)], check=True)
        print("[4/5] Parallel pimpleFoam DES run completed.")

        arts = export_fea_packages(case_dir, spec)
        elb = arts["summary"]["bends"]["ELB_01"]
        report = {
            "status": "PASSED" if elb["momentum_check"]["sign_convention_ok"] else "CHECK_SIGN",
            "momentum_check": elb["momentum_check"],
            "fx_rms_n": elb["axes"]["fx"]["rms_n"],
            "fx_peak_hz": elb["axes"]["fx"]["peak_freq_hz"],
            "expected_st05_hz": round(0.5 * spec["inlet_velocity_m_s"] / spec["pipe_id_m"], 2),
        }
        out_path = Path("/data/cases/vv_qualification_report.json")
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        print(f"[5/5] V&V Report saved to {out_path}:")
        print(json.dumps(report, indent=2))
        return 0 if report["status"] == "PASSED" else 1


if __name__ == "__main__":
    raise SystemExit(main())
