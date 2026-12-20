"""Parameterized Thermowell VIV Two-Way FSI builder (OpenFOAM + preCICE IQN-ILS + CalculiX)."""
from __future__ import annotations

import math
from pathlib import Path
from jinja2 import Environment, FileSystemLoader

from app.services.ei_screening import screen_thermowell_ptc193

TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "thermowell"


def _build_calculix_cantilever_inp(
    length_m: float,
    root_od_m: float,
    tip_od_m: float,
    bore_id_m: float,
    youngs_modulus_pa: float,
    poisson_ratio: float,
    solid_density_kg_m3: float,
    sim_duration_s: float,
    delta_t: float,
    n_ax: int = 12,
) -> str:
    """Generate a 3D C3D8 tapered hollow thermowell CalculiX mesh + *DYNAMIC preCICE coupling deck."""
    # 8 circumferential nodes per ring (4 inner bore, 4 outer wall) -> 4 C3D8 elements per axial segment
    nodes: list[str] = []
    elems: list[str] = []
    root_nodes: list[int] = []
    wet_nodes: list[int] = []
    angles = [0.0, 90.0, 180.0, 270.0]

    nid = 1
    for k in range(n_ax + 1):
        frac = k / n_ax
        z = frac * length_m
        r_out = 0.5 * (root_od_m + frac * (tip_od_m - root_od_m))
        r_in = 0.5 * bore_id_m
        for ang in angles:
            rad = math.radians(ang)
            nodes.append(f"{nid}, {r_in*math.cos(rad):.6f}, {r_in*math.sin(rad):.6f}, {z:.6f}")
            if k == 0:
                root_nodes.append(nid)
            nid += 1
        for ang in angles:
            rad = math.radians(ang)
            nodes.append(f"{nid}, {r_out*math.cos(rad):.6f}, {r_out*math.sin(rad):.6f}, {z:.6f}")
            if k == 0:
                root_nodes.append(nid)
            else:
                wet_nodes.append(nid)
            nid += 1

    eid = 1
    for k in range(n_ax):
        b0 = k * 8 + 1
        b1 = (k + 1) * 8 + 1
        for i in range(4):
            j = (i + 1) % 4
            e_nodes = (b0 + i, b0 + 4 + i, b0 + 4 + j, b0 + j, b1 + i, b1 + 4 + i, b1 + 4 + j, b1 + j)
            elems.append(f"{eid}, " + ", ".join(map(str, e_nodes)))
            eid += 1

    def _wrap_ids(ids: list[int]) -> str:
        return "\n".join(", ".join(map(str, ids[i : i + 10])) for i in range(0, len(ids), 10))

    return f"""** Auto-generated Tapered Hollow Thermowell C3D8 Model for CalculiX + preCICE FSI
*NODE, NSET=Nall
{chr(10).join(nodes)}
*ELEMENT, TYPE=C3D8, ELSET=Eall
{chr(10).join(elems)}
*NSET, NSET=Nfix
{_wrap_ids(root_nodes)}
*NSET, NSET=Nsurface
{_wrap_ids(wet_nodes)}
*MATERIAL, NAME=SS316L
*ELASTIC
{youngs_modulus_pa:.4e}, {poisson_ratio}
*DENSITY
{solid_density_kg_m3:.2f}
*SOLID SECTION, ELSET=Eall, MATERIAL=SS316L
*BOUNDARY
Nfix, 1, 3
*STEP, NLGEOM, INC=100000
*DYNAMIC, ALPHA=-0.05
{delta_t:.6g}, {sim_duration_s:.6g}, {delta_t*0.1:.6g}, {delta_t:.6g}
*CLOAD
Nsurface, 1, 0.0
Nsurface, 2, 0.0
Nsurface, 3, 0.0
*NODE FILE
U
*EL FILE
S
*END STEP
"""


def build_thermowell_viv_case(case_dir: Path, spec: dict, mpi_procs: int = 4) -> dict:
    """Generate coupled OpenFOAM (Fluid/) + preCICE (precice-config.xml) + CalculiX (Solid/) FSI workspace."""
    fluid_dir = case_dir / "Fluid"
    solid_dir = case_dir / "Solid"
    for sub in ("0", "constant", "system"):
        (fluid_dir / sub).mkdir(parents=True, exist_ok=True)
    solid_dir.mkdir(parents=True, exist_ok=True)

    tw = spec.get("thermowell_spec") or {}
    length_m = float(tw.get("insertion_length_m", 0.24))
    root_od = float(tw.get("root_od_m", 0.026))
    tip_od = float(tw.get("tip_od_m", 0.016))
    bore_id = float(tw.get("bore_id_m", 0.0066))
    e_mod = float(tw.get("youngs_modulus_pa", 1.93e11))
    nu_s = float(tw.get("poisson_ratio", 0.30))
    rho_s = float(tw.get("solid_density_kg_m3", 8000.0))
    zeta = float(tw.get("structural_damping_ratio", 0.0005))

    rho_f = float(spec["density_kg_m3"])
    mu_f = float(spec["viscosity_pa_s"])
    u_in = float(spec["inlet_velocity_m_s"])
    pipe_d = float(spec["pipe_id_m"])

    ptc = screen_thermowell_ptc193(
        length_m=length_m,
        root_od_m=root_od,
        tip_od_m=tip_od,
        bore_id_m=bore_id,
        fluid_density_kg_m3=rho_f,
        velocity_m_s=u_in,
        fluid_viscosity_pa_s=mu_f,
        fillet_radius_m=float(tw.get("fillet_radius_m",0.0)),
        sensor_density_kg_m3=float(tw.get("sensor_density_kg_m3",2707.1)),
        youngs_modulus_pa=e_mod,
        solid_density_kg_m3=rho_s,
        damping_ratio=zeta,
    )

    # Resolve >= 40 steps per wake-shedding cycle for accurate two-way lock-in
    f_ref = max(ptc["fs_hz"], ptc["fn_hz"], 20.0)
    delta_t = min(1.0 / (45.0 * f_ref), 0.0005)
    sim_t = float(spec["sim_duration_s"])

    # Write CalculiX structural deck
    ccx_inp = _build_calculix_cantilever_inp(
        length_m=length_m,
        root_od_m=root_od,
        tip_od_m=tip_od,
        bore_id_m=bore_id,
        youngs_modulus_pa=e_mod,
        poisson_ratio=nu_s,
        solid_density_kg_m3=rho_s,
        sim_duration_s=sim_t,
        delta_t=delta_t,
    )
    (solid_dir / "thermowell.inp").write_text(ccx_inp, encoding="utf-8")

    env = Environment(loader=FileSystemLoader(str(TEMPLATE_DIR)), trim_blocks=True, lstrip_blocks=True)
    ctx = {
        "spec": spec,
        "tw": {
            "insertion_length_m": length_m,
            "root_od_m": root_od,
            "tip_od_m": tip_od,
            "bore_id_m": bore_id,
            "pipe_id_m": pipe_d,
            "nu_f": mu_f / rho_f,
        },
        "delta_t": delta_t,
        "sim_t": sim_t,
        "mpi_procs": mpi_procs,
    }
    tpl_map = {
        "precice-config.xml.j2": case_dir / "precice-config.xml",
        "calculix_config.yml.j2": solid_dir / "config.yml",
        "preciceDict.j2": fluid_dir / "system" / "preciceDict",
        "controlDict.j2": fluid_dir / "system" / "controlDict",
        "dynamicMeshDict.j2": fluid_dir / "constant" / "dynamicMeshDict",
        "transportProperties.j2": fluid_dir / "constant" / "transportProperties",
        "turbulenceProperties.j2": fluid_dir / "constant" / "turbulenceProperties",
        "decomposeParDict.j2": fluid_dir / "system" / "decomposeParDict",
    }
    for tpl, out_p in tpl_map.items():
        out_p.write_text(env.get_template(tpl).render(**ctx), encoding="utf-8")

    return {
        "delta_t": delta_t,
        "ptc193_prescreen": ptc,
        "coupling": "preCICE IQN-ILS (OpenFOAM <-> CalculiX)",
    }
