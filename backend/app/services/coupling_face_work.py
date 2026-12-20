"""Reconstruct native interface quadrilateral face motion from reference exports.

Only the conforming thermowell wall topology is supported. The CSV exports
have printed coordinates, not connectivity; require unique centroid matches,
complete manifold disk topology and root boundary before computing work.
The resulting geometric estimate is not an independently measured FV face
work or proof of solver energy conservation.
"""
from collections import Counter
from itertools import combinations
import numpy as np


def face_centres(quads):
    """Area-weighted polygon centroid using triangles around arithmetic mean."""
    mid=quads.mean(axis=1,keepdims=True)
    other=np.roll(quads,-1,axis=1)
    area=np.linalg.norm(np.cross(quads-mid,other-mid),axis=2)
    total=area.sum(axis=1)
    if np.any(total<=0) or not np.isfinite(total).all():
        raise ValueError("Degenerate interface face")
    return ((quads+other+mid)*area[:,:,None]).sum(axis=1)/(3*total[:,None])


def ordered_quad(points,ids):
    pts=points[list(ids)]; centre=pts.mean(axis=0)
    _,_,basis=np.linalg.svd(pts-centre)
    xy=(pts-centre)@basis[:2].T
    order=np.argsort(np.arctan2(xy[:,1],xy[:,0]))
    idx=np.asarray(ids)[order]
    q=points[idx]
    # A quadrilateral must be convex in its best-fit plane, not self-overlap.
    xy=xy[order];v=np.roll(xy,-1,axis=0)-xy
    cross=v[:,0]*np.roll(v,-1,axis=0)[:,1]-v[:,1]*np.roll(v,-1,axis=0)[:,0]
    if not (np.all(cross>0) or np.all(cross<0)):
        raise ValueError("Nonconvex candidate face")
    return idx,face_centres(q[None,:,:])[0]


def reconstruct_faces(points,centres):
    points=np.asarray(points);centres=np.asarray(centres)
    if points.ndim!=2 or centres.ndim!=2 or points.shape[1]!=3 or centres.shape[1]!=3 or len(points)<4 or not len(centres):
        raise ValueError("Invalid native interface coordinates")
    if not np.isfinite(points).all() or not np.isfinite(centres).all() or len(np.unique(points,axis=0))!=len(points) or len(np.unique(centres,axis=0))!=len(centres):
        raise ValueError("Nonfinite or duplicate interface coordinates")
    # Native CSV precision is six significant digits. Use a coordinate-scoped
    # tolerance (not a force/energy tolerance) and never loosen to fit a result.
    tolerance=max(1e-10,5e-6*float(np.abs(points).max()))
    members=[]; errors=[]
    for c in centres:
        nearest=np.argsort(np.linalg.norm(points-c,axis=1))[:8]
        try:
            idx,pred=ordered_quad(points,nearest[:4]);err=float(np.linalg.norm(pred-c))
        except ValueError:err=float('inf')
        if err>tolerance:
            candidates=[]
            for ids in combinations(nearest,4):
                try:
                    ii,pp=ordered_quad(points,ids)
                    e=float(np.linalg.norm(pp-c))
                    if e<=tolerance:candidates.append((ii,e))
                except ValueError:continue
            if len(candidates)!=1:raise ValueError("No unique geometrically matching interface face")
            idx,err=candidates[0]
        members.append(idx);errors.append(err)
    faces=np.asarray(members);unique={tuple(sorted(x)) for x in faces}
    if len(unique)!=len(faces) or len(np.unique(faces))!=len(points):raise ValueError("Duplicate face or unused interface point")
    edges=Counter(tuple(sorted((int(a),int(b)))) for ids in faces for a,b in zip(ids,np.roll(ids,-1)))
    adj=[set() for _ in points]
    for a,b in edges:adj[a].add(b);adj[b].add(a)
    todo=[0];seen={0}
    while todo:
        for k in adj[todo.pop()]-seen:seen.add(k);todo.append(k)
    boundary=[edge for edge,count in edges.items() if count==1]
    root=float(points[:,2].min());root_nodes={i for i,p in enumerate(points) if abs(p[2]-root)<=tolerance}
    degree=Counter(k for edge in boundary for k in edge)
    if (len(seen)!=len(points) or len(points)-len(edges)+len(faces)!=1 or any(c not in (1,2) for c in edges.values())
        or set(degree)!=root_nodes or any(v!=2 for v in degree.values())):
        raise ValueError("Recovered interface is not one conforming disk with root-ring boundary")
    return faces,dict(faces=len(faces),nodes=len(points),root_edges=len(boundary),max_reference_centroid_error_m=max(errors),coordinate_tolerance_m=tolerance)


def geometric_face_work(force_frames, displacement_frames):
    common=sorted(force_frames)
    if len(common)<2 or common!=list(range(common[-1]+1)) or set(common)!=set(displacement_frames):
        raise ValueError("Missing native fluid displacement or force windows")
    fp,f0=force_frames[0];dp,d0=displacement_frames[0]
    faces,meta=reconstruct_faces(dp,fp)
    previous_force=f0;previous_centres=face_centres((dp+d0)[faces]);work=0.;absolute_increment_work=0.;history=[]
    for i in common[1:]:
        p,f=force_frames[i];q,d=displacement_frames[i]
        if not np.array_equal(p,fp) or not np.array_equal(q,dp):raise ValueError("Fluid native reference coordinates changed")
        if not np.isfinite(f).all() or not np.isfinite(d).all():raise ValueError("Nonfinite native fluid state")
        current=face_centres((dp+d)[faces]);increments=np.sum(.5*(previous_force+f)*(current-previous_centres),axis=1)
        work+=float(increments.sum());absolute_increment_work+=float(np.abs(increments).sum())
        history.append(dict(window=i,cumulative_fluid_face_work_j=work))
        previous_force=f;previous_centres=current
    return dict(status="RECONSTRUCTED",fluid_face_work_j=work,absolute_increment_work_j=absolute_increment_work,
        topology=meta,windows=len(common)-1,observations=history,
        basis="Native fluid nodal displacement; recovered quadrilateral area centroids; trapezoidal mapped face loads. Not direct native face-motion work.")
