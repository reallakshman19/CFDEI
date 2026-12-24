"""Compare actual native FV centroid work, exported nodal work and solid work.
Separate checks: raw FV force, actual nodal force, actual nodal motion and independent solid motion.
"""
import json
import sys
from pathlib import Path
import numpy as np
from app.services.coupling_observations import _frames,accepted_force_history
from app.services.direct_face_work import direct_face_work
from scripts.ir03_e4.work_audit import moment_and_work,reconcile_native_centres

def audit(case):
    fluid,solid=case/'Fluid',case/'Solid'
    history=accepted_force_history(fluid,solid)
    path=fluid/'native-face-centres'
    forcecols=tuple('Force'+c for c in 'XYZ');displcols=tuple('Displacement'+c for c in 'XYZ')
    raw=_frames(path,'Fluid-FaceCentres',forcecols)
    positions=_frames(path,'Fluid-FaceCentres',tuple('Current'+c for c in 'XYZ'))
    fn=_frames(fluid/'precice-exports','Fluid-Force-Fluid',forcecols)
    un=_frames(fluid/'precice-exports','Fluid-Displacement-Fluid',displcols)
    ss=_frames(solid/'precice-exports','Solid-Mesh-Solid',forcecols+displcols)
    expected=set(range(len(history)))
    if any(set(f)!=expected for f in (raw,positions,fn,un,ss)):raise ValueError('Unequal native accepted histories')
    max_time_error=0.
    for k in sorted(expected):
        name='Fluid-FaceCentres.init.csv' if k==0 else f'Fluid-FaceCentres.dt{k}.csv'
        a=np.atleast_1d(np.genfromtxt(path/name,delimiter=';',names=True))
        error=float(np.max(np.abs(a['NativeTime']-history[k,0])))
        if error>max(1e-10,abs(history[k,0])*1e-7) or not np.all(a['Window']==k):raise ValueError('Wrong accepted time/window')
        max_time_error=max(max_time_error,error)
    p,_=reconcile_native_centres(fn,un)
    # reconcile_native_centres supplies actual corresponding values (displacements here)
    fluid_nodes={k:(r,np.column_stack((f,p[k][1]))) for k,(r,f) in fn.items()}
    direct=direct_face_work(raw,positions)
    nodes=moment_and_work(raw,fluid_nodes);solidwork=moment_and_work(raw,ss)
    fwork=direct['fluid_face_work_j'];nwork=nodes['solid_work_j'];swork=solidwork['solid_work_j']
    def mismatch(a,b):
        scale=max(abs(a),abs(b))
        return abs(a-b)/scale if scale>1e-14 else None
    compared=mismatch(fwork,swork)
    nodecomp=mismatch(nwork,swork)
    max_raw_net=0.;max_moment_centred=0.
    origin=raw[0][0].mean(axis=0)
    for k,(r,f) in raw.items():
        rs,s=ss[k]
        net=np.linalg.norm(f.sum(axis=0)-history[k,1:])
        max_raw_net=max(max_raw_net,float(net/max(np.linalg.norm(f,axis=1).sum(),1e-30)))
        ms=np.cross(rs-origin,s[:,:3]).sum(axis=0);mf=np.cross(r-origin,f).sum(axis=0)
        denom=np.sum(np.linalg.norm(r-origin,axis=1)*np.linalg.norm(f,axis=1))
        max_moment_centred=max(max_moment_centred,float(np.linalg.norm(ms-mf)/max(denom,1e-30)))
    resolved=min(abs(fwork),abs(nwork),abs(swork))>1e-14 and max_raw_net<=1e-3
    within=resolved and compared<=.01 and nodecomp<=.01 and max_moment_centred<=.01
    return dict(status='CANDIDATE_WITHIN_1_PERCENT' if within else 'CANDIDATE_OUTSIDE_OR_UNRESOLVED',engineering_qualified=False,accepted_windows=len(expected)-1,max_native_time_error_s=max_time_error,
        fluid_FV_work_j=fwork,fluid_nodal_work_j=nwork,solid_work_j=swork,
        direct_work_relative=compared,nodal_work_relative=nodecomp,raw_force_vs_accepted_relative=max_raw_net,
        moment_residual_relative_centered=max_moment_centred,reference_origin_m=origin.tolist(),
        fluid_direct=direct,fluid_nodal=nodes,solid=solidwork,
        scope='Native accepted raw face loads and FV centroid motion versus actual fluid nodal and solid nodal work; not internal energy or wet-mode qualification')
if __name__=='__main__':
    case=Path(sys.argv[1]);report=audit(case)
    (case/'candidate_work_evidence.json').write_text(json.dumps(report,indent=2))
    print(json.dumps({k:v for k,v in report.items() if k not in ('fluid_direct','fluid_nodal','solid')}))
