from pathlib import Path
import re
import numpy as np
import pytest
from app.services.thermowell_builder import build_thermowell_viv_case
from app.services.thermowell_solid import build_solid
from app.services.thermowell_mesh import fluid_block_mesh


def test_solid_jacobians_all_gauss_points():
    deck,modal,qa=build_solid(.24,.026,.016,.0066,.003,193e9,.3,8000.,.5,.0001,.1)
    nodes_txt,rest=deck.split("*NODE, NSET=Nall\n")[1].split("*ELEMENT, TYPE=C3D8, ELSET=Eall\n")
    nodes=np.asarray([[float(x) for x in line.split(",")[1:]] for line in nodes_txt.strip().splitlines()])
    elements=np.asarray([[int(x)-1 for x in line.split(",")[1:]] for line in rest.split("*NSET")[0].strip().splitlines()])
    signs=np.asarray([[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]])
    for xi in (-1/np.sqrt(3),1/np.sqrt(3)):
        for eta in (-1/np.sqrt(3),1/np.sqrt(3)):
            for zeta in (-1/np.sqrt(3),1/np.sqrt(3)):
                p=np.array([xi,eta,zeta]);a=1+signs*p
                d=np.column_stack([signs[:,i]*np.prod(np.delete(a,i,axis=1),axis=1)/8 for i in range(3)])
                jac=np.einsum("eia,ib->eab",nodes[elements],d)
                assert np.linalg.det(jac).min()>0
    assert len(elements)==qa["elements"] and "*FREQUENCY" in modal


def test_complete_fluid_patch_contract(tmp_path):
    spec=dict(line_id="tw",case_type="thermowell_viv_fsi",pipe_id_m=.3334,density_kg_m3=52.,
              viscosity_pa_s=1.4e-5,inlet_velocity_m_s=24.,sim_duration_s=.5,
              burn_in_s=.1,target_fs_hz=400.,thermowell_spec=dict(tip_thickness_m=.003))
    r=build_thermowell_viv_case(tmp_path,spec)
    assert r["mesh"]["patch_faces"]["thermowell_wall"]==5
    for name in ("U","p","k","omega","nut","pointDisplacement"):
        s=(tmp_path/"Fluid/0"/name).read_text()
        assert all(x in s for x in ("inlet","outlet","thermowell_wall","channel_wall"))
    cfg=(tmp_path/"precice-config.xml").read_text()
    assert "Fluid-Force" in cfg and "Fluid-Displacement" in cfg and "Fluid-Mesh" not in cfg
    assert "patch: surface" in (tmp_path/"Solid/config.yml").read_text()
    assert r["engineering_qualified"] is False
    assert r["solid"]["tip_thickness_m"]==.003

@pytest.mark.parametrize("length,root,tip",[(.4,.026,.016),(.23,.5,.016),(.23,.016,.026)])
def test_invalid_fluid_geometry(length,root,tip):
    with pytest.raises(ValueError):fluid_block_mesh(.3334,length,root,tip)
