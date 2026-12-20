"""Conforming C3D8 tapered annulus and solid tip with a real blind bore."""
import math


def _ccx_real20(value):
    """Most precise scientific representation fitting one 20-character field."""
    for precision in (14, 13, 12):
        field = format(value, f".{precision}E")
        if len(field) <= 20:
            return field
    raise ValueError("Non-representable CalculiX real field")


def build_solid(length,root,tip,bore,tip_thickness,young,poisson,density,
                damping_alpha,delta_t,duration,*,n_axial=12,n_sector=16):
    if not 0<tip_thickness<length or not 0<bore<tip<=root or n_sector%4 or not 8<=n_sector<=128 or not 2<=n_axial<=96:
        raise ValueError("Invalid thermowell structural dimensions or circumferential discretization")
    # The last layer closes the bore. Grid core and annular ring share IDs.
    zs=[(length-tip_thickness)*i/n_axial for i in range(n_axial+1)]+[length]
    nodes=[];elements=[];outer=[];inner=[]
    def node(x,y,z):
        nodes.append((x,y,z));return len(nodes)
    for z in zs:
        radius=(root+(tip-root)*z/length)/2
        angles=[-3*math.pi/4+2*math.pi*i/n_sector for i in range(n_sector)]
        inner.append([node(bore/2*math.cos(a),bore/2*math.sin(a),z) for a in angles])
        outer.append([node(radius*math.cos(a),radius*math.sin(a),z) for a in angles])
    for k in range(len(zs)-1):
        for i in range(n_sector):
            j=(i+1)%n_sector
            elements.append((inner[k][i],outer[k][i],outer[k][j],inner[k][j],
                             inner[k+1][i],outer[k+1][i],outer[k+1][j],inner[k+1][j]))
    m=n_sector//4
    perimeter=[(i,0) for i in range(m)]+[(m,j) for j in range(m)]+[(i,m) for i in range(m,0,-1)]+[(0,j) for j in range(m,0,-1)]
    cores=[]
    for k in (len(zs)-2,len(zs)-1):
        grid=dict(zip(perimeter,inner[k]))
        for i in range(1,m):
            for j in range(1,m):
                x,y=2*i/m-1,2*j/m-1
                if x==y==0:rr,theta=0,0
                elif abs(x)>abs(y):rr,theta=x,math.pi/4*y/x
                else:rr,theta=y,math.pi/2-math.pi/4*x/y
                grid[i,j]=node(bore/2*rr*math.cos(theta),bore/2*rr*math.sin(theta),zs[k])
        cores.append(grid)
    for i in range(m):
        for j in range(m):
            keys=((i,j),(i+1,j),(i+1,j+1),(i,j+1))
            elements.append(tuple(grid[key] for grid in cores for key in keys))
    tipnodes=sorted(set(outer[-1]+list(cores[-1].values())))
    wet=sorted(set(sum(outer,[])+tipnodes))
    fix=inner[0]+outer[0]
    def lines(ids):return "\n".join(", ".join(map(str,ids[i:i+12])) for i in range(0,len(ids),12))
    deck="** SI units, tapered blind-bore thermowell; no fillet/sensor model\n*NODE, NSET=Nall\n"
    deck+="\n".join(f"{i}, "+", ".join(f"{v:.12g}" for v in p) for i,p in enumerate(nodes,1))
    deck+="\n*ELEMENT, TYPE=C3D8, ELSET=Eall\n"+"\n".join(f"{i}, "+", ".join(map(str,e)) for i,e in enumerate(elements,1))
    for name,ids in (("Nfix",fix),("Nsurface",wet),("Ntip",tipnodes)):
        deck+="\n*NSET, NSET="+name+"\n"+lines(ids)
    deck+=f"\n*MATERIAL, NAME=THERMOWELL\n*ELASTIC\n{young:.12g}, {poisson}\n*DENSITY\n{density:.12g}\n*SOLID SECTION, ELSET=Eall, MATERIAL=THERMOWELL\n*BOUNDARY\nNfix, 1, 3\n*DAMPING, ALPHA={damping_alpha:.12g}, BETA=0\n"
    # CalculiX native input parser has bounded numeric fields. Use short
    # scientific notation so the exponent is not truncated (observed 6.13e-5 s
    # read as 6.13 s on the actual native unit-load run). Preserve step settings.
    dynamic_times=",".join(_ccx_real20(x) for x in (delta_t,duration,delta_t*.1,delta_t))
    dynamic=f"*STEP, NLGEOM, INC=1000000\n*DYNAMIC, ALPHA=-0.05\n{dynamic_times}\n*CLOAD\nNsurface, 1, 0.0\nNsurface, 2, 0.0\nNsurface, 3, 0.0\n*NODE PRINT, NSET=Ntip, FREQUENCY=1\nU\n*NODE FILE\nU\n*EL FILE\nS\n*END STEP\n"
    # Independent native modal deck contains no coupling or dynamic load.
    modal=deck+ "*STEP\n*FREQUENCY\n6\n*END STEP\n"
    return deck+dynamic,modal,dict(nodes=len(nodes),elements=len(elements),wet_nodes=len(wet),
                                     tip_nodes=tipnodes,tip_thickness_m=tip_thickness,
                                     damping_alpha_s_inv=damping_alpha,n_sector=n_sector,n_axial=n_axial,
                                     root_annulus_area_polygon_m2=(root*root-bore*bore)*n_sector*math.sin(2*math.pi/n_sector)/8,
                                     root_annulus_area_circle_m2=math.pi*(root*root-bore*bore)/4)
