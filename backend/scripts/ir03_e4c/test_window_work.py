"""Falsify cancellation, near-zero and incomplete history; signed work alone is insufficient."""
import numpy as np
from scripts.ir03_e4c.audit_candidate import paired_work_residual,window_work
a=np.array([.0008,.0012]);b=np.array([.001,.001])
assert np.isclose(a.sum(),b.sum())
r=paired_work_residual(a,b)
assert np.isclose(r['relative'],.2) and r['max_increment_relative_to_peak']>.01
assert paired_work_residual([0.,0.],[0.,0.])['relative'] is None
assert paired_work_residual([1.,-1.],[1.,-1.])['relative']==0.
r=np.array([[0.,0.,0.]])
f={0:(r,np.array([[1.,0.,0.]])),1:(r,np.array([[3.,0.,0.]])),2:(r,np.array([[5.,0.,0.]]))}
x={0:(r,r),1:(r,np.array([[.1,0.,0.]])),2:(r,np.array([[.25,0.,0.]]))}
assert np.allclose(window_work(f,x),[.2,.6])
try:window_work(f,{0:x[0],2:x[2]});raise AssertionError('missing windows accepted')
except ValueError:pass
print('PASS: paired cancellation falsifier, zero work, signed reversal, trapezoidal closed control and missing data')
