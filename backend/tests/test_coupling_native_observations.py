"""Analytic integration identities and native-clock falsifiers (not solver benchmarks)."""
import numpy as np
import pytest
from app.services.direct_face_work import direct_face_work
from app.services.coupling_response import accepted_tip_response


def frames():
    ref=np.array([[0.,0.,0.],[1.,0.,0.]])
    f=np.array([[2.,0.,0.],[4.,0.,0.]])
    return {0:(ref,f),1:(ref,f)}, {0:(ref,ref.copy()),1:(ref,ref+np.array([.1,0,0]))}


def test_direct_constant_force_identity():
    f,p=frames()
    assert direct_face_work(f,p)["fluid_face_work_j"]==pytest.approx(.6)


def test_direct_missing_window():
    f,p=frames();p.pop(1)
    with pytest.raises(ValueError):direct_face_work(f,p)


def test_direct_wrong_face_identity():
    f,p=frames();p[1]=(p[1][0][::-1],p[1][1])
    with pytest.raises(ValueError):direct_face_work(f,p)


def test_direct_nonfinite():
    f,p=frames();p[1][1][0,0]=np.nan
    with pytest.raises(ValueError):direct_face_work(f,p)


def test_direct_zero_motion():
    f,p=frames();p[1]=(p[0][0],p[0][1].copy())
    assert direct_face_work(f,p)["fluid_face_work_j"]==0


def response(tmp_path,shift=0,nonuniform=False):
    t=np.arange(101)*.001
    if nonuniform:t[50]+=.0005
    force=np.column_stack((t,np.sin(2*np.pi*50*t),np.zeros((101,2))))
    tip=np.column_stack((t[1:]+shift,np.sin(2*np.pi*50*t[1:])*1e-5,np.zeros((100,2))))
    p=tmp_path/"tip_displacement.csv";np.savetxt(p,tip,delimiter=",",header="time_s,ux_m,uy_m,uz_m",comments="")
    return p,force


def test_response_analytic_frequency_is_not_mode(tmp_path):
    p,f=response(tmp_path);r=accepted_tip_response(p,f)
    assert r["axes"][0]["dominant_response_hz"]==pytest.approx(50)
    assert r["wet_modal_frequency_hz"] is None


def test_response_offset_clock(tmp_path):
    p,f=response(tmp_path,shift=.0002)
    with pytest.raises(ValueError):accepted_tip_response(p,f)


def test_response_nonuniform_clock(tmp_path):
    p,f=response(tmp_path,nonuniform=True)
    with pytest.raises(ValueError):accepted_tip_response(p,f)


def test_response_missing_file(tmp_path):
    with pytest.raises(OSError):accepted_tip_response(tmp_path/"missing.csv",np.zeros((5,4)))
