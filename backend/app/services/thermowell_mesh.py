"""Conformal 3D tapered obstacle in an area-equivalent square crossflow channel.

Explicit surrogate: preserves header area and wetted insertion, not circular
pipe-wall confinement or fillet effects. Both mesh and solid use +Z insertion.
"""
import math
from collections import defaultdict


def fluid_block_mesh(pipe_d, length, root_od, tip_od, *, n_side=8,n_radial=12,n_axial=16,n_clear=5):
    half=math.sqrt(math.pi)*pipe_d/4
    height=2*half
    if not 0<tip_od<=root_od<2*half or not 0<length<height:
        raise ValueError("Thermowell must fit the area-equivalent channel with positive tip clearance")
    xmin,xmax=-4*pipe_d,8*pipe_d
    # Inner near-body circle, intermediate square and outer channel corners.
    # Split boxes along x with additional upstream/downstream straight blocks.
    # This avoids a single highly stretched radial block from the tip to far field.
    extent=half
    points=[]
    for z,diam in ((0.,root_od),(length,tip_od),(height,tip_od)):
        for i in range(4):
            angle=math.pi/4+i*math.pi/2
            points.append((diam/2*math.cos(angle),diam/2*math.sin(angle),z))
        points.extend(((extent,half,z),(-extent,half,z),(-extent,-half,z),(extent,-half,z)))
        points.extend(((xmin,-half,z),(xmin,half,z),(xmax,-half,z),(xmax,half,z)))
    blocks=[]
    faces=defaultdict(list)
    face_indexes=((0,4,7,3),(1,2,6,5),(0,1,5,4),(3,7,6,2),(0,3,2,1),(4,5,6,7))
    def add(ids,counts):
        blocks.append((ids,counts))
        for indices in face_indexes:
            face=tuple(ids[i] for i in indices)
            faces[tuple(sorted(face))].append(face)
    for k,nz in ((0,n_axial),(1,n_clear)):
        lo,hi=12*k,12*(k+1)
        for i in range(4):
            j=(i+1)%4
            add((lo+i,lo+4+i,lo+4+j,lo+j,hi+i,hi+4+i,hi+4+j,hi+j),
                (n_radial,n_side,nz))
        # Rectangular straight upstream/downstream extend the middle square.
        add(tuple(lo+i for i in (8,6,5,9))+tuple(hi+i for i in (8,6,5,9)),(4*n_side,n_side,nz))
        add(tuple(lo+i for i in (7,10,11,4))+tuple(hi+i for i in (7,10,11,4)),(8*n_side,n_side,nz))
    add((12,13,14,15,24,25,26,27),(n_side,n_side,n_clear))
    edges=[]
    for k,(z,diam) in enumerate(((0.,root_od),(length,tip_od),(height,tip_od))):
        for i in range(4):
            angle=math.pi/2+i*math.pi/2
            mid=(diam/2*math.cos(angle),diam/2*math.sin(angle),z)
            edges.append(f"arc {12*k+i} {12*k+(i+1)%4} ({' '.join(format(x,'.12g') for x in mid)})")
    patches={p:[] for p in ("inlet","outlet","channel_wall","thermowell_wall")}
    for fs in faces.values():
        if len(fs)==2:continue
        if len(fs)!=1:raise ValueError("Non-manifold thermowell mesh")
        f=fs[0]
        if all(points[i][0]==xmin for i in f):name="inlet"
        elif all(points[i][0]==xmax for i in f):name="outlet"
        elif all(i in range(0,4) or i in range(12,16) for i in f):name="thermowell_wall"
        else:name="channel_wall"
        patches[name].append(f)
    def coords(v):return " ".join(format(x,".12g") for x in v)
    text="FoamFile { version 2.0; format ascii; class dictionary; object blockMeshDict; }\nscale 1;\n"
    text+="vertices (\n"+"\n".join("("+coords(p)+")" for p in points)+"\n);\nblocks (\n"
    text+="\n".join("hex ("+coords(ids)+") ("+coords(n)+") simpleGrading (1 1 1)" for ids,n in blocks)+"\n);\nedges (\n"
    text+="\n".join(edges)+"\n);\nboundary (\n"
    for name,fs in patches.items():
        text+=name+" { type "+("patch" if name in ("inlet","outlet") else "wall")+"; faces (\n"
        text+="\n".join("("+coords(f)+")" for f in fs)+"\n); }\n"
    return text+");\nmergePatchPairs ();\n",dict(geometry="area_equivalent_square_crossflow",channel_height_m=height,
         tip_clearance_m=height-length,hex_blocks=len(blocks),patch_faces={k:len(v) for k,v in patches.items()})
