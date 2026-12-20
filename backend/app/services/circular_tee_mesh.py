"""Analytic intersecting cylindrical fluid volume, sharp saddle junction.

The two cylinder meshes share the same saddle vertices, not an overlapping STL.
The branch length is measured from the main crown to dead end, matching the
square surrogate's face-to-cap convention; polygonal circle areas are reported.
"""
import math
from pathlib import Path

from jinja2 import Environment,FileSystemLoader
from app.services.stl_topology import prepare_fluid_stl
from app.services.snappy_seed import resolve_mesh_seed


def encode(facets):
    lines=[]
    for region in sorted({r for r,_ in facets}):
        lines.append("solid "+region)
        for r,t in facets:
            if r!=region:continue
            lines.extend(("facet normal 0 0 0","outer loop"))
            lines.extend("vertex "+" ".join(format(x,".17g") for x in point) for point in t)
            lines.extend(("endloop","endfacet"))
        lines.append("endsolid "+region)
    return ("\n".join(lines)+"\n").encode()


def circular_surface(main_d,branch_d,length,segments=32):
    if not 0<branch_d<main_d or length<=0 or segments<16 or segments%4:
        raise ValueError("Invalid circular tee dimensions or tessellation")
    R,r=main_d/2,branch_d/2
    xmin,xmax=-4*main_d,8*main_d
    def pt(x,y,z):return tuple(round(v,14) for v in (x,y,z))
    def yz(z):return math.sqrt(max(0,R*R-z*z)),z
    zvals=sorted(set(round(r*math.sin(2*math.pi*i/segments),14) for i in range(segments)))
    a=math.asin(r/R)
    # Circumferential sections: use identical saddle points at endpoints.
    stations=[(yz(z),math.sqrt(max(0,r*r-z*z))) for z in zvals]
    stations[0]=(yz(-r),0.);stations[-1]=(yz(r),0.)
    for i in range(1,segments):
        q=a+(2*math.pi-2*a)*i/segments
        stations.append(((R*math.cos(q),R*math.sin(q)),0.))
    facets=[]
    def tri(region,p,q,s):
        if len({p,q,s})==3:facets.append((region,(p,q,s)))
    for i,((y,z),w) in enumerate(stations):
        (Y,Z),W=stations[(i+1)%len(stations)]
        # d(theta) x d(x) points outward from main cylinder.
        for l,h,L,H in ((xmin,-w,xmin,-W),(w,xmax,W,xmax)):
            p,q,s,t=pt(l,y,z),pt(L,Y,Z),pt(H,Y,Z),pt(h,y,z)
            tri("tee_junction_wall",p,q,s);tri("tee_junction_wall",p,s,t)
        tri("inlet",pt(xmin,0,0),pt(xmin,Y,Z),pt(xmin,y,z))
        tri("outlet",pt(xmax,0,0),pt(xmax,y,z),pt(xmax,Y,Z))
    root=[];cap=[]
    for i in range(segments):
        phi=2*math.pi*i/segments
        z=round(r*math.sin(phi),14)
        w=math.sqrt(max(0,r*r-z*z)) if i not in (segments//4,3*segments//4) else 0.
        x=math.copysign(w,math.cos(phi))
        y,_=yz(z)
        root.append(pt(x,y,z));cap.append(pt(x,R+length,z))
    for i,p in enumerate(root):
        j=(i+1)%segments
        tri("tee_junction_wall",p,cap[i],cap[j]);tri("tee_junction_wall",p,cap[j],root[j])
        tri("deadleg_cap",pt(0,R+length,0),cap[j],cap[i])
    return facets


def build_circular_mesh(case,spec,cells_per_diameter=8):
    d=spec["pipe_id_m"];dl=spec["dead_leg_spec"];r=d/2
    length=dl["branch_length_m"]; branch=dl["branch_id_m"]
    raw=encode(circular_surface(d,branch,length))
    # Reuse rigorous production orientation, connectivity, winding and cap tests.
    requested=[-5*d/6,0.,0.]
    canonical,qa=prepare_fluid_stl(raw,dict(location_in_mesh=requested,inlet_region="inlet",outlet_region="outlet"))
    # Preserve actual region labels for the compressible tee BCs.
    target=case/"constant/triSurface";target.mkdir(exist_ok=True)
    (target/"spool_surface.stl").write_bytes(raw)
    pad=d*.15;lo=[v-pad for v in qa["bbox_min"]];hi=[v+pad for v in qa["bbox_max"]]
    n=[math.ceil((b-a)*cells_per_diameter/d) for a,b in zip(lo,hi)]
    env=Environment(loader=FileSystemLoader(str(Path(__file__).resolve().parents[1]/"templates/snappy")),trim_blocks=True,lstrip_blocks=True)
    loc=resolve_mesh_seed(canonical,requested,lo,hi,n)
    ctx=dict(stl_name="spool_surface.stl",bmin=lo,bmax=hi,counts=n,loc=loc,
             level=1,n_layers=0,first_layer=.0005,expansion=1.2,
             patches=["inlet","outlet","tee_junction_wall","deadleg_cap"],
             wall_regex="tee_junction_wall|deadleg_cap")
    for template,name in (("bg_blockMeshDict","blockMeshDict"),("snappyHexMeshDict","snappyHexMeshDict")):
        (case/"system"/name).write_text(env.get_template(template+".j2").render(**ctx))
    return dict(geometry="circular_intersecting_cylinders",main_id_m=d,branch_id_m=branch,
                branch_length_from_crown_m=length,stl_qa=qa,background_counts=n,
                cap_probe_xyz=[0.,r+length*.99,0.],requested_location_in_mesh=requested,
                effective_location_in_mesh=loc,cells_per_diameter=cells_per_diameter)
