#!/usr/bin/env python3
"""Source-independent analytic and 3D energy-integral EB reference.

No CFDEI modules, candidate outputs, prior solver matrices or code are read.
Element shape polynomials are constructed from endpoint value/slope constraints
and their energy integrated by Gauss-Legendre quadrature, not copied formula
matrices. Dense generalized eigenpairs use scipy.linalg.eigh. Geometry uses
true arc-length mass on convergent chord stiffness; this is *not* an ASME/EI
elbow flexibility or structural plant qualification. All prescribed criteria
and geometry live in r08-inputs.json, frozen before calculation.
"""
from pathlib import Path
import json, hashlib, math
import numpy as np
from scipy.linalg import eigh, cho_factor, cho_solve, null_space
from scipy.optimize import brentq
from numpy.polynomial.legendre import leggauss

ROOT=Path(__file__).resolve().parent
raw=(ROOT/'r08-inputs.json').read_bytes()
cfg=json.loads(raw)
seed=json.loads((ROOT/'b-fit-seeds.json').read_text())
gate=cfg['criteria']
GPOINT,GWEIGHT=leggauss(6)
S=(GPOINT+1)/2; W=GWEIGHT/2
HCON=np.array([[1,0,0,0],[0,1,0,0],[1,1,1,1],[0,1,2,3]],float)
P0=np.array([[1,s,s*s,s**3] for s in S])
P2=np.array([[0,0,2,6*s] for s in S])
axis=np.eye(3)
def sha(d):return hashlib.sha256(d).hexdigest()
def vec(v):return np.asarray(v,dtype=float)
def unit(v):
    n=np.linalg.norm(vec(v))
    if not np.isfinite(n) or n<=0:raise ValueError('Direction undefined')
    return vec(v)/n
def mat_props(sec,mat):
    D,t=sec['od_m'],sec['wall_m'];d=D-2*t
    assert D>0 and t>0 and d>=0
    A=math.pi*(D*D-d*d)/4;I=math.pi*(D**4-d**4)/64;J=2*I
    E=mat['young_pa'];G=E/(2*(1+mat['poisson']));rho=mat['solid_density_kg_m3']
    fluid=mat.get('fluid_density_kg_m3',0);ins=mat.get('insulation_thickness_m',0);rho_i=mat.get('insulation_density_kg_m3',0)
    line=rho*A+fluid*math.pi*d*d/4+rho_i*math.pi*((D+2*ins)**2-D*D)/4
    assert min(E,G,A,I,J,line,rho)>0
    return {'A_m2':A,'I_m4':I,'J_m4':J,'E_pa':E,'G_pa':G,'rho_steel':rho,'mass_kg_m':line,'polar_mass_kg_m':rho*J,'od_m':D,'wall_m':t}

def elem(a,b,pr,true_length=None):
    # physical Chord EB interpolation: u,phi_x linear; v,w cubic with endpoint
    # displacement and derivative (v'=rz, w'=-ry). Compute energy by quadrature.
    x=unit(b-a);L=np.linalg.norm(b-a);assert L>gate['geometry_absolute_m']*.01
    ref=axis[np.argmin(abs(axis@x))]
    y=unit(np.cross(ref,x));z=np.cross(x,y);Q=np.vstack((x,y,z))
    T=np.kron(np.eye(4),Q) # [translation_a,rotation_a,translation_b,rotation_b]
    coef=np.linalg.solve(HCON,np.diag([1,L,1,L]))
    H=P0@coef;H2=P2@coef/L**2
    K=np.zeros((12,12));M=np.zeros_like(K)
    axial=np.zeros(12);axial[[0,6]]=[-1/L,1/L]
    tors=np.zeros(12);tors[[3,9]]=[-1/L,1/L]
    for k,s in enumerate(S):
      N=np.zeros((3,12));N[0,[0,6]]=[1-s,s];N[1,[1,5,7,11]]=H[k];N[2,[2,4,8,10]]=H[k]*[1,-1,1,-1]
      twist=np.zeros(12);twist[[3,9]]=[1-s,s]
      v2=np.zeros(12);v2[[1,5,7,11]]=H2[k]
      w2=np.zeros(12);w2[[2,4,8,10]]=H2[k]*[1,-1,1,-1]
      K+=W[k]*L*(pr['E_pa']*pr['A_m2']*np.outer(axial,axial)+pr['G_pa']*pr['J_m4']*np.outer(tors,tors)+pr['E_pa']*pr['I_m4']*(np.outer(v2,v2)+np.outer(w2,w2)))
      M+=W[k]*(L if true_length is None else true_length)*(pr['mass_kg_m']*N.T@N+pr['polar_mass_kg_m']*np.outer(twist,twist))
    return T.T@K@T,T.T@M@T

def build(model,div):
    pts={n['id']:vec(n['xyz_m']) for n in model['nodes']}
    points={**pts};conns=[];lengths={}
    for m in model['members']:
      a,b=pts[m['from']],pts[m['to']]
      count=div if m['kind']=='beam' else 2*div
      ids=[m['from']]+[m['id']+'@'+str(i)+'/'+str(count) for i in range(1,count)]+[m['to']]
      if m['kind']=='beam':
        length=np.linalg.norm(b-a);loc=[a+(b-a)*i/count for i in range(count+1)]
      elif m['kind']=='arc':
        c=vec(m['center_m']);n=unit(m['normal']);r=a-c;R=m['radius_m'];angle=m['sweep_rad']
        assert abs(np.linalg.norm(r)-R)<1e-10 and abs(n@r)<1e-10
        assert abs(np.linalg.norm(b-c)-R)<1e-10
        u=r/R;v=np.cross(n,u)
        loc=[c+R*(u*math.cos(angle*i/count)+v*math.sin(angle*i/count)) for i in range(count+1)]
        assert np.linalg.norm(loc[-1]-b)<1e-10
        length=R*angle
      else:raise ValueError('Unknown reference member')
      lengths[m['id']]=float(length)
      for j in range(1,count):points[ids[j]]=loc[j]
      for j in range(count):conns.append((ids[j],ids[j+1],length/count if m['kind']=='arc' else None))
    # sorted stable physical IDs before mesh-only ones, avoid basis order assumptions
    ids=list(points)
    idx={id:i for i,id in enumerate(ids)}
    n=6*len(ids);K=np.zeros((n,n));M=np.zeros_like(K);spr=np.zeros_like(K)
    pr=mat_props(model['section'],model['material'])
    for a,b,l in conns:
      k,m=elem(points[a],points[b],pr,l)
      dof=[6*idx[a]+i for i in range(6)]+[6*idx[b]+i for i in range(6)]
      K[np.ix_(dof,dof)]+=k;M[np.ix_(dof,dof)]+=m
    fixed=[]
    for r in model['restraints']:
       offset=6*idx[r['node']]
       fixed += [offset+i for i,b in enumerate(r.get('fixed',[False]*6)) if b]
       if 'spring_direction' in r:
           v=unit(r['spring_direction']);assert r['spring_stiffness_n_m']>0
           spr[offset:offset+3,offset:offset+3]+=r['spring_stiffness_n_m']*np.outer(v,v)
    free=np.array([i for i in range(n) if i not in fixed],int);K+=spr
    # Check actual assembled mass via three unit rigid translations.
    actual=[]
    for j in range(3):
       q=np.zeros(n);q[j::6]=1;actual.append(float(q@M@q))
    expected=sum(lengths.values())*pr['mass_kg_m']
    assert max(abs(a/expected-1) for a in actual)<gate['mass_relative']
    return {'ids':ids,'idx':idx,'points':points,'K':K,'M':M,'spr':spr,'free':free,'fixed':fixed,'props':pr,'expected_mass_kg':expected,'assembled_mass_kg_xyz':actual,'member_lengths_m':lengths,'div':div}

def mode_solve(sys,count,stable=True):
    ix=np.ix_(sys['free'],sys['free']);K=sys['K'][ix];M=sys['M'][ix]
    # Equilibrate translational and rotational coordinates using diagonal M;
    # LAPACK's full symmetric generalized eigensolver, with stable-mode
    # inverse subspace refinement and an independent original-matrix residual.
    scaling=1/np.sqrt(np.diag(M))
    Ks=K*scaling[:,None]*scaling[None,:];Ms=M*scaling[:,None]*scaling[None,:]
    eig_all,U_all=eigh(Ks,Ms,driver='gvd')
    eig=eig_all[:count];U=U_all[:,:count]
    if stable:
       factor=cho_factor(Ks)
       for _ in range(3):
          Y=cho_solve(factor,Ms@U)
          w,S=eigh(Y.T@Ms@Y)
          assert min(w)>0
          Y=Y@S@np.diag(1/np.sqrt(w))
          eig,V=eigh(Y.T@Ks@Y)
          U=Y@V
    U=U*scaling[:,None]
    q=np.zeros((len(sys['ids'])*6,count));q[sys['free']]=U
    h=np.sqrt(np.maximum(eig,0))/(2*math.pi)
    zero=np.abs(eig)<(2*math.pi*gate['frequency_near_zero_absolute_hz'])**2
    if stable:
      assert np.all(eig>0) and not np.any(zero),eig
    mf=cho_factor(M)
    resid=[]
    for i in range(count):
      x=U[:,i];a=K@x;b=eig[i]*(M@x);r=a-b
      norm=lambda v:math.sqrt(max(0,float(v@cho_solve(mf,v))))
      # Positive mode quality only; singular modes classified by eigenvalue and
      # retained excluded count. No divide by near-zero scale.
      resid.append(None if zero[i] else norm(r)/(norm(a)+norm(b)))
    orth=float(np.max(abs(U.T@M@U-np.eye(count))))
    if stable:
       assert max(r for r in resid if r is not None)<=gate['normalized_mass_metric_residual'],resid
       assert orth<gate['mass_orthogonality_absolute'],orth
    return {'hz':h.tolist(),'lambda':eig.tolist(),'q':q,'mass_metric_residual':resid,'mass_orthogonality_error':orth,'zero_modes':int(np.count_nonzero(zero))}

def output_modes(sys,mode):
    # full 6-DOF vectors, mass normalized with complete reference-M; candidate
    # may map/normalize at the common sampled xyz before computing MAC.
    return {'mesh_divisions_per_straight':sys['div'],'node_count':len(sys['ids']),'free_dofs':len(sys['free']),'frequency_hz':mode['hz'],'lambda':mode['lambda'],
      'mass_metric_residual':mode['mass_metric_residual'],'mass_orthogonality_error':mode['mass_orthogonality_error'],
      'expected_mass_kg':sys['expected_mass_kg'],'assembled_mass_kg_xyz':sys['assembled_mass_kg_xyz'],'member_lengths_m':sys['member_lengths_m'],
      'node_ids':sys['ids'],'xyz_m':[sys['points'][id].tolist() for id in sys['ids']],'modes_mass_normalized_xyz_rotxyz':mode['q'].T.tolist()}

def static_solve(model,sys):
    F=np.zeros(sys['K'].shape[0])
    for load in model['static_loads']:
       i=6*sys['idx'][load['node']];F[i:i+6]+=vec(load.get('force_n',[0]*3)+load.get('moment_nm',[0]*3))
    solve=sys['free'];u=np.zeros_like(F);u[solve]=np.linalg.solve(sys['K'][np.ix_(solve,solve)],F[solve]);R=sys['K']@u-F;ground_spring=-sys['spr']@u
    support_reaction=np.zeros_like(F);support_reaction[sys['fixed']]=R[sys['fixed']];support_reaction+=ground_spring
    total=F+support_reaction
    def resultant(v):
       sum_f=np.zeros(3);sum_m=np.zeros(3)
       for i,id in enumerate(sys['ids']):
          f=v[6*i:6*i+3];m=v[6*i+3:6*i+6]
          sum_f+=f;sum_m+=m+np.cross(sys['points'][id],f)
       return sum_f,sum_m
    rf,rm=resultant(total);af,am=resultant(F);sf,sm=resultant(support_reaction)
    fscale=max(sum(np.linalg.norm(F[6*i:6*i+3]) for i in range(len(sys['ids']))),1)
    arm=max(np.linalg.norm(p) for p in sys['points'].values())
    fbalance=float(np.linalg.norm(rf)/fscale);mbalance=float(np.linalg.norm(rm)/max(arm*fscale,1))
    assert max(fbalance,mbalance)<=gate['reaction_balance_normalized'],(fbalance,mbalance)
    nodal=lambda v:{id:v[6*sys['idx'][id]:6*sys['idx'][id]+6].tolist() for id in [n['id'] for n in model['nodes']]}
    return {'displacement_rot_rad':nodal(u),'support_reaction_on_pipe':nodal(support_reaction),'load_on_support':nodal(-support_reaction),'applied_force_n':af.tolist(),'support_force_on_pipe_n':sf.tolist(),'applied_moment_about_global_origin_nm':am.tolist(),'support_moment_about_global_origin_nm':sm.tolist(),'force_balance_normalized':fbalance,'moment_balance_normalized':mbalance}

def rel(a,b):return abs(a/b-1)
def close(a,b,t):assert rel(a,b)<=t,(a,b,rel(a,b),t)
def mac(a,b,M):
 return float(abs(a@M@b)**2/((a@M@a)*(b@M@b)))
def subspace(U,V,M):
 # Symmetric orthonormalization in the physical reference generalized mass;
 # squared singular values are orientation/sign/order invariant.
 def whiten(X):
   w,S=eigh(X.T@M@X);return X@S@np.diag(1/np.sqrt(w))@S.T
 return np.linalg.svd(whiten(U).T@M@whiten(V),compute_uv=False)**2

def uniform_model(kind,wet):
 u=cfg['uniform'];L=u['length_m'];nodes=[{'id':'LEFT','xyz_m':[0,0,0]},{'id':'MID','xyz_m':[L/2,0,0]},{'id':'RIGHT','xyz_m':[L,0,0]}]
 fix=[{'node':'LEFT','fixed':[True]*6}]
 if kind=='simply_supported':fix=[{'node':'LEFT','fixed':[True,True,True,True,False,False]},{'node':'RIGHT','fixed':[False,True,True,False,False,False]}]
 if kind=='fixed_fixed':fix += [{'node':'RIGHT','fixed':[True]*6}]
 model={'nodes':nodes,'members':[{'id':'P1','kind':'beam','from':'LEFT','to':'MID'},{'id':'P2','kind':'beam','from':'MID','to':'RIGHT'}],
   'section':{'od_m':u['od_m'],'wall_m':u['wall_m']},'material':{'young_pa':u['young_pa'],'poisson':u['poisson'],'solid_density_kg_m3':u['solid_density_kg_m3'],'fluid_density_kg_m3':u['filled_density_kg_m3'] if wet else 0},'restraints':fix,'static_loads':[{'node':'MID' if kind=='simply_supported' else 'RIGHT','force_n':[0,-u['tip_or_midspan_load_n'],0]}]}
 return model
def main():
    u=cfg['uniform'];root_eq={'cantilever':lambda x:math.cos(x)*math.cosh(x)+1,'fixed_fixed':lambda x:math.cos(x)*math.cosh(x)-1}
    beta={'simply_supported':[math.pi,2*math.pi,3*math.pi],'cantilever':[brentq(root_eq['cantilever'],a,b) for a,b in [(1,3),(4,6),(7,9)]],'fixed_fixed':[brentq(root_eq['fixed_fixed'],a,b) for a,b in [(4,6),(7,9),(10,12)]]}
    uniform_results=[];seed1=next(x for x in seed['benchmarks'] if x['id']=='B-FIT-01')['expected'];seed2=next(x for x in seed['benchmarks'] if x['id']=='B-FIT-02')['expected'];repeat_check=None;static_results=[]
    for kind,betas in beta.items():
     for wet in [False,True]:
        model=uniform_model(kind,wet);props=mat_props(model['section'],model['material'])
        expected_pairs=[b*b/(2*math.pi*u['length_m']**2)*math.sqrt(props['E_pa']*props['I_m4']/props['mass_kg_m']) for b in betas for _ in range(2)]
        close(expected_pairs[0],seed1['filled_hz' if wet else 'dry_hz'][kind],1e-10)
        close(props['mass_kg_m'],seed1['filled_kg_m' if wet else 'dry_kg_m'],1e-12)
        levels=[]
        for n in u['mesh_levels']:
           # two half-length members; input levels denote total beam subdivisions.
           sys=build(model,n//2);m=mode_solve(sys,u['mode_count'])
           err=[rel(a,b) for a,b in zip(m['hz'],expected_pairs)]
           levels.append({'total_elements':n,'frequency_hz':m['hz'],'max_relative_analytic_error':max(err),'mass_metric_residual':m['mass_metric_residual'],'mass_kg':sys['assembled_mass_kg_xyz'][0],'mass_orthogonality_error':m['mass_orthogonality_error']})
        mesh_change=max(rel(a,b) for a,b in zip(levels[-1]['frequency_hz'],levels[-2]['frequency_hz']))
        assert mesh_change<=gate['max_final_mesh_change'] and levels[-1]['max_relative_analytic_error']<=gate['frequency_relative_analytic_or_same_ideal_model']
        uniform_results.append({'boundary':kind,'filled':wet,'analytic_frequency_hz':expected_pairs,'expected_mass_kg':props['mass_kg_m']*u['length_m'],'levels':levels,'max_final_mesh_change':mesh_change})
        if kind=='cantilever' and not wet:
           U=m['q'][:,:2];theta=math.pi/4;mix=np.array([[math.cos(theta),-math.sin(theta)],[math.sin(theta),math.cos(theta)]])
           V=U@mix;pairwise=[mac(U[:,i],V[:,i],sys['M']) for i in range(2)];sc=subspace(U,V,sys['M'])
           assert min(sc)>=gate['repeated_mode_subspace_squared_cosine_minimum'] and max(pairwise)<gate['mac_minimum_distinct_mode']
           repeat_check={'original_frequency_hz':m['hz'][:2],'deliberate_basis_rotation_degrees':45,'individual_mac_diagonal':pairwise,'paired_subspace_squared_cosines':sc.tolist(),'reference_nodes':sys['ids'],'reference_xyz_m':[sys['points'][id].tolist() for id in sys['ids']],'reference_mass_normalized_pair':U.T.tolist()}
        if not wet and kind in ['cantilever','simply_supported']:
           s=static_solve(model,sys);delta=s['displacement_rot_rad']['RIGHT' if kind=='cantilever' else 'MID'][1]
           close(abs(delta),seed2['cantilever_tip_m' if kind=='cantilever' else 'ss_midspan_m'],gate['static_displacement_and_nominal_stress_relative'])
           if kind=='cantilever':
              close(s['support_reaction_on_pipe']['LEFT'][1],u['tip_or_midspan_load_n'],1e-8);close(s['support_reaction_on_pipe']['LEFT'][5],seed2['cantilever_root_moment_nm'],1e-8)
              nominal=abs(s['support_reaction_on_pipe']['LEFT'][5])*props['od_m']/(2*props['I_m4']);close(nominal,seed2['cantilever_root_stress_pa'],gate['static_displacement_and_nominal_stress_relative'])
              s['nominal_root_bending_stress_pa']=nominal
           else:
              for id in ['LEFT','RIGHT']:close(s['support_reaction_on_pipe'][id][1],seed2['ss_reaction_each_n'],1e-8)
              s['nominal_midspan_moment_nm']=s['support_reaction_on_pipe']['LEFT'][1]*u['length_m']/2;close(s['nominal_midspan_moment_nm'],seed2['ss_midspan_moment_nm'],1e-8)
           static_results.append({'boundary':kind,'closed_form_reference':seed2,'actual':s})

    # Nonplanar arc frame: independent quadrature FE levels and exact true arc mass.
    model=cfg['frame3d'];levels=[]
    for d in model['mesh_levels']:
     sys=build(model,d);m=mode_solve(sys,model['mode_count']);levels.append(output_modes(sys,m))
    change=max(rel(a,b) for a,b in zip(levels[-1]['frequency_hz'],levels[-2]['frequency_hz']))
    assert change<=gate['max_final_mesh_change'],change
    stat=static_solve(model,sys)
    # Signed coordinate rotation: independent reassembly, directions/loads rotated
    # as physical vectors. Transform modal vectors back before reference mass MAC.
    from copy import deepcopy
    rz=lambda a:np.array([[math.cos(a),-math.sin(a),0],[math.sin(a),math.cos(a),0],[0,0,1.]])
    ry=lambda a:np.array([[math.cos(a),0,math.sin(a)],[0,1,0],[-math.sin(a),0,math.cos(a)]])
    rx=lambda a:np.array([[1,0,0],[0,math.cos(a),-math.sin(a)],[0,math.sin(a),math.cos(a)]])
    ax,ay,az=map(math.radians,model['rigid_rotation_degrees']);R=rz(az)@ry(ay)@rx(ax)
    rot=deepcopy(model)
    for n in rot['nodes']:n['xyz_m']=(R@vec(n['xyz_m'])).tolist()
    for a in rot['members']:
     if a['kind']=='arc':a['center_m']=(R@vec(a['center_m'])).tolist();a['normal']=(R@vec(a['normal'])).tolist()
    for r in rot['restraints']:
     if 'spring_direction' in r:r['spring_direction']=(R@vec(r['spring_direction'])).tolist()
    for a in rot['static_loads']:
     a['force_n']=(R@vec(a['force_n'])).tolist();a['moment_nm']=(R@vec(a['moment_nm'])).tolist()
    rot_sys=build(rot,model['mesh_levels'][-1]);rot_modes=mode_solve(rot_sys,model['mode_count'])
    assert rot_sys['ids']==sys['ids']
    transform=np.kron(np.eye(2*len(sys['ids'])),R.T)
    qback=transform@rot_modes['q']
    macs=[mac(m['q'][:,i],qback[:,i],sys['M']) for i in range(model['mode_count'])]
    rot_freq_error=max(rel(a,b) for a,b in zip(rot_modes['hz'],m['hz']))
    assert rot_freq_error<=gate['rotation_invariance_frequency_relative'] and min(macs)>=gate['rotation_invariance_mac_minimum'],(rot_freq_error,macs)
    rot_static=static_solve(rot,rot_sys)
    for id,value in stat['displacement_rot_rad'].items():
     back=np.kron(np.eye(2),R.T)@vec(rot_static['displacement_rot_rad'][id]);assert np.linalg.norm(back-vec(value))<=1e-8*max(1,np.linalg.norm(value))
    # Permute input order and reassemble; stable physical mapping, no results hidden.
    permuted=deepcopy(model);permuted['nodes'].reverse();permuted['members'].reverse();permuted['restraints'].reverse()
    per_sys=build(permuted,model['mesh_levels'][-1]);per_m=mode_solve(per_sys,model['mode_count'])
    per_error=max(rel(a,b) for a,b in zip(per_m['hz'],m['hz']));assert per_error<=gate['rotation_invariance_frequency_relative']
    # Independent analytic rigid-motion nullspace (the correct mode-count oracle
    # for singular structural models). The raw low eigenvalues from a dense
    # generalized eigensolve may straddle the absolute zero band through roundoff;
    # establish nullspace from physical rigid displacements and support rows instead.
    def rigid_nullspace(model,sys,expected_count):
        n=len(sys['ids']);rigid=np.zeros((6*n,6))
        for i,id in enumerate(sys['ids']):
            point=sys['points'][id]
            rigid[6*i:6*i+3,0:3]=np.eye(3)
            rigid[6*i:6*i+3,3:6]=np.column_stack([np.cross(a,point) for a in np.eye(3)])
            rigid[6*i+3:6*i+6,3:6]=np.eye(3)
        restrictions=[]
        for a in model['restraints']:
            i=6*sys['idx'][a['node']]
            restrictions.extend(rigid[i+j] for j,b in enumerate(a.get('fixed',[False]*6)) if b)
            if 'spring_direction' in a:restrictions.append(vec(a['spring_direction'])@rigid[i:i+3])
        basis=null_space(np.asarray(restrictions).reshape((-1,6))) if restrictions else np.eye(6)
        U=rigid@basis
        assert U.shape[1]==expected_count
        # Dimensionless, backward-error check of each explicit rigid vector.
        residual=[float(np.linalg.norm(sys['K']@x)/(np.linalg.norm(sys['K'],ord='fro')*np.linalg.norm(x))) for x in U.T]
        assert max(residual)<=1e-12,residual
        raw=mode_solve(sys,expected_count+2,stable=False)
        sc=subspace(U,raw['q'][:,:expected_count],sys['M'])
        assert min(sc)>=gate['repeated_mode_subspace_squared_cosine_minimum'],sc
        return {'expected_analytic_rigid_modes':expected_count,'rigid_basis_dimension':U.shape[1],'normalized_rigid_residual':residual,'raw_dense_signed_eigenvalues':raw['lambda'],'raw_dense_count_in_frozen_absolute_zero_band':raw['zero_modes'],'raw_low_mode_subspace_squared_cosines':sc.tolist(),'note':'Analytic rigid-motion basis exact; raw eigensolver zero-band counting can lose modes due to roundoff. Never approve a supported analysis based on presence of positive elastic eigenvalues alone.'}
    # Removal of anchor leaves exactly four zero rigid motions with two scalar springs.
    unstable=deepcopy(model);unstable['restraints']=[r for r in unstable['restraints'] if r['node']!='ROOT']
    unst_sys=build(unstable,4);unst_reference=rigid_nullspace(unstable,unst_sys,4)
    unst_reference['disposition']='NUMERICAL_INVALID_OR_UNASSESSED'
    free=deepcopy(model);free['restraints']=[]
    free_sys=build(free,4);free_reference=rigid_nullspace(free,free_sys,6)
    free_reference['disposition']='Free rigid-body modes explicitly classified; not accepted supported operating modes'
    result={'schema':'CFDEI-R08-independent-reference-output/1','input_sha256':sha(raw),'analytic_seed_source_sha256':seed['source_sha256'],'scope':'Independent synthetic ideal EB verification only; no candidate replay, field validation, actual operating supports, corrected pressure, code elbow flexibility or engineering release',
     'gate':gate,'uniform':uniform_results,'static':static_results,'degenerate_mode_comparator':repeat_check,'frame3d':{
       'levels':levels,'max_final_mesh_change':change,'static':stat,
       'rotated':{'matrix':R.tolist(),'frequency_hz':rot_modes['hz'],'max_relative_frequency_error':rot_freq_error,'mapped_mac':macs,'static':rot_static},
       'permutation':{'frequency_hz':per_m['hz'],'max_relative_frequency_error':per_error},
       'anchor_removed':unst_reference,'free_free':free_reference
     },'negative_vectors':cfg['negative_vectors'],'engineering_qualified':False}
    (ROOT/'r08-expected.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({'input_sha256':result['input_sha256'],'uniform':[{'boundary':r['boundary'],'filled':r['filled'],'f1_hz':r['analytic_frequency_hz'][0],'max_error':r['levels'][-1]['max_relative_analytic_error'],'mesh_change':r['max_final_mesh_change']} for r in uniform_results],'frame3d':{'hz':levels[-1]['frequency_hz'],'expected_mass_kg':levels[-1]['expected_mass_kg'],'mesh_change':change,'rotation_error':rot_freq_error,'min_mac':min(macs),'permutation_error':per_error,'anchor_removed_zero_modes':unst_reference['rigid_basis_dimension'],'free_free_zero_modes':free_reference['rigid_basis_dimension']},'pairwise_mac':repeat_check['individual_mac_diagonal'],'subspace':repeat_check['paired_subspace_squared_cosines']},indent=2))

if __name__=='__main__':main()
