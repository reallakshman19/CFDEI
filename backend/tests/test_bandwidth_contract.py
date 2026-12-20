"""Analytic falsifiers for observed native versus filtered bandwidth reporting."""
import math
import numpy as np
import pytest
from app.services.signal_history import native_window_rms,resample_histories
from app.services.post_processor import rotation_matrix_xyz


def ramp():
    t=np.array([0.,.1,.7,1.4,2.])
    return np.column_stack((t,4*t+100,0*t,-2*t))


def test_native_irregular_ramp_analytic():
    # Exact piecewise linear integration, not unweighted sample standard deviation.
    assert native_window_rms(ramp(),0.,2.)==pytest.approx([8/math.sqrt(12),0,4/math.sqrt(12)])


def test_native_window_clipped_endpoints():
    assert native_window_rms(ramp(),.2,1.2)==pytest.approx([4/math.sqrt(12),0,2/math.sqrt(12)])


def test_native_rotation_before_rms():
    assert native_window_rms(ramp(),0.,2.,rotation_matrix_xyz(0,0,90))==pytest.approx([0,8/math.sqrt(12),4/math.sqrt(12)],abs=1e-12)


def test_pressure_datum_stability():
    raw=ramp()[:,:2].copy();raw[:,1]+=1e8
    assert native_window_rms(raw,.2,1.2)==pytest.approx([4/math.sqrt(12)],abs=1e-7)


def test_zero_native_variance():
    a=ramp();a[:,1:]=37
    assert native_window_rms(a,0,2).tolist()==[0,0,0]


@pytest.mark.parametrize("start,end",[(-.1,1.),(.1,2.1),(1.,1.)])
def test_native_no_extrapolated_window(start,end):
    with pytest.raises(ValueError,match="outside"):
        native_window_rms(ramp(),start,end)


def test_bandwidth_changes_not_native_window():
    t=np.linspace(0,2,4001)
    raw=np.column_stack((t,3*np.sin(2*np.pi*20*t)+7*np.sin(2*np.pi*160*t)))
    results=[]
    for fs,cutoff in ((100,35),(500,200)):
        tt,[(_,fluct,_)]=resample_histories([raw],.5,fs,cutoff)
        results.append((np.std(fluct[:,0]),native_window_rms(raw,tt[0],tt[-1])[0]))
    # Independent zero-phase Butterworth gain, using the bilinear-transform
    # prewarped frequency ratio for each tone. Finite-window edge effects
    # and native interpolation permit a small deviation.
    def expected(cutoff):
        gains=[1/(1+(math.tan(math.pi*f/2000)/math.tan(math.pi*cutoff/2000))**8) for f in (20,160)]
        return math.hypot(3*gains[0],7*gains[1])/math.sqrt(2)
    assert results[0][0]==pytest.approx(expected(35),rel=.03)
    assert results[1][0]==pytest.approx(expected(200),rel=.04)
    assert results[0][1]==pytest.approx(results[1][1],rel=1e-10)
