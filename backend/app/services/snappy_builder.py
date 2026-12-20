"""Generate native internal-flow snappy case from explicitly mapped closed STL."""
from pathlib import Path
import json
import math
import re
from jinja2 import Environment, FileSystemLoader

from app.services.stl_topology import prepare_fluid_stl
from app.services.snappy_seed import resolve_mesh_seed
from app.services.openfoam_builder import compute_turbulence_ic

TEMPLATES = Path(__file__).resolve().parent.parent / "templates"


def build_stl_snappy_case(case_dir: Path, spec: dict, stl_bytes: bytes | None = None,
                          mpi_procs: int = 4) -> dict:
    if stl_bytes is None:
        raise ValueError("Actual STL geometry required, including dry-run")
    cfg=spec.get("stl_spool_spec") or {}
    normalized,qa=prepare_fluid_stl(stl_bytes,cfg)
    wall_names=list(qa["wall_region_mapping"].values())
    if not spec.get("bends") or any(b["patch_name"] not in wall_names for b in spec["bends"]):
        raise ValueError(f"Force patches must reference STL wall patches: {wall_names}")
    for sub in ("0","constant/triSurface","system"):
        (case_dir/sub).mkdir(parents=True,exist_ok=True)
    (case_dir/"constant/triSurface/spool_surface.stl").write_bytes(normalized)
    (case_dir/"STL_ORIGINAL.stl").write_bytes(stl_bytes)
    d=float(spec["pipe_id_m"])
    pad=.25*d
    bmin=[v-pad for v in qa["bbox_min"]]
    bmax=[v+pad for v in qa["bbox_max"]]
    # Target cell width is dimensionless and user-configurable, not a hidden
    # constant 40x40x24 irrespective of actual spool length.
    n_d=int(cfg.get("cells_per_diameter",12))
    counts=[max(4,math.ceil((hi-lo)*n_d/d)) for lo,hi in zip(bmin,bmax)]
    level=int(cfg.get("refinement_level",1))
    if math.prod(counts)*8**level>6_000_000:
        raise ValueError("STL background/refinement estimate exceeds configured mesh budget")
    ic=compute_turbulence_ic(float(spec["inlet_velocity_m_s"]),d,
                             float(spec["density_kg_m3"]),float(spec["viscosity_pa_s"]))
    ic["delta_t"]=min(ic["delta_t"],.4/float(spec["target_fs_hz"]),
                      .3*d/(n_d*2**level*float(spec["inlet_velocity_m_s"])))
    mesh_loc=resolve_mesh_seed(normalized,cfg["location_in_mesh"],bmin,bmax,counts)
    ctx=dict(stl_name="spool_surface.stl",bmin=bmin,bmax=bmax,loc=mesh_loc,
             n_layers=int(cfg.get("n_prism_layers",5)),n_grow=int(cfg.get("layer_grow_buffer",0)),first_layer=float(cfg.get("first_layer_thickness_m",.0005)),
             expansion=float(cfg.get("expansion_ratio",1.2)),counts=counts,level=level,
             patches=qa["patch_names"],walls=wall_names,wall_regex="|".join(wall_names),
             inlet_velocity=[-x*float(spec["inlet_velocity_m_s"]) for x in qa["ports"]["inlet"]["outward_normal"]],
             spec=spec,ic=ic,write_interval=1,mpi_procs=mpi_procs)
    env=Environment(loader=FileSystemLoader(str(TEMPLATES/"snappy")),trim_blocks=True,lstrip_blocks=True)
    for name in ("bg_blockMeshDict","snappyHexMeshDict","U"):
        target="0/U" if name=="U" else "system/"+("blockMeshDict" if name=="bg_blockMeshDict" else name)
        (case_dir/target).write_text(env.get_template(name+".j2").render(**ctx))
    env=Environment(loader=FileSystemLoader(str(TEMPLATES/"openfoam")),trim_blocks=True,lstrip_blocks=True)
    for name in ("controlDict","fvSchemes","fvSolution","decomposeParDict","turbulenceProperties","transportProperties","p","k","omega","nut"):
        folder="constant" if name.endswith("Properties") else "0" if name in ("p","k","omega","nut") else "system"
        text=env.get_template(name+".j2").render(**ctx,elbow_patch=ctx["wall_regex"])
        text=text.replace("(upstream_wall|"+ctx["wall_regex"]+"|downstream_wall)","("+ctx["wall_regex"]+")")
        (case_dir/folder/name).write_text(text)
    meta={**ic,"stl_qa":qa,"background_counts":counts,"refinement_level":level,
          "requested_location_in_mesh":cfg["location_in_mesh"],"effective_location_in_mesh":mesh_loc,
          "location_in_mesh_adjusted":list(cfg["location_in_mesh"])!=mesh_loc,
          "geometry_warning":"Closed fluid-volume STL; verify dimensional units and mesh convergence"}
    (case_dir/"CASE_MODEL.json").write_text(json.dumps(meta,indent=2))
    return meta


def validate_spool_boundary(case_dir:Path,qa:dict)->dict:
    """Read actual v2512 polyMesh boundary, never assume snappy patch creation."""
    content=(case_dir/"constant/polyMesh/boundary").read_text()
    actual={name:(typ,int(n)) for name,typ,n in re.findall(
        r"(?m)^\s*(\w+)\s*\{\s*type\s+(\w+);[^{}]*?nFaces\s+(\d+);",content)}
    expected={"inlet":"patch","outlet":"patch",**{p:"wall" for p in qa["wall_region_mapping"].values()}}
    if any(p not in actual or actual[p][0]!=typ or actual[p][1]<=0 for p,typ in expected.items()):
        raise ValueError(f"Unexpected or missing native boundary: {actual}")
    if any(n>0 and p not in expected for p,(_,n) in actual.items()):
        raise ValueError(f"Unmapped native boundary: {actual}")
    return actual


def layer_receipt(log: str, requested_layers: int) -> dict:
    """Native mesher observations; never infer layer coverage from input settings."""
    matches = re.findall(r"Added\s+(\d+)\s+out of\s+(\d+)\s+cells", log, re.I)
    face_matches = re.findall(r"Extruding\s+(\d+)\s+out of\s+(\d+)\s+faces", log, re.I)
    added, wanted = (map(int, matches[-1]) if matches else (None, None))
    faces, target = (map(int, face_matches[-1]) if face_matches else (None, None))
    return dict(requested_layers=requested_layers, added_layer_cells=added,
                requested_layer_cells=wanted, extruded_faces=faces, target_faces=target,
                layer_coverage=(faces/target if target else None),
                warning=("Layer addition not verified from native log" if requested_layers and not added else None))
