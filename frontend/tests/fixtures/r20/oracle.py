#!/usr/bin/env python3
"""Independent R19/R20 verification controls (NumPy/SciPy, no CFDEI imports).

R19 global Rayleigh-Ritz beam with independent compliance integrals, and
piecewise beam FE for discontinuous step. R20 planar ideal elastic frame with
endpoint-interpolation energy quadrature and true signed force/moment recovery.
Synthetic only: no EI type/category, ASME, actual operating, wake or weld
authority. Fixed source geometry and tolerances from inputs.json.
"""
import json, math, hashlib
from pathlib import Path
import numpy as np
from scipy.linalg import eigh, cho_factor, cho_solve
from scipy.integrate import quad
from numpy.polynomial.legendre import leggauss, Legendre
P=Path(__file__).resolve().parent
raw=(P/'inputs.json').read_bytes();cfg=json.loads(raw);gate=cfg['criteria']
seeds=json.loads((P/'original-seeds.json').read_text())
TW=next(x['expected'] for x in seeds['benchmarks'] if x['id']=='B-TW-01')
SBC=next(x['expected'] for x in seeds['benchmarks'] if x['id']=='B-SBC-01')
G,W=leggauss(64)
S=(G+1)/2;WG=W/2
con=np.array([[1.,0,0,0],[0,1,0,0],[1,1,1,1],[0,1,2,3]])
def rel(a,b):return abs(a/b-1)
def close(a,b,tol):
    e=rel(a,b);assert e<=tol,(a,b,e,tol);return e
def norm(x):return float(np.linalg.norm(x))
def dof_indices(n,fixed):return np.array([k for k in range(n) if k not in fixed],int)
def eigcheck(K,M,count):
    scale=1/np.sqrt(np.diag(M))
    ks=K*scale[:,None]*scale[None,:];ms=M*scale[:,None]*scale[None,:]
    eig,U=eigh(ks,ms,driver='gvd');eig=eig[:count];U=U[:,:count]
    # Positive stable-mode inverse subspace refinement, without relaxing the
    # original-matrix quality check. Cholesky fails on unsupported mechanisms.
    fac=cho_factor(ks)
    for _ in range(3):
       Y=cho_solve(fac,ms@U);w,V=eigh(Y.T@ms@Y);assert min(w)>0
       Y=Y@V@np.diag(1/np.sqrt(w));eig,V=eigh(Y.T@ks@Y);U=Y@V
    q=U*scale[:,None];assert np.all(eig>0)
    factor=cho_factor(M);mn=lambda x:math.sqrt(max(0,float(x@cho_solve(factor,x))))
    residual=[mn(K@x-e*(M@x))/(mn(K@x)+mn(e*(M@x))) for e,x in zip(eig,q.T)]
    orth=float(np.max(abs(q.T@M@q-np.eye(count))))
    assert max(residual)<=gate['mass_metric_residual'] and orth<=gate['mass_orthogonality_absolute'],(residual,orth)
    return {'hz':(np.sqrt(eig)/(2*math.pi)).tolist(),'residual':residual,'orthogonality':orth,'vectors':q}
def sec(c,x):
    if c['profile']=='uniform':D=c['root_od']
    elif c['profile']=='tapered':D=c['root_od']+(c['tip_od']-c['root_od'])*x/c['L']
    elif c['profile']=='stepped':D=c['root_od'] if x<c['L']-c['reduced_length'] else c['tip_od']
    else:raise ValueError('profile')
    return D,math.pi*(D**2-c['bore']**2)/4,math.pi*(D**4-c['bore']**4)/64
def sections(c):
    L=c['L']
    return [0,L-c['reduced_length'],L] if c['profile']=='stepped' else [0,L]
def integrate(c,f):
    seg=sections(c);return sum(quad(f,a,b,epsrel=1e-11,epsabs=1e-12,limit=100)[0] for a,b in zip(seg,seg[1:]))
def compliance(c):
    L=c['L'];F=c['force_n'];q=c['uniform_load_n_m'];V=F+q*L;Mr=F*L+q*L*L/2
    kt=c.get('k_translation',math.inf);kr=c.get('k_rotation',math.inf)
    droot=V/kt;theta=Mr/kr
    d=droot+theta*L+integrate(c,lambda x:(F*(L-x)+q*(L-x)**2/2)*(L-x)/(c['E']*sec(c,x)[2]))
    stress=Mr*c['root_od']/2/sec(c,0)[2]
    line=integrate(c,lambda x:c['rho']*sec(c,x)[1]+c['distributed_sensor']+c['distributed_added'])
    return {'tip_deflection_m':d,'root_translation_m':droot,'root_rotation_rad':theta,'root_force_n':V,'root_moment_nm':Mr,'nominal_root_bending_pa':stress,'distributed_mass_kg':line,'total_translating_mass_kg':line+c['tip_mass'],'explicit_tip_rotary_kg_m2':c['tip_rotary']}
def ritz(c,n):
    L=c['L'];cl=c['mount']=='clamp';pol=[Legendre.basis(j,domain=[0,1]) for j in range(n)]
    def N(x,d=0):
      s=x/L;v=np.array([p(s) for p in pol]);dv=np.array([p.deriv()(s) for p in pol]);dd=np.array([p.deriv(2)(s) for p in pol])
      if cl:
       return (s*s*v if d==0 else (2*s*v+s*s*dv)/L if d==1 else (2*v+4*s*dv+s*s*dd)/L**2)
      return v if d==0 else dv/L if d==1 else dd/L**2
    K=np.zeros((n,n));M=K.copy();f=np.zeros(n)
    seg=sections(c)
    for a,b in zip(seg,seg[1:]):
     for s,w in zip(S,WG):
       x=a+(b-a)*s;weight=w*(b-a);_,A,I=sec(c,x);u=N(x);curv=N(x,2)
       K+=weight*c['E']*I*np.outer(curv,curv);M+=weight*(c['rho']*A+c['distributed_sensor']+c['distributed_added'])*np.outer(u,u);f+=weight*c['uniform_load_n_m']*u
    u=N(L);du=N(L,1);M+=c['tip_mass']*np.outer(u,u)+c['tip_rotary']*np.outer(du,du);f+=c['force_n']*u
    if not cl:
       a=N(0);b=N(0,1);K+=c['k_translation']*np.outer(a,a)+c['k_rotation']*np.outer(b,b)
    modes=eigcheck(K,M,cfg['r19']['mode_count']);q=np.linalg.solve(K,f)
    xs=np.linspace(0,L,21)
    return {'basis_count':n,'frequency_hz':modes['hz'],'mass_metric_residual':modes['residual'],'mass_orthogonality':modes['orthogonality'],'tip_deflection_m':float(N(L)@q),'root_translation_m':float(N(0)@q),'root_rotation_rad':float(N(0,1)@q),'mode_samples_x_m':xs.tolist(),'mode_displacements_mass_normalized':[(np.array([N(x) for x in xs])@v).tolist() for v in modes['vectors'].T]}
def fe_step(c,n):
    # Discontinuous stepped section: independent piecewise EB displacement
    # interpolation at exact section boundary. No cross-element interpolation of ID.
    seg=sections(c);L=c['L'];pts=[0.]
    for a,b in zip(seg,seg[1:]):pts += [a+(b-a)*i/n for i in range(1,n+1)]
    size=2*len(pts);K=np.zeros((size,size));M=K.copy();F=np.zeros(size)
    for i,(a,b) in enumerate(zip(pts,pts[1:])):
       h=b-a;poly=np.linalg.solve(con,np.diag([1,h,1,h]));idx=np.arange(2*i,2*i+4)
       for s,w in zip(S,WG):
        x=a+h*s;_,area,I=sec(c,x);N=np.array([1,s,s*s,s**3])@poly;D2=np.array([0,0,2,6*s])@poly/h**2
        K[np.ix_(idx,idx)]+=w*h*c['E']*I*np.outer(D2,D2)
        M[np.ix_(idx,idx)]+=w*h*(c['rho']*area+c['distributed_sensor']+c['distributed_added'])*np.outer(N,N)
        F[idx]+=w*h*c['uniform_load_n_m']*N
    M[-2,-2]+=c['tip_mass'];M[-1,-1]+=c['tip_rotary'];F[-2]+=c['force_n']
    fixed=[0,1] if c['mount']=='clamp' else []
    if not fixed:K[0,0]+=c['k_translation'];K[1,1]+=c['k_rotation']
    free=dof_indices(size,fixed);m=eigcheck(K[np.ix_(free,free)],M[np.ix_(free,free)],cfg['r19']['mode_count']);u=np.zeros(size);u[free]=np.linalg.solve(K[np.ix_(free,free)],F[free])
    return {'elements_per_constant_section':n,'node_x_m':pts,'frequency_hz':m['hz'],'mass_metric_residual':m['residual'],'mass_orthogonality':m['orthogonality'],'tip_deflection_m':float(u[-2]),'root_translation_m':float(u[0]),'root_rotation_rad':float(u[1])}
def tw_reference(c):
    exact=compliance(c)
    levels=[fe_step(c,n) for n in cfg['r19']['step_elements_per_constant_section']] if c['profile']=='stepped' else [ritz(c,n) for n in cfg['r19']['ritz_basis_levels']]
    fine=levels[-1];change=max(rel(a,b) for a,b in zip(fine['frequency_hz'],levels[-2]['frequency_hz']))
    assert change<=gate['reference_internal_basis_change'],(c['id'],change,levels[-2]['frequency_hz'],fine['frequency_hz'])
    er=close(fine['tip_deflection_m'],exact['tip_deflection_m'],gate['static_displacement_relative'])
    if c['mount']=='springs':
      close(fine['root_translation_m'],exact['root_translation_m'],gate['static_displacement_relative']);close(fine['root_rotation_rad'],exact['root_rotation_rad'],gate['static_displacement_relative'])
    return {'id':c['id'],'input':c,'exact_compliance':exact,'reference_levels':levels,'final_basis_relative_change':change,'tip_deflection_relative_error':er}
def planar_props(material,fluid):
    D,d=material['OD'],material['ID'];A=math.pi*(D*D-d*d)/4;I=math.pi*(D**4-d**4)/64
    return {'A':A,'I':I,'E':material['E'],'D':D,'line_mass':material['rho']*A+fluid*math.pi*d*d/4}
def element2d(p1,p2,prop):
    dx=np.asarray(p2)-np.asarray(p1);L=norm(dx);assert L>0
    cx,sy=dx/L;rot=np.array([[cx,sy,0],[-sy,cx,0],[0,0,1.]])
    T=np.kron(np.eye(2),rot);C=np.linalg.solve(con,np.diag([1,L,1,L]));K=np.zeros((6,6));M=K.copy()
    for s,w in zip(S,WG):
       n=np.array([1,s,s*s,s**3])@C;curv=np.array([0,0,2,6*s])@C/L**2
       N=np.zeros((2,6));N[0,[0,3]]=[1-s,s];N[1,[1,2,4,5]]=n
       A=np.zeros(6);A[[0,3]]=[-1/L,1/L];B=np.zeros(6);B[[1,2,4,5]]=curv
       K+=w*L*prop['E']*(prop['A']*np.outer(A,A)+prop['I']*np.outer(B,B));M+=w*L*prop['line_mass']*(N.T@N)
    return T.T@K@T,T.T@M@T,L
def frame2d(model,n):
    coords={x['id']:np.array(x['xy'],float) for x in model['nodes']};points={**coords};edges=[];members={}
    for i,(a,b) in enumerate(model['members']):
       start,end=coords[a],coords[b];mids=[f'M{i}@{j}/{n}' for j in range(1,n)];ids=[a,*mids,b]
       for j,id in enumerate(mids,1):points[id]=start+(end-start)*j/n
       members[f'M{i}']=(ids,norm(end-start))
       edges += list(zip(ids,ids[1:]))
    ids=list(points);ix={a:i for i,a in enumerate(ids)};size=3*len(ids)
    K=np.zeros((size,size));M=K.copy();props=planar_props(cfg['r20']['material_section'],model['fluid_density'])
    for a,b in edges:
       k,m,L=element2d(points[a],points[b],props);dof=[3*ix[a]+i for i in range(3)]+[3*ix[b]+i for i in range(3)]
       K[np.ix_(dof,dof)]+=k;M[np.ix_(dof,dof)]+=m
    equipment=model.get('tip_equipment')
    if equipment:
       i=3*ix[equipment['node']];M[i,i]+=equipment['mass_kg'];M[i+1,i+1]+=equipment['mass_kg'];M[i+2,i+2]+=equipment['rotary_inertia_kg_m2']
    fixed=[3*ix[id]+j for id,j in model['fixed']];free=dof_indices(size,fixed)
    mass=sum(L for ids,L in members.values())*props['line_mass']+(equipment['mass_kg'] if equipment else 0)
    for j in range(2):
       q=np.zeros(size);q[j::3]=1;close(q@M@q,mass,1e-10)
    return {'ids':ids,'ix':ix,'points':points,'members':members,'K':K,'M':M,'fixed':fixed,'free':free,'props':props,'translating_mass_kg':mass,'n':n}
def resultants(system,F):
    pts=system['points'];ids=system['ids'];f=np.zeros(2,dtype=F.dtype);m=0*F[0]
    for i,id in enumerate(ids):
       a=F[3*i:3*i+3];f+=a[:2];x,y=pts[id];m+=a[2]+x*a[1]-y*a[0]
    return f,m
def nodal(system,v):
    return {id:v[3*system['ix'][id]:3*system['ix'][id]+3].tolist() for id in system['ids'] if not id.startswith('M') or '@' not in id}
def static_frame(model,sys,imposed=None):
    size=len(sys['K']);F=np.zeros(size);u=F.copy()
    for load in model.get('static_loads',[]):
       i=3*sys['ix'][load['node']];F[i:i+3]+=np.array([load['Fx'],load['Fy'],load['Mz']])
    if imposed:
       for node,j,v in imposed:u[3*sys['ix'][node]+j]=v
    free=sys['free'];fixed=sys['fixed'];K=sys['K'];u[free]=np.linalg.solve(K[np.ix_(free,free)],F[free]-K[np.ix_(free,fixed)]@u[fixed])
    r=K@u-F;R=np.zeros_like(F);R[fixed]=r[fixed]
    af,am=resultants(sys,F);rf,rm=resultants(sys,R)
    scale=max(sum(norm(F[3*i:3*i+2]) for i in range(len(sys['ids']))),sum(norm(R[3*i:3*i+2]) for i in range(len(sys['ids']))),1)
    arm=max(norm(v) for v in sys['points'].values());force_err=norm(af+rf)/scale;moment_err=abs(am+rm)/max(scale*arm,1)
    assert max(force_err,moment_err)<=gate['reaction_balance_normalized'],(force_err,moment_err)
    return {'displacement_rotation':nodal(sys,u),'support_reaction_on_pipe':nodal(sys,R),'load_on_support':nodal(sys,-R),'applied_force_n':af.tolist(),'applied_moment_about_origin_nm':float(am),'force_balance':force_err,'moment_balance':float(moment_err),'strain_energy_j':float(u@K@u/2)}
def harmonic(sys,hz,left,right=None,alpha=0,beta=0):
    # Prescribed absolute support displacement phasors e^(iwt). Actual drives
    # can have different amplitudes/phases; no inferred coherence.
    size=len(sys['K']);K,M=sys['K'],sys['M'];C=alpha*M+beta*K;w=2*math.pi*hz;Z=K-w*w*M+1j*w*C
    U=np.zeros(size,dtype=complex)
    if right is None:right=left
    for id,value in zip([sys['ids'][0], # first physical root
                         next(reversed([x for x in sys['ids'] if '@' not in x]))], [left,right]):
       U[3*sys['ix'][id]+1]=value
    free=sys['free'];fixed=sys['fixed'];U[free]=np.linalg.solve(Z[np.ix_(free,free)],-Z[np.ix_(free,fixed)]@U[fixed]);R=np.zeros(size,dtype=complex);R[fixed]=(Z@U)[fixed]
    arm=max(norm(v) for v in sys['points'].values());assert arm>0
    force_scale=np.tile([1.,1.,1./arm],len(sys['ids']))
    scaled=lambda x:norm(x*force_scale)
    absolute_residual=norm((Z@U)[free]*force_scale[free]);reaction_norm=scaled(R)
    # Frozen near-zero absolute criterion for the exact rigid-translation control.
    # Dividing roundoff by a physically zero reaction would create a false failure.
    residual=absolute_residual/reaction_norm if reaction_norm>gate['zero_force_abs_n'] else None
    vel=1j*w*U;pin=.5*float(np.real(np.vdot(vel,R)));diss=.5*float(np.real(np.vdot(vel,C@vel)))
    powererr=abs(pin-diss)/max(abs(pin),abs(diss),1e-12)
    if residual is None:assert absolute_residual<=gate['zero_force_abs_n'],absolute_residual
    else:assert residual<=gate['reaction_balance_normalized'],residual
    if hz>0:assert powererr<=gate['dynamic_power_balance_normalized'],(pin,diss,powererr)
    # Balance external reaction force with inertia+damping; internal K resultants
    # vanish under rigid translations and rotations for an ideal frame.
    rf,rm=resultants(sys,R);dynamic=(-w*w*M+1j*w*C)@U;df,dm=resultants(sys,dynamic)
    scale=max(scaled(R),scaled(dynamic),1);err=norm(rf-df)/scale;merr=abs(rm-dm)/max(scale*arm,1)
    assert max(err,merr)<=gate['reaction_balance_normalized'],(err,merr)
    cmpl=lambda z:{'real':float(z.real),'imag':float(z.imag),'amplitude_peak':float(abs(z)),'phase_deg':float(np.angle(z,deg=True)) if abs(z)>1e-15 else None}
    nd=lambda x:{id:[cmpl(z) for z in x[3*sys['ix'][id]:3*sys['ix'][id]+3]] for id in sys['ids'] if '@' not in id}
    return {'frequency_hz':hz,'prescribed_left_m':cmpl(left),'prescribed_right_m':cmpl(right),'absolute_displacement_rotation_phasors':nd(U),'support_reaction_on_pipe_phasors':nd(R),'load_on_support_phasors':nd(-R),'free_equation_residual':residual,'free_equation_absolute_residual_n_equivalent':absolute_residual,'force_moment_reference_length_m':arm,'force_balance':err,'moment_balance':float(merr),'average_input_power_w':pin,'average_dissipation_w':diss,'power_balance_relative':powererr,'nominal_section_bending_stress_from_support_moment_peak_pa':{id:float(abs(R[3*sys['ix'][id]+2])*sys['props']['D']/(2*sys['props']['I'])) for id in sys['ids'] if '@' not in id and 3*sys['ix'][id]+2 in fixed},'weld_hotspot_assessed':False}
def modal_frame(sys,count):
    free=sys['free'];r=eigcheck(sys['K'][np.ix_(free,free)],sys['M'][np.ix_(free,free)],count)
    return {'frequency_hz':r['hz'],'mass_metric_residual':r['residual'],'mass_orthogonality':r['orthogonality']}
def force_method_multispan(prop,release=False):
    L=1.5;F=-100;EI=prop['E']*prop['I'];supports=[.5] if release else [.5,1.]
    def G(x,a):
       lo,hi=sorted([x,a]);return lo**2*(3*hi-lo)/(6*EI)
    response=np.array([[G(s,t) for t in supports] for s in supports]);redundant=np.linalg.solve(response,-F*np.array([G(s,L) for s in supports]))
    tip=F*G(L,L)+sum(r*G(L,s) for r,s in zip(redundant,supports))
    return {'tip_m':float(tip),'root_force_on_pipe_n':float(-F-sum(redundant)),'root_moment_on_pipe_nm':float(-F*L-sum(r*s for r,s in zip(redundant,supports))),'reviewed_support_reactions_n':{f'S{i+1}':float(r) for i,r in enumerate(redundant)}}

def main():
    tw=[tw_reference(c) for c in cfg['r19']['cases']]
    for c,r in zip(cfg['r19']['cases'],tw):
       if c['distributed_added']>0:
          dry=tw_reference({**c,'id':c['id']+'-same-geometry-dry','distributed_added':0})
          wet=r['reference_levels'][-1]['frequency_hz'];d=dry['reference_levels'][-1]['frequency_hz']
          assert all(w<z for w,z in zip(wet,d));close(r['exact_compliance']['tip_deflection_m'],dry['exact_compliance']['tip_deflection_m'],1e-12)
          r['paired_dry_same_geometry']={'dry_reference':dry,'wet_dry_frequency_ratios':[w/z for w,z in zip(wet,d)]}
       else:r['paired_dry_same_geometry']=None
    # Existing frozen analytic uniform references and the taper audit comparator.
    close(tw[0]['reference_levels'][-1]['frequency_hz'][0],TW['dry_hz'],gate['frequency_relative']);close(tw[1]['reference_levels'][-1]['frequency_hz'][0],TW['added_mass_hz'],gate['frequency_relative'])
    close(tw[1]['reference_levels'][-1]['frequency_hz'][0]/tw[0]['reference_levels'][-1]['frequency_hz'][0],TW['frequency_ratio'],gate['frequency_relative'])
    # Flexible-root limiting controls and tip rotary inertia: same physical case;
    # no translational/rotary mass inferred from geometry.
    c=cfg['r19']['cases'][3];no_rot=ritz({**c,'tip_rotary':0},16);clamp=ritz({**c,'mount':'clamp'},16)
    assert tw[3]['reference_levels'][-1]['frequency_hz'][0]<no_rot['frequency_hz'][0]
    assert tw[3]['reference_levels'][-1]['frequency_hz'][0]<clamp['frequency_hz'][0]
    # Uniform rotational/tip mass with compliant root: dry/wet pairs.
    type1=cfg['r20']['type1'];mat=cfg['r20']['material_section'];pr=planar_props(mat,0)
    U={'id':'SBC-B01-exact-tip-mass','L':type1['reference_L'],'root_od':mat['OD'],'tip_od':mat['OD'],'bore':mat['ID'],'E':mat['E'],'rho':mat['rho'],'distributed_sensor':0,'distributed_added':0,'profile':'uniform','mount':'clamp','tip_mass':type1['tip_mass_kg'],'tip_rotary':0,'force_n':type1['tip_force_n'],'uniform_load_n_m':0}
    h=tw_reference(U);static=h['exact_compliance'];close(static['tip_deflection_m'],SBC['tip_displacement_m'],1e-10);close(static['root_moment_nm'],SBC['root_moment_nm'],1e-10);close(static['nominal_root_bending_pa'],SBC['nominal_root_bending_pa'],1e-10)
    historical=math.sqrt(3*mat['E']*pr['I']/U['L']**3/(U['tip_mass']+(33/140)*(static['distributed_mass_kg'])))/(2*math.pi)
    close(historical,SBC['rayleigh_approximate_hz'],1e-10)
    flex=tw_reference({**U,'id':'SBC-B01-explicit-flex-root-and-rotary','mount':'springs','k_translation':type1['flex_root_translation_n_m'],'k_rotation':type1['flex_root_rotation_nm_rad'],'tip_rotary':type1['tip_rotary_inertia_kg_m2']})
    assert flex['reference_levels'][-1]['frequency_hz'][0]<h['reference_levels'][-1]['frequency_hz'][0]
    cases={}
    # Type2 toy loop with ideal welded corners and common parent motion.
    loop=cfg['r20']['type2_loop'];loop_levels=[]
    for n in cfg['r20']['mesh_levels']:
       sys=frame2d(loop,n);s=static_frame(loop,sys);m=modal_frame(sys,cfg['r20']['mode_count'])
       assert abs(s['support_reaction_on_pipe']['A'][1]-50)<1e-6 and abs(s['support_reaction_on_pipe']['D'][1]-50)<1e-6
       H=harmonic(sys,loop['harmonic_frequency_hz'],loop['prescribed_equal_parent_motion_peak_m'],alpha=loop['damping_alpha_s_inverse'],beta=loop['damping_beta_s'])
       loop_levels.append({'mesh_elements_per_leg':n,'translating_mass_kg':sys['translating_mass_kg'],'static':s,'modal':m,'common_parent_motion':H})
    change=max(rel(a,b) for a,b in zip(loop_levels[-1]['modal']['frequency_hz'],loop_levels[-2]['modal']['frequency_hz']));assert change<=gate['final_mesh_or_basis_change']
    lold,lnew=loop_levels[-2]['common_parent_motion'],loop_levels[-1]['common_parent_motion'];loop_changes=[]
    for id in ('A','D'):
       for a,b in zip(lold['support_reaction_on_pipe_phasors'][id],lnew['support_reaction_on_pipe_phasors'][id]):
          if min(a['amplitude_peak'],b['amplitude_peak'])>gate['zero_force_abs_n']:
             aa=complex(a['real'],a['imag']);bb=complex(b['real'],b['imag']);amp=rel(abs(aa),abs(bb));phase=abs(math.degrees(np.angle(aa/bb)));assert amp<=gate['complex_amplitude_relative'] and phase<=gate['complex_phase_absolute_deg'];loop_changes.append([amp,phase])
    cases['type2_loop']={'levels':loop_levels,'max_final_modal_change':change,'max_final_harmonic_reaction_amplitude_relative_change':max(x[0] for x in loop_changes),'max_final_harmonic_reaction_phase_change_deg':max(x[1] for x in loop_changes),'scope':'Synthetic U-shaped planar loop clamped at two roots of same moving parent; not EI geometry certification'}
    # Type3: independent analytical flexibility (force method) redundant support control.
    base=cfg['r20']['type3_multisupport'];types3=[]
    for release in [False,True]:
       model={**base,'fixed':[x for x in base['fixed'] if not release or x[0]!='S2']};expected=force_method_multispan(pr,release);levels=[]
       for n in cfg['r20']['mesh_levels']:
          sys=frame2d(model,n);s=static_frame(model,sys);m=modal_frame(sys,cfg['r20']['mode_count'])
          close(s['displacement_rotation']['T'][1],expected['tip_m'],gate['static_displacement_relative']);close(s['support_reaction_on_pipe']['A'][1],expected['root_force_on_pipe_n'],1e-7);close(s['support_reaction_on_pipe']['A'][2],expected['root_moment_on_pipe_nm'],1e-7)
          for id,r in expected['reviewed_support_reactions_n'].items():close(s['support_reaction_on_pipe'][id][1],r,1e-7)
          levels.append({'mesh_elements_per_span':n,'static':s,'modal':m})
       change=max(rel(a,b) for a,b in zip(levels[-1]['modal']['frequency_hz'],levels[-2]['modal']['frequency_hz']));assert change<=gate['final_mesh_or_basis_change']
       types3.append({'case':'S2-explicitly-released' if release else 'S1-S2-reviewed-active','independent_force_method':expected,'levels':levels,'max_final_modal_change':change})
    cases['type3_multisupport']=types3
    # Type4: different prescribed parent phasors, exact static rigidity/coercive controls.
    typ4=cfg['r20']['type4_two_parent'];levels4=[]
    for n in cfg['r20']['mesh_levels']:
      sys=frame2d(typ4,n);records=[]
      for case in typ4['motion_cases']:
       left=complex(case['left_peak_m']);right=case['right_peak_m']*np.exp(1j*math.radians(case['right_phase_deg']))
       h4=harmonic(sys,case['frequency_hz'],left,right,alpha=typ4['alpha_s_inverse'],beta=typ4['beta_s'])
       if case['id']=='static-equal':
          reactions=h4['support_reaction_on_pipe_phasors'];assert max(x['amplitude_peak'] for id in ('PARENT-A','PARENT-B') for x in reactions[id])<=gate['zero_force_abs_n']
       if case['id']=='static-opposed':
          delta=right.real-left.real;L=.8;EI=pr['E']*pr['I'];ry=12*EI*(left.real-right.real)/L**3;moment=6*EI*(left.real-right.real)/L**2
          for id,expectedR,expectedM in [('PARENT-A',ry,moment),('PARENT-B',-ry,moment)]:
             r=h4['support_reaction_on_pipe_phasors'][id];close(r[1]['real'],expectedR,1e-7);close(r[2]['real'],expectedM,1e-7)
          h4['analytic_static_reaction_A_n']=ry;h4['analytic_static_moment_A_nm']=moment
       records.append({'id':case['id'],**h4})
      levels4.append({'mesh_elements':n,'records':records,'modal':modal_frame(sys,cfg['r20']['mode_count'])})
    change=max(rel(a,b) for a,b in zip(levels4[-1]['modal']['frequency_hz'],levels4[-2]['modal']['frequency_hz']));assert change<=gate['final_mesh_or_basis_change']
    # Complex reaction convergence independently compare nontrivial amplitudes
    # and phase (skip relative denominator at genuinely near-zero quantities).
    changes=[]
    for old,new in zip(levels4[-2]['records'],levels4[-1]['records']):
      for id in ('PARENT-A','PARENT-B'):
       for a,b in zip(old['support_reaction_on_pipe_phasors'][id],new['support_reaction_on_pipe_phasors'][id]):
        if b['amplitude_peak']>gate['zero_force_abs_n'] and a['amplitude_peak']>gate['zero_force_abs_n']:
          aa=complex(a['real'],a['imag']);bb=complex(b['real'],b['imag']);amp=rel(abs(aa),abs(bb));phase=abs(math.degrees(np.angle(aa/bb)));assert amp<=gate['complex_amplitude_relative'] and phase<=gate['complex_phase_absolute_deg'];changes.append((amp,phase))
    cases['type4_two_parent']={'levels':levels4,'max_final_modal_change':change,'max_final_reaction_amplitude_relative_change':max(x[0] for x in changes),'max_final_reaction_phase_change_deg':max(x[1] for x in changes),'scope':'Synthetic planar beam between separately prescribed parent motions; no inferred common forcing or damping'}
    results={'schema':'CFDEI-R19-R20-independent-reference-output/1','input_sha256':hashlib.sha256(raw).hexdigest(),'seed_source_sha256':seeds['source_sha256'],'scope':cfg['scope'],'r19':{'cases':tw,'limiting_controls':{'no_tip_rotary_first_hz':no_rot['frequency_hz'][0],'clamp_with_tip_mass_first_hz':clamp['frequency_hz'][0],'flex_root_tip_rotary_first_hz':tw[3]['reference_levels'][-1]['frequency_hz'][0]},'authority_held':cfg['r19']['authority_held']},'r20':{'type1':{'historical_rayleigh_approximate_hz':historical,'exact_elastic_tip_mass':h,'explicit_flexible_root_and_rotary_mass':flex},**cases,'authority_held':cfg['r20']['authority_held']},'negative_vectors':cfg['negative_vectors'],'engineering_qualified':False}
    (P/'expected.json').write_text(json.dumps(results,indent=2)+'\n')
    print(json.dumps({'input_sha256':results['input_sha256'],'r19':[{'id':x['id'],'first_frequency_hz':x['reference_levels'][-1]['frequency_hz'][0],'basis_change':x['final_basis_relative_change'],'tip_deflection_m':x['exact_compliance']['tip_deflection_m'],'nominal_root_stress_pa':x['exact_compliance']['nominal_root_bending_pa']} for x in tw],'limiting':results['r19']['limiting_controls'],'sbc_type1':{'rayleigh':historical,'exact_hz':h['reference_levels'][-1]['frequency_hz'][0],'flex_root_rotary_hz':flex['reference_levels'][-1]['frequency_hz'][0]},'type2_first_modes_hz':loop_levels[-1]['modal']['frequency_hz'],'type3_reactions':[x['independent_force_method'] for x in types3],'type4_complex_amplitude_change':cases['type4_two_parent']['max_final_reaction_amplitude_relative_change'],'type4_complex_phase_change_deg':cases['type4_two_parent']['max_final_reaction_phase_change_deg']},indent=2))
if __name__=='__main__':main()
