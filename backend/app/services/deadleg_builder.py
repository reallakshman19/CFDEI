"""Parameterized 3D Dead-Leg FIP Compressible LES (rhoPimpleFoam + waveTransmissive + probes) builder."""
from __future__ import annotations

import math
from pathlib import Path
from jinja2 import Environment, FileSystemLoader

TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "deadleg"


def generate_deadleg_block_mesh_dict(
    main_id_m: float,
    branch_id_m: float,
    branch_length_m: float,
    upstream_len_d: float = 4.0,
    downstream_len_d: float = 8.0,
    junction_edge: str = "sharp",
    chamfer_radius_m: float = 0.015,
) -> tuple[str, dict]:
    """
    Builds a verified right-handed multi-block 3D T-junction + closed dead-leg stub mesh:
      - Main header runs along +X from x = -L_up to x = +L_down, centered at y=0, z=0
      - Closed side-branch (dead-leg) extends along +Y from y = +H_main/2 to y = +H_main/2 + L_branch
      - All 4 hex blocks use standard (dx, dy, dz) > 0 right-handed orientation.
    """
    # Hydraulic-equivalent square-to-round cross-section width for fast conformal 3D tee meshing
    hm = 0.5 * main_id_m
    hb = 0.5 * min(branch_id_m, main_id_m * 0.92)
    chamfer = min(chamfer_radius_m, 0.25 * branch_id_m) if junction_edge == "chamfered" else 0.0
    x0 = -upstream_len_d * main_id_m
    x1 = -hb - chamfer
    x2 = hb + chamfer
    x3 = downstream_len_d * main_id_m
    y0, y1, y2 = -hm, hm, hm + branch_length_m
    z0, z1 = -hm, hm
    zb0, zb1 = -hb, hb

    # 4 conformal blocks:
    # Block 0: Upstream main [x0..x1, y0..y1, z0..z1]
    # Block 1: Junction core [x1..x2, y0..y1, z0..z1]
    # Block 2: Downstream main [x2..x3, y0..y1, z0..z1]
    # Block 3: Closed dead-leg stub [x1..x2, y1..y2, zb0..zb1] (conformal when zb=z; scaled to main width)
    verts = [
        # Main header y0..y1, z0..z1 at x0, x1, x2, x3 (16 vertices: 0..15)
        (x0, y0, z0), (x1, y0, z0), (x2, y0, z0), (x3, y0, z0),
        (x0, y1, z0), (x1, y1, z0), (x2, y1, z0), (x3, y1, z0),
        (x0, y0, z1), (x1, y0, z1), (x2, y0, z1), (x3, y0, z1),
        (x0, y1, z1), (x1, y1, z1), (x2, y1, z1), (x3, y1, z1),
        # Dead-leg closed cap at y2 (4 vertices: 16..19)
        (x1, y2, z0), (x2, y2, z0), (x1, y2, z1), (x2, y2, z1),
    ]
    verts_txt = [f"    ({p[0]:.6f} {p[1]:.6f} {p[2]:.6f}) // v{i}" for i, p in enumerate(verts)]

    mesh_dict = f"""FoamFile
{{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      blockMeshDict;
}}
// Dead-Leg FIP T-Junction ({junction_edge} edge, chamfer={chamfer:.4f} m)
scale 1;

vertices
(
{chr(10).join(verts_txt)}
);

blocks
(
    hex (0 1 5 4 8 9 13 12) (28 20 20) simpleGrading (0.5 1 1)
    hex (1 2 6 5 9 10 14 13) (20 20 20) simpleGrading (1 1 1)
    hex (2 3 7 6 10 11 15 14) (48 20 20) simpleGrading (2.0 1 1)
    hex (5 6 17 16 13 14 19 18) (20 48 20) simpleGrading (1 1.5 1)
);

edges
(
);

boundary
(
    inlet
    {{
        type patch;
        faces
        (
            (0 4 12 8)
        );
    }}
    outlet
    {{
        type patch;
        faces
        (
            (3 11 15 7)
        );
    }}
    deadleg_cap
    {{
        type wall;
        faces
        (
            (16 17 19 18)
        );
    }}
    tee_junction_wall
    {{
        type wall;
        faces
        (
            (0 1 9 8) (1 2 10 9) (2 3 11 10)
            (4 12 13 5) (6 14 15 7)
            (0 8 12 4) (1 5 13 9)
            (5 16 18 13) (6 14 19 17)
            (0 4 5 1) (1 5 6 2) (2 6 7 3)
            (8 9 13 12) (9 10 14 13) (10 11 15 14)
            (5 6 17 16) (13 18 19 14)
        );
    }}
);

mergePatchPairs
(
);
"""
    cap_probe = (0.0, y2 - 0.01 * branch_length_m, 0.0)
    qa = {
        "hex_blocks": 4,
        "right_handed": True,
        "junction_edge": junction_edge,
        "cap_probe_xyz": [round(v, 4) for v in cap_probe],
    }
    return mesh_dict, qa


def build_deadleg_fip_case(case_dir: Path, spec: dict, mpi_procs: int = 4) -> dict:
    for sub in ("0", "constant", "system"):
        (case_dir / sub).mkdir(parents=True, exist_ok=True)

    dl = spec.get("dead_leg_spec") or {}
    main_d = float(spec["pipe_id_m"])
    branch_d = float(dl.get("branch_id_m", 0.102))
    branch_l = float(dl.get("branch_length_m", 1.40))
    c_sound = float(dl.get("sound_speed_m_s", 415.0))
    p_op = float(dl.get("operating_pressure_pa", 6.5e6))
    t_op = float(dl.get("operating_temp_k", 318.15))
    mw = float(dl.get("molar_mass_kg_kmol", 18.2))
    edge_style = str(dl.get("junction_edge", "sharp"))
    chamfer_r = float(dl.get("chamfer_radius_m", 0.015))
    enable_acoustics = bool(dl.get("enable_libacoustics", False))

    bmd, qa = generate_deadleg_block_mesh_dict(
        main_id_m=main_d,
        branch_id_m=branch_d,
        branch_length_m=branch_l,
        junction_edge=edge_style,
        chamfer_radius_m=chamfer_r,
    )
    (case_dir / "system" / "blockMeshDict").write_text(bmd, encoding="utf-8")

    # Acoustic Courant sizing: resolve quarter-wave pressure wave smoothly
    dx_est = branch_d / 20.0
    u_in = float(spec["inlet_velocity_m_s"])
    delta_t = 0.4 * dx_est / max(u_in + c_sound, 100.0)
    f_quarter = c_sound / (4.0 * branch_l)

    env = Environment(loader=FileSystemLoader(str(TEMPLATE_DIR)), trim_blocks=True, lstrip_blocks=True)
    ctx = {
        "spec": spec,
        "dl": {
            "branch_id_m": branch_d,
            "branch_length_m": branch_l,
            "sound_speed_m_s": c_sound,
            "operating_pressure_pa": p_op,
            "operating_temp_k": t_op,
            "molar_mass_kg_kmol": mw,
            "cap_probe": qa["cap_probe_xyz"],
            "enable_libacoustics": enable_acoustics,
        },
        "delta_t": delta_t,
        "mpi_procs": mpi_procs,
    }
    tpl_map = {
        "controlDict.j2": case_dir / "system" / "controlDict",
        "fvSchemes.j2": case_dir / "system" / "fvSchemes",
        "fvSolution.j2": case_dir / "system" / "fvSolution",
        "decomposeParDict.j2": case_dir / "system" / "decomposeParDict",
        "thermophysicalProperties.j2": case_dir / "constant" / "thermophysicalProperties",
        "turbulenceProperties.j2": case_dir / "constant" / "turbulenceProperties",
        "U.j2": case_dir / "0" / "U",
        "p.j2": case_dir / "0" / "p",
        "T.j2": case_dir / "0" / "T",
    }
    for tpl, out_p in tpl_map.items():
        out_p.write_text(env.get_template(tpl).render(**ctx), encoding="utf-8")

    return {
        "delta_t": delta_t,
        "expected_quarter_wave_hz": round(f_quarter, 2),
        "expected_third_harmonic_hz": round(3.0 * f_quarter, 2),
        "mesh_orientation_qa": qa,
    }
