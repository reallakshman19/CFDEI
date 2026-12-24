"""Diagnostic contract tests; no substitute for native acceptance."""
import numpy as np
from uniform_annulus import meshes, deck, parse_nodes
from work_audit import reconcile_native_centres,moment_and_work
from app.services.direct_face_work import direct_face_work
for level in ('coarse','medium','fine'):
    nodes,els,w,fix,meta=meshes(level);md,sd,_,_,_=deck(level)
    assert '*FREQUENCY' in md and '*STATIC' in sd and len(set(fix))==len(fix)
    assert len(els)==meta['element_count'] and abs(meta['resultant_force_n']+50)<1e-10
ref=np.array([[0.,0.,0.],[0.,1.,0.]])
force={0:(ref,np.array([[1.,0.,0.],[2.,0.,0.]])),1:(ref,np.array([[1.,0.,0.],[2.,0.,0.]]))}
# Reversed native row order with sub-micron reference reporting precision.
r=ref[::-1]+1e-9
p={0:(r,r.copy()),1:(r,r+np.array([.2,0,0]))}
matched,ident=reconcile_native_centres(force,p);actual=direct_face_work(force,matched);assert abs(actual['fluid_face_work_j']-.6)<1e-12 and ident['max_reference_quantization_m']<2e-9
try:reconcile_native_centres(force,{0:(r+.01,r),1:(r+.01,r)})
except ValueError:pass
else:raise AssertionError('Far position references accepted')
sol={0:(ref,np.column_stack((force[0][1],np.zeros((2,3))))),1:(ref,np.column_stack((force[1][1],np.tile([.2,0,0],(2,1)))))}
s=moment_and_work(force,sol);assert abs(s['solid_work_j']-.6)<1e-12 and s['max_reference_moment_residual_nm']==0
# Same total force but wrongly redistributed: nonzero moment and work error.
sol2={0:(ref,np.column_stack((force[0][1][::-1],np.zeros((2,3))))),1:(ref,np.column_stack((force[1][1][::-1],np.array([[.1,0,0],[.4,0,0]]))))}
s2=moment_and_work(force,sol2);assert s2['max_force_residual_n']==0 and s2['max_reference_moment_residual_nm']==1
print('IR03-E4 geometry and force/moment/work contracts PASS; no native execution')
