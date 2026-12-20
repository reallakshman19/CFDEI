"""Actual native coarse exported interface, plus explicit mutation/analytic checks."""
from pathlib import Path
import numpy as np
import pytest
from app.services.coupling_face_work import reconstruct_faces, face_centres, geometric_face_work
from app.services.coupling_observations import _frames

ROOT=Path(__file__).parent/'fixtures'/'native_interface'

def native():
    return (_frames(ROOT,'Fluid-Force-Fluid',tuple('Force'+a for a in 'XYZ')),
            _frames(ROOT,'Fluid-Displacement-Fluid',tuple('Displacement'+a for a in 'XYZ')))

def test_actual_manifold_and_centroids():
    f,d=native(); faces,q=reconstruct_faces(d[0][0],f[0][0]);assert faces.shape==(144,4)
    assert q['nodes']==153 and q['root_edges']==16 and q['max_reference_centroid_error_m']<1e-7
    assert np.max(np.linalg.norm(face_centres(d[0][0][faces])-f[0][0],axis=1))<1e-7

def test_actual_native_two_windows():
    f,d=native();r=geometric_face_work(f,d);assert r['windows']==1 and np.isfinite(r['fluid_face_work_j']) and r['status']=='RECONSTRUCTED'

@pytest.mark.parametrize('mutation',['missing-face','duplicate-face','moved-centre','duplicate-point','missing-window','drift'])
def test_native_mutations(mutation):
    f,d=native();fp,fv=f[0];pp,pv=d[0]
    if mutation=='missing-face':f[0]=(fp[:-1],fv[:-1])
    elif mutation=='duplicate-face':f[0]=(np.concatenate([fp,fp[:1]]),np.concatenate([fv,fv[:1]]))
    elif mutation=='moved-centre':q=fp.copy();q[0,0]+=.01;f[0]=(q,fv)
    elif mutation=='duplicate-point':q=pp.copy();q[1]=q[0];d[0]=(q,pv)
    elif mutation=='missing-window':del d[1]
    elif mutation=='drift':q=d[1][0].copy();q[0,0]+=.001;d[1]=(q,d[1][1])
    with pytest.raises(ValueError):geometric_face_work(f,d)

def test_translation_analytic_oracle_native_load():
    f,d=native();p,load=f[1];q,orig=d[0];delta=np.array([1e-6,-2e-6,3e-6]);f[0]=(p,load);f[1]=(p,load);d[0]=(q,np.zeros_like(orig));d[1]=(q,np.tile(delta,(len(q),1)))
    expected=load.sum(axis=0)@delta
    assert geometric_face_work(f,d)['fluid_face_work_j']==pytest.approx(expected,rel=1e-8,abs=1e-12)
