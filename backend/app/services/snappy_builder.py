"""Arbitrary multi-bend 3D piping STL inspector & OpenFOAM snappyHexMesh case builder."""
from __future__ import annotations

import struct
from pathlib import Path
from jinja2 import Environment, FileSystemLoader

from app.services.openfoam_builder import compute_turbulence_ic

SNAPPY_TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "snappy"
DES_TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "openfoam"


def inspect_stl_bytes(raw: bytes) -> dict:
    """
    Parse ASCII or Binary STL geometry without external CAD dependencies:
      - Returns triangle count, bounding box (min/max XYZ), geometric centroid, and named solids/patches.
    """
    if len(raw) >= 84:
        tri_count = struct.unpack("<I", raw[80:84])[0]
        if 84 + tri_count * 50 == len(raw) and tri_count > 0:
            xs, ys, zs = [], [], []
            offset = 84
            for _ in range(tri_count):
                # 12 bytes normal + 3 vertices (9 floats) + 2 bytes attr
                floats = struct.unpack("<12f", raw[offset : offset + 48])
                for i in (3, 6, 9):
                    xs.append(floats[i])
                    ys.append(floats[i + 1])
                    zs.append(floats[i + 2])
                offset += 50
            bmin = [round(min(xs), 5), round(min(ys), 5), round(min(zs), 5)]
            bmax = [round(max(xs), 5), round(max(ys), 5), round(max(zs), 5)]
            ctr = [round(0.5 * (a + b), 5) for a, b in zip(bmin, bmax)]
            return {"format": "binary", "triangles": tri_count, "bbox_min": bmin, "bbox_max": bmax, "centroid": ctr, "solids": ["spool_wall"]}

    # ASCII STL parser
    text = raw.decode("utf-8", errors="ignore")
    xs, ys, zs = [], [], []
    solids: list[str] = []
    for line in text.splitlines():
        s = line.strip()
        if s.startswith("solid "):
            solids.append(s.split(None, 1)[1].strip() or "spool_wall")
        elif s.startswith("vertex "):
            parts = s.split()
            if len(parts) >= 4:
                xs.append(float(parts[1]))
                ys.append(float(parts[2]))
                zs.append(float(parts[3]))
    if not xs:
        raise ValueError("Invalid STL file: zero triangles/vertices found")
    bmin = [round(min(xs), 5), round(min(ys), 5), round(min(zs), 5)]
    bmax = [round(max(xs), 5), round(max(ys), 5), round(max(zs), 5)]
    ctr = [round(0.5 * (a + b), 5) for a, b in zip(bmin, bmax)]
    return {
        "format": "ascii",
        "triangles": len(xs) // 3,
        "bbox_min": bmin,
        "bbox_max": bmax,
        "centroid": ctr,
        "solids": solids or ["spool_wall"],
    }


def build_stl_snappy_case(case_dir: Path, spec: dict, stl_bytes: bytes | None = None, mpi_procs: int = 4) -> dict:
    """Generate background blockMeshDict + snappyHexMeshDict + kOmegaSSTIDDES case for arbitrary STL spools."""
    for sub in ("0", "constant/triSurface", "system"):
        (case_dir / sub).mkdir(parents=True, exist_ok=True)

    stl_cfg = spec.get("stl_spool_spec") or {}
    stl_name = stl_cfg.get("stl_filename", "spool.stl")
    stl_path = case_dir / "constant" / "triSurface" / stl_name

    if stl_bytes is not None:
        stl_path.write_bytes(stl_bytes)
        stl_qa = inspect_stl_bytes(stl_bytes)
    else:
        pipe_d = float(spec["pipe_id_m"])
        stl_qa = {
            "format": "placeholder",
            "triangles": 0,
            "bbox_min": [-pipe_d, -pipe_d, -pipe_d],
            "bbox_max": [3 * pipe_d, 3 * pipe_d, pipe_d],
            "centroid": [pipe_d, pipe_d, 0.0],
            "solids": ["spool_wall"],
        }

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
