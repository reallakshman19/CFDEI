"""Analytical closed fluid-volume CAD fixtures; native solver gives real outputs."""
import math
import struct
import numpy as np


def spool_surface(kind):
    radius=.04
    # Planar centreline with tangent cross-frames; circular facet resolution 32.
    if kind=="straight":
        stations=[((x,0.,0.),(0.,1.,0.)) for x in (0.,.12,.24,.36)]
    else:
        r=.12
        stations=[((-.16,0.,0.),(0.,1.,0.)),((0.,0.,0.),(0.,1.,0.))]
        for i in range(1,13):
            theta=math.pi*i/24
            stations.append(((r*math.sin(theta),r*(1-math.cos(theta)),0.),(-math.sin(theta),math.cos(theta),0.)))
        stations.append(((r,r+.18,0.),(-1.,0.,0.)))
    n=32
    rings=[[tuple(np.asarray(center)+radius*(np.asarray(a)*math.cos(2*math.pi*j/n)+np.array([0.,0.,1.])*math.sin(2*math.pi*j/n)))
            for j in range(n)] for center,a in stations]
    facets=[]
    for i in range(len(rings)-1):
        region="elbow" if kind=="multi" and 0<i<len(rings)-2 else "pipe"
        for j in range(n):
            k=(j+1)%n
            a,b,c,d=rings[i][j],rings[i][k],rings[i+1][k],rings[i+1][j]
            facets.extend(((region,(a,b,c)),(region,(a,c,d))))
    for name,ring,center,reverse in (("inlet",rings[0],stations[0][0],True),
                                     ("outlet",rings[-1],stations[-1][0],False)):
        for j in range(n):
            a,b=ring[j],ring[(j+1)%n]
            facets.append((name,(center,b,a) if reverse else (center,a,b)))
    return facets


def encode(facets,binary=False):
    if binary:
        result=bytearray(b"solid binary ambiguity fixture".ljust(80,b" "))+struct.pack("<I",len(facets))
        for _,t in facets:
            result+=struct.pack("<12fH",0.,0.,0.,*(x for p in t for x in p),0)
        return bytes(result)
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


def fixture(kind):
    # Binary straight, ASCII bent, ASCII multi-wall bent are separate physical
    # volumes/regions, not tests using invented force histories.
    source="straight" if kind=="binary" else kind
    raw=encode(spool_surface(source),binary=kind=="binary")
    cfg=dict(location_in_mesh=[.18,0.,0.] if kind=="binary" else [-.08,0.,0.],
             inlet_region="inlet",outlet_region="outlet",cells_per_diameter=8,
             refinement_level=1,n_prism_layers=0,first_layer_thickness_m=.0005,expansion_ratio=1.2)
    if kind=="binary":
        cfg.update(inlet_plane=dict(point=[0.,0.,0.],normal=[-1.,0.,0.]),
                   outlet_plane=dict(point=[.36,0.,0.],normal=[1.,0.,0.]))
    return raw,cfg
