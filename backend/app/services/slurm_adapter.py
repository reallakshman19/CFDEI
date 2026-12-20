"""SLURM HPC job submission & status polling adapter (COMPUTE_BACKEND=slurm)."""
from __future__ import annotations

import subprocess
from pathlib import Path
from app.config import settings


def render_slurm_script(job_id: str, case_dir: Path, solver: str, mpi_procs: int) -> Path:
    script = f"""#!/bin/bash
#SBATCH --job-name=ei_{job_id[:20]}
#SBATCH --partition={settings.slurm_partition}
#SBATCH --ntasks={mpi_procs}
#SBATCH --time={settings.slurm_walltime}
#SBATCH --output={case_dir}/slurm_%j.out

set -euo pipefail
source /usr/lib/openfoam/openfoam2512/etc/bashrc || true
cd "{case_dir}"
blockMesh
checkMesh
decomposePar -force
mpirun -np {mpi_procs} {solver} -parallel
"""
    out_path = case_dir / "submit_slurm.sh"
    out_path.write_text(script, encoding="utf-8")
    return out_path


def submit_slurm_job(script_path: Path) -> str:
    proc = subprocess.run(["sbatch", "--parsable", str(script_path)], check=True, capture_output=True, text=True)
    return proc.stdout.strip().split(";")[0]


def poll_slurm_state(slurm_job_id: str) -> str:
    proc = subprocess.run(
        ["squeue", "-h", "-j", slurm_job_id, "-o", "%T"],
        capture_output=True,
        text=True,
        check=False,
    )
    state = proc.stdout.strip()
    return state or "COMPLETED"
