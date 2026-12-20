"""Parameterized 3D Dead-Leg FIP Compressible LES (rhoPimpleFoam + waveTransmissive + probes) builder."""
from __future__ import annotations

import math
import json
from pathlib import Path
from jinja2 import Environment, FileSystemLoader
from app.services.circular_tee_mesh import build_circular_mesh
from app.services.mesh_profiles import resolve_profile

TEMPLATE_DIR = Path(__file__).resolve().parent.parent / "templates" / "deadleg"


def generate_deadleg_block_mesh_dict(
    main_id_m: float,
    branch_id_m: float,
    branch_length_m: float,
    upstream_len_d: float = 4.0,
    downstream_len_d: float = 8.0,
    junction_edge: str = "sharp",
    chamfer_radius_m: float = 0.015,
    mesh_counts: tuple[int,int,int,int,int] | None = None,
) -> tuple[str, dict]:
    """Conformal area-equivalent square tee; explicitly not a circular plant geometry."""
    if min(main_id_m, branch_id_m, branch_length_m) <= 0 or branch_id_m >= main_id_m:
        raise ValueError("branch must be smaller than header, with positive dimensions")
    hm, hb = math.sqrt(math.pi) / 4 * main_id_m, math.sqrt(math.pi) / 4 * branch_id_m
    chamfer = chamfer_radius_m if junction_edge == "chamfered" else 0.
    mouth = hb + chamfer
    if not 0 <= chamfer < branch_length_m or mouth >= hm:
        raise ValueError("chamfer exceeds branch or header geometry")
    xs = [-upstream_len_d * main_id_m, -mouth, mouth, downstream_len_d * main_id_m]
    zs = [-hm, -mouth, mouth, hm]
    if sorted(xs) != xs:
        raise ValueError("header lengths too short for branch opening")
    cap_y = hm + branch_length_m
    vertices, ids, blocks, faces = [], {}, [], {}
    nx0, nx1, nx2, nq, nb = mesh_counts or (28, 20, 48, 20, 48)
    if min(nx0, nx1, nx2, nq, nb) < 1:
        raise ValueError("mesh counts must be positive")
    # Matching transverse subdivisions for all shared faces.
    nz = [max(1, round(nq * (zs[i+1]-zs[i]) / (2*hm))) for i in range(3)]
    ny = nq
    dx = [((xs[i+1]-xs[i])/n) for i,n in enumerate((nx0,nx1,nx2))]
    min_dx = min(*dx, 2*hm/ny, *((zs[i+1]-zs[i])/nz[i] for i in range(3)),
                 2*hb/nx1, 2*hb/nz[1], (branch_length_m-chamfer)/nb)
    def vertex(point):
        if point not in ids:
            ids[point] = len(vertices)
            vertices.append(point)
        return ids[point]
    def block(lo, hi, counts, branch=False, top_half=None):
        x0,y0,z0 = lo
        x1,y1,z1 = hi
        # Upper y-plane may taper symmetrically for a chamfer.
        tx0,tx1,tz0,tz1 = (-top_half,top_half,-top_half,top_half) if top_half is not None else (x0,x1,z0,z1)
        v = tuple(map(vertex, ((x0,y0,z0),(x1,y0,z0),(tx1,y1,tz0),(tx0,y1,tz0),
                               (x0,y0,z1),(x1,y0,z1),(tx1,y1,tz1),(tx0,y1,tz1))))
        blocks.append(f"    hex ({' '.join(map(str,v))}) ({' '.join(map(str,counts))}) simpleGrading (1 1 1)")
        for f in ((0,4,7,3),(1,2,6,5),(0,1,5,4),(3,7,6,2),(0,3,2,1),(4,5,6,7)):
            face = tuple(v[i] for i in f)
            faces.setdefault(tuple(sorted(face)), []).append(face)
    for i,nx in enumerate((nx0,nx1,nx2)):
        for j,nzj in enumerate(nz):
            block((xs[i],-hm,zs[j]), (xs[i+1],hm,zs[j+1]), (nx,ny,nzj))
    if chamfer:
        nc = max(1, math.ceil(chamfer/min_dx))
        block((-mouth,hm,-mouth),(mouth,hm+chamfer,mouth),(nx1,nc,nz[1]),top_half=hb)
        min_dx = min(min_dx,chamfer/nc)
    block((-hb,hm+chamfer,-hb),(hb,cap_y,hb),(nx1,nb,nz[1]))
    patches = {name: [] for name in ("inlet","outlet","deadleg_cap","tee_junction_wall")}
    for occurrences in faces.values():
        if len(occurrences) == 2:
            continue
        if len(occurrences) != 1:
            raise ValueError("non-manifold tee topology")
        f = occurrences[0]
        points = [vertices[i] for i in f]
        patch = ("inlet" if all(p[0]==xs[0] for p in points) else
                 "outlet" if all(p[0]==xs[-1] for p in points) else
                 "deadleg_cap" if all(p[1]==cap_y for p in points) else "tee_junction_wall")
        patches[patch].append("        ("+" ".join(map(str,f))+")")
    verts_txt = ["    ("+" ".join(f"{v:.12g}" for v in p)+")" for p in vertices]
    boundary = []
    for name, patch_faces in patches.items():
        typ = "patch" if name in ("inlet","outlet") else "wall"
        boundary.append(f"    {name} {{ type {typ}; faces (\n"+ "\n".join(patch_faces)+"\n    ); }")
    mesh_dict = (
        'FoamFile { version 2.0; format ascii; class dictionary; object blockMeshDict; }\n'
        'scale 1;\nvertices (\n'+"\n".join(verts_txt)+'\n);\nblocks (\n'+"\n".join(blocks)
        +'\n);\nedges ();\nboundary (\n'+"\n".join(boundary)+'\n);\nmergePatchPairs ();\n')
    return mesh_dict, {
        "hex_blocks":len(blocks),"internal_block_faces":sum(len(f)==2 for f in faces.values()),
        "boundary_block_faces":{k:len(v) for k,v in patches.items()},
        "geometry":"area_equivalent_square_surrogate","junction_edge":junction_edge,
        "main_area_m2":4*hm**2, "branch_area_m2":4*hb**2,
        "main_hydraulic_diameter_m":2*hm,"branch_hydraulic_diameter_m":2*hb,
        "effective_chamfer_m":chamfer,"min_cell_spacing_estimate_m":min_dx,
        "cap_probe_xyz":[0.,cap_y-0.01*branch_length_m,0.],
    }


def build_deadleg_fip_case(case_dir: Path, spec: dict, mpi_procs: int = 4, *, mesh_counts=None) -> dict:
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

    circular = dl.get("geometry") == "circular_saddle"
    if circular and edge_style != "sharp":
        raise ValueError("Circular saddle requires sharp junction")
    mesh_counts = mesh_counts or resolve_profile(spec,"tee")
    bmd, qa = generate_deadleg_block_mesh_dict(
        main_id_m=main_d,
        branch_id_m=branch_d,
        branch_length_m=branch_l,
        junction_edge=edge_style,
        chamfer_radius_m=chamfer_r, mesh_counts=mesh_counts,
    )
    (case_dir / "system" / "blockMeshDict").write_text(bmd, encoding="utf-8")

    # Acoustic Courant sizing: resolve quarter-wave pressure wave smoothly
    dx_est = qa["min_cell_spacing_estimate_m"]
    u_in = float(spec["inlet_velocity_m_s"])
    delta_t = min(0.4 * dx_est / (abs(u_in) + c_sound), 0.4 / float(spec["target_fs_hz"]))
    gas_r = 8314.462618 / mw
    gamma = c_sound**2 / (gas_r*t_op)
    if gamma <= 1.0:
        raise ValueError("Sound speed, molar mass and temperature imply nonphysical ideal-gas gamma <= 1")
    cp = gamma*gas_r/(gamma-1)
    ideal_density = p_op/(gas_r*t_op)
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
            "gamma": gamma, "cp": cp, "cap_y": math.sqrt(math.pi)/4*main_d,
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
        "nut.j2": case_dir / "0" / "nut",
        "alphat.j2": case_dir / "0" / "alphat",
        "setFieldsDict.j2": case_dir / "system" / "setFieldsDict",
    }
    for tpl, out_p in tpl_map.items():
        out_p.write_text(env.get_template(tpl).render(**ctx), encoding="utf-8")

    if circular:
        qa = build_circular_mesh(case_dir,spec,resolve_profile(spec,"circular") or int(dl.get("circular_cells_per_diameter",8)))
        delta_t = min(delta_t, .4 * main_d / (2 * qa["cells_per_diameter"]) / (abs(u_in)+c_sound))
        ctx["delta_t"]=delta_t
        ctx["dl"].update(cap_probe=qa["cap_probe_xyz"],cap_y=main_d/2)
        for name in ("controlDict","setFieldsDict"):
            (case_dir/"system"/name).write_text(env.get_template(name+".j2").render(**ctx))
    # The native cap probe remains column zero. Optional, explicit fractions
    # use branch length measured from the main crown; no default change.
    fractions=dl.get("pressure_probe_fractions") or []
    if len(fractions)>8 or len(set(fractions))!=len(fractions) or any(not math.isfinite(f) or not 0<f<.98 for f in fractions):
        raise ValueError("Pressure probe fractions must be unique and strictly between 0 and .98")
    crown=main_d/2 if circular else math.sqrt(math.pi)/4*main_d
    probes=[qa["cap_probe_xyz"]]+[[0.,crown+f*branch_l,0.] for f in fractions]
    ctx["dl"]["extra_pressure_probes"]=probes[1:]
    if fractions:(case_dir/"system"/"controlDict").write_text(env.get_template("controlDict.j2").render(**ctx))
    result = {
        "delta_t": delta_t,
        "ideal_gas_model": {"gamma":gamma,"cp_j_kg_k":cp,"density_kg_m3":ideal_density,
            "input_density_kg_m3":float(spec["density_kg_m3"]), "geometry_warning":"Circular sharp saddle; polygonal geometry, not plant-qualified" if circular else "Square surrogate, not plant-qualified"},
        "expected_quarter_wave_hz": round(f_quarter, 2),
        "pressure_probe_xyz":probes,
        "expected_third_harmonic_hz": round(3.0 * f_quarter, 2),
        "mesh_orientation_qa": qa,
    }
    (case_dir / "CASE_MODEL.json").write_text(json.dumps(result,indent=2))
    return result
