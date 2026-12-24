"""Independent accepted-window native position and work comparison, no plant qualification."""
import json
from pathlib import Path
import re
import numpy as np
from scipy.spatial import cKDTree
from app.services.coupling_observations import _frames,accepted_force_history
from app.services.direct_face_work import direct_face_work


def reconcile_native_centres(force_frames, positions, relative_gap_fraction=.001, absolute_limit=1e-6):
    """Explicit reference-coordinate quantization reconciliation with strict unique bijection."""
    if set(force_frames)!=set(positions) or len(force_frames)<2:raise ValueError('Mismatched accepted windows')
    ref=force_frames[0][0];native=positions[0][0]
    if len(ref)!=len(native) or len(ref)<2:raise ValueError('Mismatched face counts')
    spacing=float(cKDTree(ref).query(ref,k=2)[0][:,1].min());limit=min(absolute_limit,relative_gap_fraction*spacing)
    dist,ids=cKDTree(native).query(ref,k=1)
    if len(set(ids))!=len(ref) or float(dist.max())>limit:raise ValueError('Nonunique or non-equivalent force/native face identity')
    out={}
    for k in sorted(force_frames):
        fr,_=force_frames[k];nr,x=positions[k]
        if not np.array_equal(fr,ref) or not np.array_equal(nr,native):raise ValueError('Changed reference face identity between accepted windows')
        out[k]=(ref,x[ids])
    return out,dict(face_count=len(ref),minimum_force_face_spacing_m=spacing,coordinate_limit_m=limit,max_reference_quantization_m=float(dist.max()))


def moment_and_work(force_frames,solid_frames):
    if set(force_frames)!=set(solid_frames):raise ValueError('Unequal accepted solid and fluid windows')
    ref_s=solid_frames[0][0];ref_f=force_frames[0][0];previous=None;solid_work=0.;solid_absolute_work=0.;max_moment=0.;max_force=0.;max_relative_moment=0.
    rows=[]
    for k in sorted(force_frames):
        rf,f=force_frames[k];rs,s=solid_frames[k];fs=s[:,:3];u=s[:,3:]
        if not np.array_equal(rf,ref_f) or not np.array_equal(rs,ref_s):raise ValueError('Reference interface coordinates changed')
        Ff=f.sum(axis=0);Fs=fs.sum(axis=0);Mf=np.cross(rf,f).sum(axis=0);Ms=np.cross(rs,fs).sum(axis=0)
        force_res=float(np.linalg.norm(Fs-Ff));moment_res=float(np.linalg.norm(Ms-Mf));denom=float((np.linalg.norm(f,axis=1)*np.linalg.norm(rf,axis=1)).sum())
        max_force=max(max_force,force_res);max_moment=max(max_moment,moment_res);max_relative_moment=max(max_relative_moment,moment_res/max(denom,1e-30))
        if previous is not None:
            pf,pu=previous;term=np.sum(.5*(pf+fs)*(u-pu),axis=1);solid_work+=float(term.sum());solid_absolute_work+=float(np.abs(term).sum())
        previous=fs,u
        rows.append(dict(window=k,fluid_force_n=Ff.tolist(),solid_force_n=Fs.tolist(),fluid_reference_moment_nm=Mf.tolist(),solid_reference_moment_nm=Ms.tolist(),force_residual_n=force_res,reference_moment_residual_nm=moment_res,solid_cumulative_work_j=solid_work))
    return dict(solid_work_j=solid_work,solid_absolute_increment_work_j=solid_absolute_work,max_force_residual_n=max_force,max_reference_moment_residual_nm=max_moment,max_reference_moment_residual_relative_to_sum_abs= max_relative_moment,reference_origin_m=[0,0,0],rows=rows)


def audit(case):
    fluid,solid=case/'Fluid',case/'Solid';load=accepted_force_history(fluid,solid)
    force=_frames(fluid/'precice-exports','Fluid-Force-Fluid',tuple('Force'+a for a in 'XYZ'))
    sol=_frames(solid/'precice-exports','Solid-Mesh-Solid',tuple('Force'+a for a in 'XYZ')+tuple('Displacement'+a for a in 'XYZ'))
    path=fluid/'native-face-centres';positions=_frames(path,'Fluid-FaceCentres',tuple('Current'+a for a in 'XYZ'))
    if set(force)!=set(range(len(load))) or set(positions)!=set(force):raise ValueError('Observer did not capture exactly the actual accepted-window history')
    max_time_difference=0.
    for p in sorted(path.glob('Fluid-FaceCentres.*.csv')):
        match=re.search(r'\.(init|dt(\d+))\.csv$',p.name)
        if not match:raise ValueError('Unexpected observer file')
        k=int(match[2] or 0);a=np.atleast_1d(np.genfromtxt(p,delimiter=';',names=True,dtype=float));ts=a['NativeTime'];ws=a['Window']
        if not len(ts) or not np.all(ws==k) or not np.all(ts==ts[0]) or not np.isfinite(ts).all():raise ValueError('Invalid native acceptance timestamp or window')
        d=abs(float(ts[0])-float(load[k,0]));max_time_difference=max(max_time_difference,d)
        if d>max(1e-10,abs(load[k,0])*1e-7):raise ValueError('Native observer timestamp does not match preCICE accepted window')
    matched,identity=reconcile_native_centres(force,positions);fw=direct_face_work(force,matched);sw=moment_and_work(force,sol)
    scale=max(abs(fw['fluid_face_work_j']),abs(sw['solid_work_j']));abs_scale=max(fw['absolute_increment_work_j'],sw['solid_absolute_increment_work_j']);diff=abs(fw['fluid_face_work_j']-sw['solid_work_j'])
    resolved=abs_scale>1e-14 and scale>max(1e-14,abs_scale*1e-4);rel=diff/scale if resolved else None
    return dict(status='DIRECT_WORK_COMPARISON_WITHIN_1_PERCENT' if rel is not None and rel<=.01 else 'DIRECT_WORK_COMPARISON_OUTSIDE_1_PERCENT' if rel is not None else 'INSUFFICIENT_NET_WORK',engineering_qualified=False,physical_energy_conservation_qualified=False,native_identity=identity,accepted_windows=len(load)-1,max_native_timestamp_difference_s=max_time_difference,direct_fluid=fw,solid=sw,signed_work_comparison_relative=rel,absolute_increment_normalized_residual=diff/abs_scale if abs_scale>0 else None,limit_relative=.01,scope='Native accepted-window force dot FV centroid motion versus nodal work; no internal fluid/solid energy balance or time convergence claim')

if __name__=='__main__':
    import sys
    case=Path(sys.argv[1]);out=case/'direct_work_evidence.json'
    try:report=audit(case)
    except (ValueError,OSError,KeyError,IndexError) as e:report=dict(status='UNRESOLVED',reason=str(e),engineering_qualified=False)
    out.write_text(json.dumps(report,indent=2));print(json.dumps({k:v for k,v in report.items() if k!='solid'}));
