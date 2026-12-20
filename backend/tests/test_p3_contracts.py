import math
from pathlib import Path

import numpy as np
import pytest

from app.services.deadleg_builder import generate_deadleg_block_mesh_dict
from app.services.openfoam_builder import generate_elbow_block_mesh_dict
from app.services.openfoam_runtime import mesh_receipt, solver_command
from app.services.signal_history import read_force, read_probe, read_restarts, resample_histories, spectrum
from app.services.post_processor import rotation_matrix_xyz


@pytest.mark.parametrize("radius",[1.,1.5,2.5])
def test_elbow_hex_orientation(radius):
    _, qa=generate_elbow_block_mesh_dict(.12,radius)
    assert qa["hex_blocks"]==15 and qa["min_jacobian_det"]>0


@pytest.mark.parametrize("edge",["sharp","chamfered"])
def test_conformal_tee_area_and_faces(edge):
    _,qa=generate_deadleg_block_mesh_dict(.12,.045,.35,junction_edge=edge,chamfer_radius_m=.007)
    assert qa["branch_area_m2"]==pytest.approx(math.pi*.045**2/4)
    assert sum(qa["boundary_block_faces"].values())+2*qa["internal_block_faces"]==6*qa["hex_blocks"]
    assert qa["boundary_block_faces"]["deadleg_cap"]==1


def test_native_force_and_wrong_total(tmp_path):
    p=tmp_path/"force.dat"
    p.write_text("# Time total pressure viscous\n0 (3 2 -1) (2 3 -2) (1 -1 1)\n1 (4 3 -1) (3 4 -2) (1 -1 1)\n")
    assert read_force(p)[0,1:].tolist()==[3,2,-1]
    p.write_text(p.read_text().replace("(3 2 -1)","(5 2 -1)"))
    with pytest.raises(ValueError,match="does not equal"):
        read_force(p)


def test_restart_precedence(tmp_path):
    for name,rows in [("0","0 1\n1 2\n2 3\n3 4\n"),("2","2 30\n2.5 35\n3 40\n")]:
        path=tmp_path/name/"p"
        path.parent.mkdir()
        path.write_text(rows)
    assert read_restarts(tmp_path,"p",read_probe).tolist()==[[0,1],[1,2],[2,30],[2.5,35],[3,40]]


def test_rotation_and_inverse():
    r=rotation_matrix_xyz(0,0,90)
    assert r@np.array([1,0,0])==pytest.approx([0,1,0],abs=1e-12)
    assert r.T@r==pytest.approx(np.eye(3),abs=1e-12)


def test_filter_psd_and_overlap():
    t=np.arange(0,8,.0005)
    signal=12+3*np.sin(2*np.pi*20*t)+15*np.sin(2*np.pi*180*t)
    a=np.column_stack((t,signal))
    target,[(mean,fluct,_),_]=resample_histories([a,a[2000:-2000]],.5,100,35)
    assert target[0]>=1 and target[-1]<=7
    assert mean[0]==pytest.approx(12,abs=.02)
    assert abs(fluct.mean())<1e-10
    _,_,m=spectrum(fluct[:,0],100)
    assert m["peak_freq_hz"]==pytest.approx(20,abs=.2)
    assert m["rms"]==pytest.approx(3/math.sqrt(2),rel=.03)
    assert m["integrated_psd"]==pytest.approx(4.5,rel=.04)


def test_unresolvable_sampling_fails():
    t=np.arange(0,1,.01)
    with pytest.raises(ValueError,match="exceeds supported"):
        resample_histories([np.column_stack((t,t))],0,200,60)


def test_mesh_receipt_and_serial():
    log="cells: 12\nMin volume = 0.01. Max volume = 1\nMesh non-orthogonality Max: 30 average: 10\nMesh OK."
    # Floating-point token in actual OpenFOAM output is followed by a period.
    log=log.replace("0.01.","0.01")
    assert mesh_receipt(log)["cells"]==12
    with pytest.raises(RuntimeError):
        mesh_receipt(log.replace("0.01","-0.01"))
    assert solver_command("pimpleFoam",Path("/case"),1)==["pimpleFoam","-case","/case"]
