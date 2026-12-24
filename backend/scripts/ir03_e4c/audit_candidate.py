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

def window_work(force_frames,position_frames):
    """Total trapezoidal interface work for each accepted time increment."""
    keys=sorted(force_frames)
    if keys!=list(range(len(keys))) or set(keys)!=set(position_frames) or len(keys)<2:
        raise ValueError("Unequal or incomplete accepted work histories")
    rr=force_frames[0][0]
    prior=None;out=[]
    for k in keys:
        r,f=force_frames[k];q,x=position_frames[k]
        if not np.array_equal(r,rr) or not np.array_equal(q,rr) or f.shape!=rr.shape or x.shape!=rr.shape or not np.isfinite(f).all() or not np.isfinite(x).all():
            raise ValueError("Invalid work frame identity or values")
        if prior is not None:
            fp,xp=prior
            out.append(float(np.sum(.5*(fp+f)*(x-xp))))
        prior=(f,x)
    return np.asarray(out)

def paired_work_residual(a,b):
    """Noncanceling window discrepancy, scaled by larger absolute sequence work."""
    a=np.asarray(a,dtype=float);b=np.asarray(b,dtype=float)
    if a.shape!=b.shape or a.ndim!=1 or not len(a) or not np.isfinite(a).all() or not np.isfinite(b).all():
        raise ValueError("Invalid paired work histories")
    scale=max(float(np.abs(a).sum()),float(np.abs(b).sum()))
    peak=max(float(np.abs(a).max()),float(np.abs(b).max()))
    return dict(relative=float(np.abs(a-b).sum())/scale if scale>1e-14 else None,
                max_increment_relative_to_peak=float(np.abs(a-b).max())/peak if peak>1e-14 else None,
                total_absolute_window_work_scale_j=scale,noncanceling_difference_j=float(np.abs(a-b).sum()),
                window_count=len(a))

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
    sf={k:(r,s[:,:3]) for k,(r,s) in ss.items()}
    su={k:(r,s[:,3:]) for k,(r,s) in ss.items()}
    wd=window_work(raw,positions)
    wn=window_work(fn,p)
    ws=window_work(sf,su)
    direct_paired=paired_work_residual(wd,ws)
    node_paired=paired_work_residual(wn,ws)
    max_raw_net=0.;max_raw_to_solid=0.;max_moment_centred=0.
    peak_raw_net=max(float(np.linalg.norm(f.sum(axis=0))) for r,f in raw.values())
    peak_raw_solid_difference=0.

    origin=raw[0][0].mean(axis=0)
    for k,(r,f) in raw.items():
        rs,s=ss[k]
        net=np.linalg.norm(f.sum(axis=0)-history[k,1:])
        max_raw_net=max(max_raw_net,float(net/max(np.linalg.norm(f,axis=1).sum(),1e-30)))
        raw_solid=float(np.linalg.norm(f.sum(axis=0)-s[:,:3].sum(axis=0)))
        max_raw_to_solid=max(max_raw_to_solid,raw_solid/max(np.linalg.norm(f,axis=1).sum(),1e-30))
        peak_raw_solid_difference=max(peak_raw_solid_difference,raw_solid)
        ms=np.cross(rs-origin,s[:,:3]).sum(axis=0);mf=np.cross(r-origin,f).sum(axis=0)
        denom=np.sum(np.linalg.norm(r-origin,axis=1)*np.linalg.norm(f,axis=1))
        max_moment_centred=max(max_moment_centred,float(np.linalg.norm(ms-mf)/max(denom,1e-30)))
    resolved=min(abs(fwork),abs(nwork),abs(swork))>1e-14 and max_raw_net<=1e-3
    raw_to_solid_peak=peak_raw_solid_difference/peak_raw_net if peak_raw_net>1e-12 else None
    strict_metrics=[compared,nodecomp,direct_paired['relative'],node_paired['relative'],
                   direct_paired['max_increment_relative_to_peak'],node_paired['max_increment_relative_to_peak'],
                   max_raw_to_solid,raw_to_solid_peak,max_moment_centred]
    within=resolved and all(m is not None and m<=.01 for m in strict_metrics)
    return dict(status='CANDIDATE_WITHIN_1_PERCENT' if within else 'CANDIDATE_OUTSIDE_OR_UNRESOLVED',engineering_qualified=False,accepted_windows=len(expected)-1,max_native_time_error_s=max_time_error,
        fluid_FV_work_j=fwork,fluid_nodal_work_j=nwork,solid_work_j=swork,
        direct_work_relative=compared,nodal_work_relative=nodecomp,raw_force_vs_accepted_relative=max_raw_net,
        noncanceling_direct_work=direct_paired,noncanceling_nodal_work=node_paired,
        raw_FV_to_solid_force_relative=max_raw_to_solid,raw_FV_to_solid_force_relative_to_peak=raw_to_solid_peak,
        moment_residual_relative_centered=max_moment_centred,reference_origin_m=origin.tolist(),
        fluid_direct=direct,fluid_nodal=nodes,solid=solidwork,
        scope='Native accepted raw face loads and FV centroid motion versus actual fluid nodal and solid nodal work; not internal energy or wet-mode qualification')
if __name__=='__main__':
    case=Path(sys.argv[1]);report=audit(case)
    (case/'candidate_work_strict_evidence.json').write_text(json.dumps(report,indent=2))
    print(json.dumps({k:v for k,v in report.items() if k not in ('fluid_direct','fluid_nodal','solid')}))
