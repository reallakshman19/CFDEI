"""Arbitrary multi-bend 3D piping STL inspector & OpenFOAM snappyHexMesh case builder."""
from __future__ import annotations

from app.services.stl_inspector import inspect_stl_bytes
from app.resource_security import contained
from pathlib import Path
from jinja2 import Environment, FileSystemLoader

from app.services.openfoam_builder import compute_turbulence_ic

SNAPPY_TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "snappy"
DES_TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "openfoam"


def build_stl_snappy_case(case_dir: Path, spec: dict, stl_bytes: bytes | None = None, mpi_procs: int = 4) -> dict:
    """Generate background blockMeshDict + snappyHexMeshDict + kOmegaSSTIDDES case for arbitrary STL spools."""
    for sub in ("0", "constant/triSurface", "system"):
        (case_dir / sub).mkdir(parents=True, exist_ok=True)

    stl_cfg = spec.get("stl_spool_spec") or {}
    # Uploaded file identifier never enters a dictionary or output pathname.
    stl_name = "spool_surface.stl"
    stl_path = contained(case_dir, "constant", "triSurface", stl_name)
    if stl_bytes is None:
        raise ValueError("Actual STL geometry required, including dry-run")
    stl_qa = inspect_stl_bytes(stl_bytes)
    stl_path.write_bytes(stl_bytes)

    pad = 0.25 * float(spec["pipe_id_m"])
    bmin = [v - pad for v in stl_qa["bbox_min"]]
    bmax = [v + pad for v in stl_qa["bbox_max"]]
    loc = stl_cfg.get("location_in_mesh") or stl_qa["centroid"]
    ic = compute_turbulence_ic(
        inlet_velocity_m_s=float(spec["inlet_velocity_m_s"]),
        pipe_id_m=float(spec["pipe_id_m"]),
        density_kg_m3=float(spec["density_kg_m3"]),
        viscosity_pa_s=float(spec["viscosity_pa_s"]),
    )

    env_s = Environment(loader=FileSystemLoader(str(SNAPPY_TEMPLATE_DIR)), trim_blocks=True, lstrip_blocks=True)
    ctx_s = {
        "stl_name": stl_name,
        "bmin": bmin,
        "bmax": bmax,
        "loc": loc,
        "n_layers": int(stl_cfg.get("n_prism_layers", 5)),
        "first_layer": float(stl_cfg.get("first_layer_thickness_m", 0.0005)),
        "expansion": float(stl_cfg.get("expansion_ratio", 1.2)),
    }
    (case_dir / "system" / "blockMeshDict").write_text(env_s.get_template("bg_blockMeshDict.j2").render(**ctx_s), encoding="utf-8")
    (case_dir / "system" / "snappyHexMeshDict").write_text(env_s.get_template("snappyHexMeshDict.j2").render(**ctx_s), encoding="utf-8")

    # Render standard DES dictionaries
    env_d = Environment(loader=FileSystemLoader(str(DES_TEMPLATE_DIR)), trim_blocks=True, lstrip_blocks=True)
    write_interval = max(1, int(round(1.0 / (float(spec["target_fs_hz"]) * 2.0 * ic["delta_t"]))))
    elbow_patch = spec["bends"][0]["patch_name"] if spec.get("bends") else "spool_wall"
    ctx_d = {"spec": spec, "ic": ic, "write_interval": write_interval, "mpi_procs": mpi_procs, "elbow_patch": elbow_patch}
    for tpl, dst in {
        "controlDict.j2": case_dir / "system" / "controlDict",
        "fvSchemes.j2": case_dir / "system" / "fvSchemes",
        "fvSolution.j2": case_dir / "system" / "fvSolution",
        "decomposeParDict.j2": case_dir / "system" / "decomposeParDict",
        "turbulenceProperties.j2": case_dir / "constant" / "turbulenceProperties",
        "transportProperties.j2": case_dir / "constant" / "transportProperties",
        "U.j2": case_dir / "0" / "U",
        "p.j2": case_dir / "0" / "p",
        "k.j2": case_dir / "0" / "k",
        "omega.j2": case_dir / "0" / "omega",
        "nut.j2": case_dir / "0" / "nut",
    }.items():
        dst.write_text(env_d.get_template(tpl).render(**ctx_d), encoding="utf-8")

    return {**ic, "stl_qa": stl_qa}
