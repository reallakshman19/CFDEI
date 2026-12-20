from pathlib import Path
import math
import sys
import pytest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from circular_tee_fixture import circular_surface
from stl_benchmark_fixtures import encode
from app.services.snappy_builder import layer_receipt
from app.services.stl_topology import prepare_fluid_stl


@pytest.mark.parametrize("segments",[16,32,64])
def test_circular_saddle_manifold_and_area(segments):
    raw=encode(circular_surface(.12,.055,.22,segments))
    _,qa=prepare_fluid_stl(raw,dict(location_in_mesh=[-.1,0,0],inlet_region="inlet",outlet_region="outlet"))
    assert qa["closed_oriented"] and qa["interior_winding"]==pytest.approx(1.)
    for cap in qa["ports"].values():
        assert cap["area_m2"]==pytest.approx(math.pi*.06**2,rel=.03)
    assert qa["wall_region_mapping"].keys()=={"deadleg_cap","tee_junction_wall"}

@pytest.mark.parametrize("d,D,l,n",[(.12,.12,.2,32),(.12,.055,0,32),(.12,.055,.2,18)])
def test_invalid_geometry(d,D,l,n):
    with pytest.raises(ValueError):circular_surface(d,D,l,n)

def test_layer_requested_is_not_achieved():
    r=layer_receipt("Requested 3 layers",3)
    assert r["added_layer_cells"] is None and r["warning"]
    assert layer_receipt("Added 0 out of 50 cells",3)["warning"]
    assert layer_receipt("Extruding 40 out of 50 faces\nAdded 120 out of 150 cells",3)["layer_coverage"]==.8
