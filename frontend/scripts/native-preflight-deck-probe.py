"""Read actual native-generated decks without running checkMesh or a solver."""
import json
from pathlib import Path
import re
import sys
from tempfile import TemporaryDirectory
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "backend"))

from app.services.deadleg_builder import build_deadleg_fip_case
from app.services.mesh_profiles import resolve_profile
from app.services.openfoam_builder import generate_elbow_block_mesh_dict
from app.services.thermowell_mesh import fluid_block_mesh
from app.services.thermowell_solid import build_solid

def divisions(deck):
    rows = [tuple(int(x) for x in m.split()) for m in re.findall(r"hex \([^)]*\) \(([0-9 ]+)\)", deck)]
    assert rows, "Deck contains no readable block divisions"
    return rows

def count(deck):
    return sum(i*j*k for i,j,k in divisions(deck))

def inspect(spec):
    profile = lambda family: resolve_profile(spec, family)
    d = spec["pipe_id_m"]
    family = spec["case_type"]
    if family == "elbow_fit_des":
        deck, _ = generate_elbow_block_mesh_dict(d,spec["bend_radius_d"],**(profile("elbow") or {}))
        dims = divisions(deck)
        core, ring = dims[:2]
        return dict(cells=count(deck),n_core=core[0],n_ring=ring[0],n_up=core[2],n_bend=dims[5][2],n_down=dims[10][2])
    if family == "deadleg_fip_les":
        with TemporaryDirectory() as directory:
            case = Path(directory)
            generated = build_deadleg_fip_case(case,spec)
            qa = generated["mesh_orientation_qa"]
            out = dict(probes=[p[1] for p in generated["pressure_probe_xyz"]])
            if spec["dead_leg_spec"]["geometry"] == "circular_saddle":
                return out | dict(background_cpd=qa["cells_per_diameter"])
            deck = (case/"system/blockMeshDict").read_text()
            return out | dict(cells=count(deck),spacing=qa["min_cell_spacing_estimate_m"])
    w = spec["thermowell_spec"]
    args = (w["insertion_length_m"],w["root_od_m"],w["tip_od_m"])
    deck, qa = fluid_block_mesh(d,*args,**(profile("tw-fluid") or {}))
    counts = dict(profile("tw-solid") or {})
    if w.get("solid_circumferential_sectors") is not None: counts["n_sector"] = w["solid_circumferential_sectors"]
    if w.get("solid_axial_cells") is not None: counts["n_axial"] = w["solid_axial_cells"]
    solid, _, meta = build_solid(*args,w["bore_id_m"],w["tip_thickness_m"],1.93e11,.3,8000,0,.001,.1,**counts)
    assert "*ELEMENT" in solid
    dims = divisions(deck)
    return dict(cells=count(deck),n_side=dims[0][1],n_radial=dims[0][0],n_axial=dims[0][2],n_clear=dims[-1][2],
                n_sector=meta["n_sector"],solid_axial=meta["n_axial"],clearance=qa["tip_clearance_m"])

print(json.dumps([inspect(spec) for spec in json.load(sys.stdin)]))
