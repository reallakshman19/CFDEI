"""Parameterized OpenFOAM simpleFoam precursor + kOmegaSSTIDDES 90-deg O-grid elbow generator."""
from __future__ import annotations

import math
from pathlib import Path
from app.services.mesh_profiles import resolve_profile
from jinja2 import Environment, FileSystemLoader

TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "openfoam"


def _circle_point(
    center: tuple[float, float, float],
    axis_a: tuple[float, float, float],
    axis_b: tuple[float, float, float],
    r: float,
    angle_deg: float,
) -> tuple[float, float, float]:
    rad = math.radians(angle_deg)
    ca, sa = math.cos(rad), math.sin(rad)
    return (
        center[0] + r * (ca * axis_a[0] + sa * axis_b[0]),
        center[1] + r * (ca * axis_a[1] + sa * axis_b[1]),
        center[2] + r * (ca * axis_a[2] + sa * axis_b[2]),
    )


def _fmt_pt(p: tuple[float, float, float]) -> str:
    return f"({p[0]:.6f} {p[1]:.6f} {p[2]:.6f})"


def _sub(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _cross(a: tuple[float, float, float], b: tuple[float, float, float]) -> tuple[float, float, float]:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _dot(a: tuple[float, float, float], b: tuple[float, float, float]) -> float:
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


def _hex_jacobian_det(verts: list[tuple[float, float, float]], hex_ids: tuple[int, ...]) -> float:
    """Check OpenFOAM hex (v0..v7) right-handedness: det([v1-v0, v3-v0, v4-v0]) > 0."""
    v0, v1, v3, v4 = verts[hex_ids[0]], verts[hex_ids[1]], verts[hex_ids[3]], verts[hex_ids[4]]
    e1 = _sub(v1, v0)
    e2 = _sub(v3, v0)
    e3 = _sub(v4, v0)
    return _dot(_cross(e1, e2), e3)


def generate_elbow_block_mesh_dict(
    pipe_id_m: float,
    bend_radius_d: float = 1.5,
    upstream_len_d: float = 5.0,
    downstream_len_d: float = 10.0,
    elbow_patch_name: str = "elbow_01_wall",
    n_core: int = 10,
    n_ring: int = 12,
    n_up: int = 24,
    n_bend: int = 24,
    n_down: int = 44,
    wall_grading: float = 0.2,
) -> tuple[str, dict]:
    """
    Builds a verified right-handed 5-block O-grid hexahedral mesh for a 90-degree pipe elbow:
      - Upstream straight section along +X from x = -L_up to x = 0 (center at y=0, z=0)
      - 90-degree elbow curving from +X to +Y around curvature center (0, R_b, 0)
      - Downstream straight section along +Y from y = R_b to y = R_b + L_down (center at x=R_b, z=0)

    Local station frame uses (ax_a, ax_b) such that ax_a x ax_b points strictly along the flow
    direction (+X at inlet, +Y at outlet), guaranteeing positive OpenFOAM hex Jacobians!
    """
    r_pipe = 0.5 * pipe_id_m
    r_in = 0.45 * r_pipe
    r_b = bend_radius_d * pipe_id_m
    l_up = upstream_len_d * pipe_id_m
    l_down = downstream_len_d * pipe_id_m

    # Verify ax_a x ax_b == flow_tangent:
    # At inlet (flow +X): (0, 1, 0) x (0, 0, 1) = (1, 0, 0) -> RIGHT-HANDED!
    # At outlet (flow +Y): (-1, 0, 0) x (0, 0, 1) = (0, 1, 0) -> RIGHT-HANDED!
    stations = [
        ((-l_up, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
        ((0.0, 0.0, 0.0), (0.0, 1.0, 0.0), (0.0, 0.0, 1.0)),
        ((r_b, r_b, 0.0), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
        ((r_b, r_b + l_down, 0.0), (-1.0, 0.0, 0.0), (0.0, 0.0, 1.0)),
    ]

    angles = [45.0, 135.0, 225.0, 315.0]
    pts: list[tuple[float, float, float]] = []
    verts_txt: list[str] = []
    for k, (ctr, ax_a, ax_b) in enumerate(stations):
        for ang in angles:
            p = _circle_point(ctr, ax_a, ax_b, r_in, ang)
            pts.append(p)
            verts_txt.append(f"    {_fmt_pt(p)} // s{k}_in_{int(ang)}")
        for ang in angles:
            p = _circle_point(ctr, ax_a, ax_b, r_pipe, ang)
            pts.append(p)
            verts_txt.append(f"    {_fmt_pt(p)} // s{k}_out_{int(ang)}")

    edges: list[str] = []
    mid_angles = [90.0, 180.0, 270.0, 0.0]
    for k, (ctr, ax_a, ax_b) in enumerate(stations):
        base = k * 8
        for i, m_ang in enumerate(mid_angles):
            v1 = base + 4 + i
            v2 = base + 4 + ((i + 1) % 4)
            pt = _circle_point(ctr, ax_a, ax_b, r_pipe, m_ang)
            edges.append(f"    arc {v1} {v2} {_fmt_pt(pt)}")

    # Midpoint of 90-deg bend (theta = 45 deg): ax_a rotates smoothly from +Y to -X
    theta_mid = math.radians(45.0)
    ctr_mid = (r_b * math.sin(theta_mid), r_b * (1.0 - math.cos(theta_mid)), 0.0)
    ax_a_mid = (-math.sin(theta_mid), math.cos(theta_mid), 0.0)
    ax_b_mid = (0.0, 0.0, 1.0)
    for i, ang in enumerate(angles):
        pt_in = _circle_point(ctr_mid, ax_a_mid, ax_b_mid, r_in, ang)
        edges.append(f"    arc {8 + i} {16 + i} {_fmt_pt(pt_in)}")
        pt_out = _circle_point(ctr_mid, ax_a_mid, ax_b_mid, r_pipe, ang)
        edges.append(f"    arc {8 + 4 + i} {16 + 4 + i} {_fmt_pt(pt_out)}")

    section_counts = [(0, 1, n_up), (1, 2, n_bend), (2, 3, n_down)]
    blocks_txt: list[str] = []
    min_det = float("inf")
    hex_count = 0

    for k0, k1, n_ax in section_counts:
        b0, b1 = k0 * 8, k1 * 8
        # Core block: 0->1->2->3 is CCW in (ax_a, ax_b), extruded along +flow
        core_hex = (b0 + 0, b0 + 1, b0 + 2, b0 + 3, b1 + 0, b1 + 1, b1 + 2, b1 + 3)
        det = _hex_jacobian_det(pts, core_hex)
        min_det = min(min_det, det)
        hex_count += 1
        blocks_txt.append(
            f"    hex ({' '.join(map(str, core_hex))}) ({n_core} {n_core} {n_ax}) simpleGrading (1 1 1)"
        )
        # 4 outer ring blocks: radial outward is (b0+i -> b0+4+i), tangential CCW is (b0+i -> b0+j)
        # Wait: (outward) x (CCW) = +flow -> so hex ordering is (in_i, out_i, out_j, in_j, ...)
        for i in range(4):
            j = (i + 1) % 4
            ring_hex = (b0 + i, b0 + 4 + i, b0 + 4 + j, b0 + j, b1 + i, b1 + 4 + i, b1 + 4 + j, b1 + j)
            det = _hex_jacobian_det(pts, ring_hex)
            min_det = min(min_det, det)
            hex_count += 1
            blocks_txt.append(
                f"    hex ({' '.join(map(str, ring_hex))}) ({n_ring} {n_core} {n_ax}) simpleGrading ({wall_grading} 1 1)"
            )

    if min_det <= 0.0:
        raise ValueError(f"Generated O-grid blockMeshDict has inverted hex block (min_det={min_det:.4e})")

    def _cap_faces(k: int, reverse: bool = False) -> list[str]:
        b = k * 8
        quads = [(b + 0, b + 1, b + 2, b + 3)]
        for i in range(4):
            j = (i + 1) % 4
            quads.append((b + i, b + 4 + i, b + 4 + j, b + j))
        out = []
        for q in quads:
            q_ord = tuple(reversed(q)) if reverse else q
            out.append(f"            ({q_ord[0]} {q_ord[1]} {q_ord[2]} {q_ord[3]})")
        return out

    def _wall_faces(k0: int, k1: int) -> list[str]:
        b0, b1 = k0 * 8, k1 * 8
        out = []
        for i in range(4):
            j = (i + 1) % 4
            out.append(f"            ({b0+4+i} {b0+4+j} {b1+4+j} {b1+4+i})")
        return out

    mesh_dict = f"""FoamFile
{{
    version     2.0;
    format      ascii;
    class       dictionary;
    location    "system";
    object      blockMeshDict;
}}

scale 1;

vertices
(
{chr(10).join(verts_txt)}
);

blocks
(
{chr(10).join(blocks_txt)}
);

edges
(
{chr(10).join(edges)}
);

boundary
(
    inlet
    {{
        type patch;
        faces
        (
{chr(10).join(_cap_faces(0, reverse=True))}
        );
    }}
    outlet
    {{
        type patch;
        faces
        (
{chr(10).join(_cap_faces(3, reverse=False))}
        );
    }}
    upstream_wall
    {{
        type wall;
        faces
        (
{chr(10).join(_wall_faces(0, 1))}
        );
    }}
    {elbow_patch_name}
    {{
        type wall;
        faces
        (
{chr(10).join(_wall_faces(1, 2))}
        );
    }}
    downstream_wall
    {{
        type wall;
        faces
        (
{chr(10).join(_wall_faces(2, 3))}
        );
    }}
);

mergePatchPairs
(
);
"""
    qa = {"hex_blocks": hex_count, "min_jacobian_det": float(f"{min_det:.4e}"), "right_handed": True}
    return mesh_dict, qa


def compute_turbulence_ic(
    inlet_velocity_m_s: float,
    pipe_id_m: float,
    density_kg_m3: float,
    viscosity_pa_s: float,
) -> dict[str, float]:
    nu = viscosity_pa_s / density_kg_m3
    re = (inlet_velocity_m_s * pipe_id_m) / max(nu, 1e-12)
    intensity = 0.16 * (max(re, 4000.0) ** (-0.125))
    k_val = 1.5 * ((inlet_velocity_m_s * intensity) ** 2)
    length_scale = 0.07 * pipe_id_m
    c_mu = 0.09
    omega_val = (k_val ** 0.5) / ((c_mu ** 0.25) * length_scale)
    core_dx = pipe_id_m / 36.0
    delta_t = 0.5 * core_dx / max(inlet_velocity_m_s, 0.1)
    return {
        "nu": nu,
        "re": re,
        "intensity": intensity,
        "k": k_val,
        "omega": omega_val,
        "delta_t": delta_t,
    }


def _render_set(env: Environment, ctx: dict, mapping: dict[str, Path]) -> None:
    for tpl_name, out_path in mapping.items():
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(env.get_template(tpl_name).render(**ctx), encoding="utf-8")


def build_openfoam_case(case_dir: Path, spec: dict, mpi_procs: int = 4, *, mesh_counts=None, precursor_iterations=250) -> dict:
    """Create complete DES OpenFOAM case + optional steady simpleFoam RANS precursor dicts."""
    if len(spec.get("bends", [])) != 1:
        raise ValueError("Parametric elbow supports exactly one bend; separate geometries or use a validated spool")
    for sub in ("0", "constant", "system", "precursor_dicts"):
        (case_dir / sub).mkdir(parents=True, exist_ok=True)

    ic = compute_turbulence_ic(
        inlet_velocity_m_s=float(spec["inlet_velocity_m_s"]),
        pipe_id_m=float(spec["pipe_id_m"]),
        density_kg_m3=float(spec["density_kg_m3"]),
        viscosity_pa_s=float(spec["viscosity_pa_s"]),
    )

    ic["delta_t"] = min(ic["delta_t"], 0.4 / float(spec["target_fs_hz"]))
    write_interval = 1
    elbow_patch = spec["bends"][0]["patch_name"] if spec.get("bends") else "elbow_01_wall"

    bmd, mesh_qa = generate_elbow_block_mesh_dict(
        pipe_id_m=float(spec["pipe_id_m"]),
        bend_radius_d=float(spec.get("bend_radius_d", 1.5)),
        upstream_len_d=float(spec.get("upstream_len_d", 5.0)),
        downstream_len_d=float(spec.get("downstream_len_d", 10.0)),
        elbow_patch_name=elbow_patch, **(mesh_counts or resolve_profile(spec,"elbow") or {}),
    )
    (case_dir / "system" / "blockMeshDict").write_text(bmd, encoding="utf-8")

    env = Environment(loader=FileSystemLoader(str(TEMPLATE_DIR)), trim_blocks=True, lstrip_blocks=True)
    ctx = {
        "spec": spec,
        "ic": ic,
        "write_interval": write_interval,
        "precursor_iterations": precursor_iterations,
        "mpi_procs": mpi_procs,
        "elbow_patch": elbow_patch,
    }

    # Primary transient DES files
    _render_set(
        env,
        ctx,
        {
            "controlDict.j2": case_dir / "system" / "controlDict",
            "fvSchemes.j2": case_dir / "system" / "fvSchemes",
            "fvSolution.j2": case_dir / "system" / "fvSolution",
            "decomposeParDict.j2": case_dir / "system" / "decomposeParDict",
            "turbulenceProperties.j2": case_dir / "constant" / "turbulenceProperties",
            "transportProperties.j2": case_dir / "constant" / "transportProperties",
            "U.j2": case_dir / "0" / "U",
            "U_precursor.j2": case_dir / "precursor_dicts" / "U",
            "p.j2": case_dir / "0" / "p",
            "k.j2": case_dir / "0" / "k",
            "omega.j2": case_dir / "0" / "omega",
            "nut.j2": case_dir / "0" / "nut",
            # Precursor steady-state simpleFoam (kOmegaSST) dictionaries
            "controlDict_precursor.j2": case_dir / "precursor_dicts" / "controlDict",
            "fvSchemes_precursor.j2": case_dir / "precursor_dicts" / "fvSchemes",
            "fvSolution_precursor.j2": case_dir / "precursor_dicts" / "fvSolution",
            "turbulenceProperties_precursor.j2": case_dir / "precursor_dicts" / "turbulenceProperties",
        },
    )

    return {**ic, "mesh_orientation_qa": mesh_qa}
