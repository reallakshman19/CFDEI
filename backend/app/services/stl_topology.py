"""Prepare a closed, oriented fluid-volume STL with explicit port ownership."""
from collections import Counter
import math
import numpy as np

from app.services.stl_inspector import inspect_stl_bytes


def interior_winding(tri,loc,scale):
    v=tri-loc
    a,b,c=v.transpose(1,0,2)
    na,nb,nc=(np.linalg.norm(x,axis=1) for x in (a,b,c))
    if min(na.min(),nb.min(),nc.min())<1e-9*scale:
        raise ValueError("location_in_mesh lies on a surface vertex")
    numerator=np.einsum("ij,ij->i",a,np.cross(b,c))
    denom=na*nb*nc+np.einsum("ij,ij->i",a,b)*nc+np.einsum("ij,ij->i",b,c)*na+np.einsum("ij,ij->i",c,a)*nb
    winding=float(np.arctan2(numerator,denom).sum()/(2*math.pi))
    return winding


def prepare_fluid_stl(raw: bytes, cfg: dict):
    triangles, regions = [], []
    def collect(region, vertices):
        regions.append(region)
        triangles.append(vertices)
    qa = inspect_stl_bytes(raw,collect=collect)
    tri=np.asarray(triangles,dtype=float)
    origin=np.asarray(qa["centroid"])
    scale=float(np.max(np.asarray(qa["bbox_max"])-qa["bbox_min"]))
    if scale <= 0 or min(np.ptp(tri.reshape(-1,3),axis=0)) <= 0:
        raise ValueError("STL fluid volume must be three-dimensional")
    # Exact shared coordinates are required, not guessed welding across thin walls.
    edges=Counter()
    owners={}
    for index,(a,b,c) in enumerate(triangles):
        for x,y in ((a,b),(b,c),(c,a)):
            edge=(tuple(x),tuple(y))
            edges[edge] += 1
            owners[edge]=index
    if any(n!=1 or edges[y,x]!=1 for (x,y),n in edges.items()):
        raise ValueError("STL is not a closed consistently oriented two-manifold surface")
    adjacency=[[] for _ in triangles]
    for (x,y),owner in owners.items():
        adjacency[owner].append(owners[y,x])
    reachable={0};stack=[0]
    while stack:
        for neighbor in adjacency[stack.pop()]:
            if neighbor not in reachable:
                reachable.add(neighbor);stack.append(neighbor)
    if len(reachable)!=len(triangles):
        raise ValueError("STL has disconnected closed surfaces; supply one connected fluid volume")
    local=tri-origin
    volume=float(np.einsum("ij,ij->i",local[:,0],np.cross(local[:,1],local[:,2])).sum()/6)
    if volume <= 1e-12*scale**3:
        raise ValueError("STL must enclose positive outward-oriented fluid volume")
    loc=np.asarray(cfg.get("location_in_mesh"),dtype=float)
    if loc.shape!=(3,) or not np.isfinite(loc).all():
        raise ValueError("Supply an explicit interior location_in_mesh")
    winding=interior_winding(tri,loc,scale)
    if abs(winding-1)>1e-5:
        raise ValueError("location_in_mesh is outside the closed fluid volume")
    normals=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0])
    labels=np.array(regions,dtype=object)
    if qa["format"]=="binary":
        # Binary STL carries no reliable named port regions. The caller must
        # supply the two physical planes (point + outward normal).
        masks=[]
        for name in ("inlet","outlet"):
            plane=cfg.get(name+"_plane")
            if not plane:
                raise ValueError("Binary STL requires explicit inlet and outlet planes")
            point=np.asarray(plane["point"],dtype=float)
            normal=np.asarray(plane["normal"],dtype=float)
            norm=np.linalg.norm(normal)
            if point.shape!=(3,) or normal.shape!=(3,) or not np.isfinite(point).all() or not np.isfinite(norm) or norm<=0:
                raise ValueError("Invalid port plane")
            normal=normal/norm
            on_plane=np.max(np.abs((tri-point)@normal),axis=1) <= scale*1e-6
            masks.append(on_plane & ((normals@normal)>0))
        inlet,outlet=masks
    else:
        inlet=labels==cfg.get("inlet_region","inlet")
        outlet=labels==cfg.get("outlet_region","outlet")
    if not inlet.any() or not outlet.any() or np.any(inlet&outlet):
        raise ValueError("Distinct non-empty inlet and outlet cap regions are required")
    def port(mask):
        ns=normals[mask]
        total=ns.sum(axis=0)
        direction=total/np.linalg.norm(total)
        if not np.isfinite(direction).all() or np.min(ns@direction/np.linalg.norm(ns,axis=1))<.999:
            raise ValueError("Each port must be a planar consistently oriented cap")
        points=tri[mask].reshape(-1,3)
        if np.ptp((points-points[0])@direction)>scale*1e-6:
            raise ValueError("Port region contains multiple planes")
        return dict(outward_normal=direction.tolist(),area_m2=float(np.linalg.norm(total)/2))
    ports={"inlet":port(inlet),"outlet":port(outlet)}
    wall=~(inlet|outlet)
    if not wall.any():
        raise ValueError("STL must include a wall surface")
    names=sorted(set(labels[wall]))
    mapping={name:f"wall_{i}" for i,name in enumerate(names)}
    canonical=np.array([mapping.get(r,"") for r in labels],dtype=object)
    canonical[inlet]="inlet"
    canonical[outlet]="outlet"
    groups=["inlet","outlet",*mapping.values()]
    lines=[]
    for name in groups:
        lines.append("solid "+name)
        for points,normal in zip(tri[canonical==name],normals[canonical==name]):
            normal=normal/np.linalg.norm(normal)
            lines.append("facet normal "+" ".join(format(x,".17g") for x in normal))
            lines.append("outer loop")
            for point in points:
                lines.append("vertex "+" ".join(format(x,".17g") for x in point))
            lines.extend(("endloop","endfacet"))
        lines.append("endsolid "+name)
    qa.update(volume_m3=volume,closed_oriented=True,interior_winding=winding,
              ports=ports,wall_region_mapping=mapping,patch_names=groups)
    return ("\n".join(lines)+"\n").encode("ascii"),qa
