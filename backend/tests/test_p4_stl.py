from pathlib import Path
import sys
import pytest
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from stl_benchmark_fixtures import fixture,spool_surface,encode
from app.services.stl_topology import prepare_fluid_stl
from app.services.stl_inspector import inspect_stl_bytes

@pytest.mark.parametrize("kind",["binary","bend","multi"])
def test_real_geometry_regions(kind):
    raw,cfg=fixture(kind)
    canonical,qa=prepare_fluid_stl(raw,cfg)
    assert qa["closed_oriented"] and abs(qa["interior_winding"]-1)<1e-6
    assert qa["ports"]["inlet"]["area_m2"]==pytest.approx(3.14159265*.04**2,rel=.01)
    assert qa["ports"]["outlet"]["area_m2"]==pytest.approx(qa["ports"]["inlet"]["area_m2"],rel=1e-6)
    assert inspect_stl_bytes(canonical)["solids"]==qa["patch_names"]

@pytest.mark.parametrize("fault",["open","reversed","duplicate","outside","same-port","missing-port",
                                  "nonplanar-port","binary-no-planes","truncated","nan","disconnected"])
def test_critical_falsifiers(fault):
    raw,cfg=fixture("bend")
    facets=spool_surface("bend")
    if fault=="open": raw=encode(facets[:-1])
    elif fault=="reversed": raw=encode([(r,t[::-1]) for r,t in facets])
    elif fault=="duplicate": raw=encode(facets+[facets[0]])
    elif fault=="outside": cfg["location_in_mesh"]=[100,100,100]
    elif fault=="same-port": cfg["outlet_region"]="inlet"
    elif fault=="missing-port": cfg["outlet_region"]="missing"
    elif fault=="nonplanar-port": cfg["inlet_region"]="pipe"
    elif fault=="binary-no-planes":
        raw,cfg=fixture("binary");cfg.pop("inlet_plane")
    elif fault=="truncated": raw=fixture("binary")[0][:-2]
    elif fault=="disconnected":raw=encode(facets+[(r,tuple((x+2,y,z) for x,y,z in t)) for r,t in facets])
    elif fault=="nan": raw=raw.replace(b"vertex ",b"vertex nan ",1)
    with pytest.raises((ValueError,UnicodeError)):
        prepare_fluid_stl(raw,cfg)
