"""Independent matched polygon-annulus native C3D8 dry reference, no closed-tip mismatch."""
import argparse,json,math,re,subprocess
from pathlib import Path
import numpy as np

L=.60; RO=.012; RI=.004; E=193e9; RHO=8000.; POISSON=.30; LOAD=-50.
LEVELS={'coarse':(24,16,2),'medium':(48,32,3),'fine':(96,48,4)}

def polygon_section(n):
    # Exact inscribed regular polygon annulus (not nominal circular I).
    angle=2*math.pi/n
    area=n*math.sin(angle)*(RO**2-RI**2)/2
    inertia=n*math.sin(angle)*(2+math.cos(angle))*(RO**4-RI**4)/24
    return area,inertia

def meshes(level):
    nz,nt,nr=LEVELS[level];nodes=[];elements=[]
    def id(k,j,i):return 1+(k*(nr+1)+j)*nt+(i%nt)
    for k in range(nz+1):
        for j in range(nr+1):
            r=RI+(RO-RI)*j/nr
            for i in range(nt):
                a=2*math.pi*i/nt;nodes.append((r*math.cos(a),r*math.sin(a),L*k/nz))
    for k in range(nz):
        for j in range(nr):
            for i in range(nt):
                elements.append((id(k,j,i),id(k,j+1,i),id(k,j+1,i+1),id(k,j,i+1),id(k+1,j,i),id(k+1,j+1,i),id(k+1,j+1,i+1),id(k+1,j,i+1)))
    weights={id(nz,j,i):0. for j in range(nr+1) for i in range(nt)}
    for j in range(nr):
        for i in range(nt):
            ns=[id(nz,j,i),id(nz,j+1,i),id(nz,j+1,i+1),id(nz,j,i+1)]
            pts=np.array([nodes[n-1][:2] for n in ns]);area=.5*abs(np.sum(pts[:,0]*np.roll(pts[:,1],-1)-pts[:,1]*np.roll(pts[:,0],-1)))
            for n in ns:weights[n]+=area/4
    area,I=polygon_section(nt);circle_A=math.pi*(RO**2-RI**2);circle_I=math.pi*(RO**4-RI**4)/4
    assert math.isclose(sum(weights.values()),area,rel_tol=1e-12)
    assert abs(sum(w*nodes[n-1][1] for n,w in weights.items()))<1e-15
    w={n:v/area for n,v in weights.items()};assert math.isclose(sum(w.values()),1,rel_tol=1e-12)
    f=1.875104068711961**2/(2*math.pi*L**2)*math.sqrt(E*I/(RHO*area));u=LOAD*L**3/(3*E*I)
    # Positive orientation independently checked using three edges at all elements.
    dets=[]
    for el in elements:
        pts=np.array([nodes[n-1] for n in el]);dets.append(float(np.linalg.det(np.column_stack((pts[1]-pts[0],pts[3]-pts[0],pts[4]-pts[0])))))
    assert min(dets)>0
    meta=dict(level=level,nz=nz,nt=nt,nr=nr,free_annular_tip=True,geometry='UNIFORM_POLYGON_ANNULUS',length_m=L,outer_radius_m=RO,inner_radius_m=RI,young_pa=E,density_kg_m3=RHO,poisson=POISSON,load_n=LOAD,polygon_area_m2=area,polygon_I_m4=I,nominal_circle_area_m2=circle_A,nominal_circle_I_m4=circle_I,analytical_polygon_EB_hz=f,analytical_polygon_EB_deflection_m=u,analytical_polygon_mass_kg=area*L*RHO,nominal_circle_EB_hz=1.875104068711961**2/(2*math.pi*L**2)*math.sqrt(E*circle_I/(RHO*circle_A)),tip_node_count=len(w),element_count=len(elements),node_count=len(nodes),min_corner_determinant_m3=min(dets),resultant_force_n=sum(LOAD*v for v in w.values()))
    return nodes,elements,w,list(range(1,(nr+1)*nt+1)),meta

def deck(level,element="C3D8"):
    if element not in ("C3D8","C3D8I"):raise ValueError("Explicit dry element option invalid")
    nodes,els,w,fix,meta=meshes(level)
    def nset(name,ids):
        ids=list(ids);return f'*NSET,NSET={name}\n'+'\n'.join(','.join(map(str,ids[i:i+12])) for i in range(0,len(ids),12))+'\n'
    base='** IR03-E4 independent dry matched uniform open annulus, SI units\n*NODE\n'+'\n'.join(f'{i},'+','.join(f'{v:.14g}' for v in p) for i,p in enumerate(nodes,1))+f'\n*ELEMENT,TYPE={element},ELSET=EALL\n'+'\n'.join(f'{i},'+','.join(map(str,e)) for i,e in enumerate(els,1))+'\n'+nset('NFIX',fix)+nset('NTIP',w)+f'*MATERIAL,NAME=MAT\n*ELASTIC\n{E:.12g},{POISSON}\n*DENSITY\n{RHO}\n*SOLID SECTION,ELSET=EALL,MATERIAL=MAT\n*BOUNDARY\nNFIX,1,3\n'
    modal=base+'*STEP\n*FREQUENCY\n6\n*END STEP\n'
    static=base+'*STEP\n*STATIC\n*CLOAD\n'+'\n'.join(f'{n},1,{LOAD*v:.14g}' for n,v in w.items())+'\n*NODE PRINT,NSET=NTIP\nU\n*NODE PRINT,NSET=NFIX\nRF\n*END STEP\n'
    meta["element_formulation"]=element
    return modal,static,w,fix,meta

def parse_frequency(text):
    frequencies=[]
    for line in text.splitlines():
        fields=line.split()
        if len(fields)==5 and fields[0].isdigit():
            try:i,eigen,rad,hz,imag=map(float,fields)
            except ValueError:continue
            if eigen>0 and hz>0 and abs(rad/(2*math.pi)-hz)<max(.01,hz*1e-4):frequencies.append(hz)
    if len(frequencies)<2:raise ValueError('Missing native modal records')
    return frequencies

def parse_nodes(text,label,nset,ids):
    pattern=re.compile(rf'^\s*{label}\s*\([^)]*\)\s*for set\s+{nset}\s+and time\s+([+\-\d.EeDd]+)',re.M|re.I)
    matches=list(pattern.finditer(text));expected=set(ids)
    if len(matches)!=1:raise ValueError(f'Expected one native static {label} {nset} record, got {len(matches)}')
    rows={}
    for line in text[matches[0].end():].splitlines():
        fields=line.split()
        if not fields:continue
        if not fields[0].isdigit():
            if rows:break
            continue
        if len(fields)!=4:raise ValueError('Unexpected native node result shape')
        n=int(fields[0]);
        if n not in expected:raise ValueError('Unmapped native node result')
        if n in rows:raise ValueError('Duplicate native node result')
        rows[n]=np.array([float(v.replace('D','E').replace('d','e')) for v in fields[1:]])
        if len(rows)==len(expected):break
    if set(rows)!=expected or not all(np.isfinite(v).all() for v in rows.values()):raise ValueError('Incomplete native node set')
    return rows

def run(level,output,timeout,element="C3D8"):
    output=output.resolve();output.mkdir(parents=True,exist_ok=False);rec={'level':level,'engineering_qualified':False,'status':'FAIL'}
    try:
        md,sd,w,fix,meta=deck(level,element);(output/'annulus_modal.inp').write_text(md);(output/'annulus_static.inp').write_text(sd);rec['fixture']=meta
        for mode in ('modal','static'):
            with (output/f'log.{mode}').open('wb') as log:subprocess.run(['ccx','-i','annulus_'+mode],cwd=output,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=timeout)
        freq=parse_frequency((output/'annulus_modal.dat').read_text());txt=(output/'annulus_static.dat').read_text();disp=parse_nodes(txt,'displacements','NTIP',w);forces=parse_nodes(txt,'forces','NFIX',fix)
        mean=float(sum(w[n]*disp[n][0] for n in w));reaction=np.sum(list(forces.values()),axis=0);rec.update(native_frequencies_hz=freq,native_work_conjugate_tip_displacement_m=mean,native_root_reaction_n=reaction.tolist(),relative_first_frequency_error=abs(freq[0]/meta['analytical_polygon_EB_hz']-1),relative_static_deflection_error=abs(mean/meta['analytical_polygon_EB_deflection_m']-1),absolute_force_equilibrium_residual_n=float(np.linalg.norm(reaction+np.array([LOAD,0,0]))),status='EXECUTED_COMPARABLE_DRY_BENCHMARK',scope='Matched polygon geometry, slender 3D solid compared with EB; finite shear/Poisson and mesh effects remain separate')
    except BaseException as e:rec['error']=str(e);raise
    finally:(output/'receipt.json').write_text(json.dumps(rec,indent=2))

if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('--level',choices=LEVELS,required=True);p.add_argument('--output',type=Path,required=True);p.add_argument('--timeout',type=int,default=1800);p.add_argument('--prepare-only',action='store_true');p.add_argument('--element',choices=('C3D8','C3D8I'),default='C3D8');a=p.parse_args()
    if a.prepare_only:
        a.output.mkdir(parents=True,exist_ok=True);md,sd,w,fix,meta=deck(a.level,a.element);(a.output/'annulus_modal.inp').write_text(md);(a.output/'annulus_static.inp').write_text(sd);(a.output/'fixture.json').write_text(json.dumps(meta,indent=2));print(json.dumps(meta))
    else:run(a.level,a.output,a.timeout,a.element)
