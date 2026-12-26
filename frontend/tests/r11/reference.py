#!/usr/bin/env python3
"""Independent lossless 1-D acoustic oracle. No application/repository imports.

Peak phasors use exp(+i omega t). On each edge of length L with orientation a->b,
pressure p and signed volume flow U obey the exact lossless transmission-line
matrix. A second linear system in travelling-wave amplitudes independently
checks forced complex pressure, flow and positive real power conservation.
Modal solution uses independent Galerkin shape integrals and LAPACK symmetric
generalized eigensolves; compare with closed-form/characteristic roots.
"""
from __future__ import annotations
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import numpy as np
from scipy import linalg
from scipy.optimize import brentq
from scipy.sparse import coo_matrix

ROOT=Path(__file__).resolve().parent
class Refusal(Exception):
    def __init__(self,status,reason):
        super().__init__(reason); self.status=status

def require(ok,status,reason):
    if not ok: raise Refusal(status,reason)
def finite(x): return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)
def positive(x): return finite(x) and x>0
def complex_pair(x, label):
    require(isinstance(x,list) and len(x)==2 and all(finite(y) for y in x),'INPUT_MISSING',label+' requires explicit finite real/imaginary phasor')
    return complex(*x)
def pair(x): return [float(x.real),float(x.imag)]
def normalize_case(raw,common,forced):
    c={**common,**raw}
    require(c.get('geometry_reviewed') is True and c.get('boundary_reviewed') is True and bool(c.get('property_basis')) and bool(c.get('boundary_basis')),'INPUT_MISSING','Reviewed geometry, properties and boundaries required')
    require(c.get('phase') in ('gas','liquid'),'DOMAIN_INVALID','Single-phase lossless acoustic oracle only')
    require(c.get('mean_flow_m_s')==0 and c.get('loss_model')=='none','DOMAIN_INVALID','No qualified mean-flow or distributed-loss model in this oracle')
    nodes=[]
    for n in c['nodes']:
        if forced:
            require(isinstance(n,dict) and 'id' in n and 'kind' in n,'INPUT_MISSING','Node/terminal identity and type')
            n=dict(n); kind=n['kind']
            require(kind in ('junction','open','rigid','impedance','prescribed_pressure'),'DOMAIN_INVALID','Unsupported forced terminal type')
            n['QIn']=complex_pair(n.get('QIn',[0,0]),'Source '+n['id'])
            if kind=='impedance':
                n['impedance']=complex_pair(n.get('impedance'),'Termination '+n['id'])
                require(n['impedance'].real>=0 and abs(n['impedance'])>0,'DOMAIN_INVALID','Only nonzero passive impedance at a specified frequency')
            if kind=='prescribed_pressure':
                n['pressure']=complex_pair(n.get('pressure'),'Pressure source '+n['id'])
            require(not(kind in ('open','prescribed_pressure') and n['QIn']!=0),'DOMAIN_INVALID','Cannot combine prescribed pressure and independent nodal volume-flow injection')
            nodes.append(n)
        else:
            require(len(n)==2 and n[1] in ('junction','open','rigid'),'DOMAIN_INVALID','Only pressure-release, rigid and ideal junction modal conditions')
            nodes.append({'id':n[0],'kind':n[1]})
    ids=[n['id'] for n in nodes]
    require(all(isinstance(i,str) and i for i in ids) and len(ids)==len(set(ids)) and len(ids)>=2,'INVALID_INPUT','Unique nonempty node IDs required')
    edges=[];edge_ids=set();adj={n:set() for n in ids}
    for rec in c['edges']:
        require(len(rec)==7,'INPUT_MISSING','Edge ID, endpoints, length, area, density, sound speed required')
        i,a,b,L,A,rho,sound=rec
        require(all(x is not None for x in rec),'INPUT_MISSING','Incomplete physical edge data')
        require(i not in edge_ids and a in adj and b in adj and a!=b,'INVALID_INPUT','Unique edge and valid distinct endpoints required')
        require(all(positive(x) for x in (L,A,rho,sound)),'INVALID_INPUT','Positive finite L/A/rho/c required')
        edge_ids.add(i);adj[a].add(b);adj[b].add(a)
        edges.append({'id':i,'a':a,'b':b,'L':L,'A':A,'rho':rho,'c':sound,'Z':rho*sound/A})
    require(bool(edges),'INVALID_INPUT','No acoustic edge')
    todo=[ids[0]];seen=set()
    while todo:
        x=todo.pop()
        if x in seen:continue
        seen.add(x);todo.extend(adj[x]-seen)
    require(len(seen)==len(ids),'DOMAIN_INVALID','Disconnected scope must be explicitly re-adopted or refused')
    require(all((n['kind']=='junction') or len(adj[n['id']])==1 for n in nodes),'DOMAIN_INVALID','Terminal boundary cannot silently constrain an interior junction')
    if forced:
        require(positive(c.get('frequency_hz')),'DOMAIN_INVALID','Finite positive forcing frequency required; DC not this phasor model')
        require(any(n['QIn']!=0 or (n['kind']=='prescribed_pressure' and abs(n['pressure'])>0) for n in nodes),'INPUT_MISSING','Explicit nonzero source evidence required')
    else:
        require(isinstance(c.get('positive_modes'),int) and not isinstance(c.get('positive_modes'),bool) and c['positive_modes']>0,'INVALID_INPUT','Positive requested mode count required')
    return {**c,'nodes':nodes,'edges':edges}

def modal_exact(c):
    a=c['analytic']; kind=a['kind']; es=c['edges']; out={}
    if kind in ('open_rigid','open_open','rigid_rigid','equal_star'):
        f=np.array(a['frequencies_hz'],float)
    elif kind=='equal_length_area_step':
        e1,e2=es
        assert e1['L']==e2['L'] and e1['c']==e2['c']
        theta=math.atan(math.sqrt(e2['Z']/e1['Z']))
        f=e1['c']/(2*math.pi*e1['L'])*np.array([theta,math.pi-theta,math.pi+theta,2*math.pi-theta])
        out.update(theta_rad=theta,root_equation='tan²(kL) = Z2/Z1')
    elif kind=='unequal_star_cotangent':
        # At a common pressure P, each pressure-release arm is
        # P*sin(k*(L-x))/sin(k*L), and Uout=-i*P*cot(kL)/Z.
        def fun(freq):
            return sum(1/e['Z']/math.tan(2*math.pi*freq*e['L']/e['c']) for e in es)
        hi=a['max_search_hz']
        poles=[0.0,hi]
        for e in es:
            step=e['c']/(2*e['L'])
            poles.extend(i*step for i in range(1,math.floor(hi/step)+1) if i*step<hi)
        poles=sorted(set(poles));roots=[];brackets=[]
        for x,y in zip(poles[:-1],poles[1:]):
            eps=min(1e-7,(y-x)*1e-6); left=x+eps;right=y-eps
            if fun(left)*fun(right)<0:
                t=brentq(fun,left,right,xtol=a['root_xtol_hz']);roots.append(t);brackets.append([left,right])
            if len(roots)>=c['positive_modes']:break
        assert len(roots)==c['positive_modes']
        f=np.array(roots);out.update(root_equation='sum(cot(2*pi*f*L_i/c_i)/Z_i)=0',pole_brackets_hz=brackets,normalized_root_residuals=[float(abs(fun(v))/sum(1/e['Z'] for e in es)) for v in roots])
    else:raise AssertionError(kind)
    return f,out

def assemble_modal(c,subdivisions):
    # Two-node linear shape integrals on physical length h:
    # K=A/rho * integral(N'_i N'_j), M=A/(rho*c^2)* integral(N_i N_j)
    # Uniform pressure and volume-flow continuity are both natural at junctions.
    g={n['id']:i for i,n in enumerate(c['nodes'])};nextdof=len(g); records=[]
    kr=[];kc=[];kv=[];mv=[]
    for e in c['edges']:
        indices=[g[e['a']],*range(nextdof,nextdof+subdivisions-1),g[e['b']]]
        nextdof+=subdivisions-1;records.append((e,indices))
        h=e['L']/subdivisions
        ke=(e['A']/e['rho']/h)*np.array([[1.,-1.],[-1.,1.]])
        me=(e['A']/e['rho']/e['c']**2*h/6)*np.array([[2.,1.],[1.,2.]])
        for a,b in zip(indices[:-1],indices[1:]):
            for i,I in enumerate([a,b]):
                for j,J in enumerate([a,b]):
                    kr.append(I);kc.append(J);kv.append(ke[i,j]);mv.append(me[i,j])
    k=coo_matrix((kv,(kr,kc)),shape=(nextdof,nextdof)).tocsr()
    m=coo_matrix((mv,(kr,kc)),shape=(nextdof,nextdof)).tocsr()
    fixed={g[n['id']] for n in c['nodes'] if n['kind']=='open'}
    free=np.array([i for i in range(nextdof) if i not in fixed])
    return k[free][:,free].toarray(),m[free][:,free].toarray(),free,records,nextdof,g

def sampled_analytic_shape(c,f,mode_idx,x,e):
    k=2*math.pi*f/e['c']; kind=c['analytic']['kind']
    if kind in ('open_rigid','open_open'):return np.sin(k*x)
    if kind=='rigid_rigid':return np.cos(k*x)
    if kind=='unequal_star_cotangent' or (kind=='equal_star' and mode_idx not in (1,2)):
        return np.sin(k*(e['L']-x))/math.sin(k*e['L'])
    if kind=='equal_length_area_step':
        # Independent exact transfer with P(0)=0, U(0)=i, yielding real pressure.
        if e['id']==c['edges'][0]['id']:return e['Z']*np.sin(k*x)
        e0=c['edges'][0]; th=k*e0['L']
        return e0['Z']*math.sin(th)*np.cos(k*x)+e['Z']*math.cos(th)*np.sin(k*x)
    raise AssertionError('No unique analytic eigenvector for repeated mode')

def projection_vector(c,f,mode_idx,records,count,free,repeat_coeff=None):
    v=np.zeros(count)
    for j,(e,indices) in enumerate(records):
        x=np.linspace(0,e['L'],len(indices))
        y=repeat_coeff[j]*np.sin(2*math.pi*f/e['c']*x) if repeat_coeff is not None else sampled_analytic_shape(c,f,mode_idx,x,e)
        v[indices]=y
    return v[free]

def mass_subspace_mac(ref,basis,m):
    gram=ref.T@m@ref
    chol=linalg.cholesky(gram,lower=True)
    ref=ref@linalg.solve_triangular(chol.T,np.eye(len(chol)),lower=False)
    # Basis from generalized eigh is mass-orthonormal.
    return np.linalg.svd(ref.T@m@basis,compute_uv=False)**2

def modal_reference(c,gates):
    f_exact,extra=modal_exact(c); n=c['positive_modes']; assert len(f_exact)==n
    expected_zero=c['expected_zero_modes']
    assert expected_zero==(0 if any(b['kind']=='open' for b in c['nodes']) else 1)
    levels=[]
    for subdivisions in c['mesh_levels']:
        k,m,free,records,count,node_ix=assemble_modal(c,subdivisions)
        require(len(free)>=n+expected_zero,'NUMERICAL_INVALID','Insufficient free pressure DOFs for requested positive modes')
        # Nullspace threshold is tied to independent matrix scale and separately
        # verified against the modeled constant-pressure vector.
        scale=float(max(np.diag(k)/np.diag(m)));zero_tol=max(1e-9,scale*1e-11)
        vals,V=linalg.eigh(k,m,subset_by_index=[0,min(len(free)-1,n+expected_zero+1)],driver='gvx')
        assert not np.any(vals < -zero_tol)
        zcount=int(np.count_nonzero(abs(vals)<=zero_tol));assert zcount==expected_zero
        if zcount:
            const=np.ones(len(free));assert np.linalg.norm(k@const)<np.linalg.norm(k)*1e-10
        pos=np.flatnonzero(vals>zero_tol);assert len(pos)>=n
        selected=pos[:n];lam=vals[selected];V=V[:,selected];freq=np.sqrt(lam)/(2*math.pi)
        chol=linalg.cholesky(m,lower=True)
        residual=[]
        for j,v in enumerate(V.T):
            # Actual original K,M residual, whitened with Cholesky M=L L^T.
            lhs=k@v;rhs=lam[j]*(m@v)
            R=linalg.solve_triangular(chol,lhs-rhs,lower=True)
            denominator=np.linalg.norm(linalg.solve_triangular(chol,lhs,lower=True))+abs(lam[j])*np.linalg.norm(chol.T@v)
            residual.append(float(np.linalg.norm(R)/denominator))
        G=V.T@m@V
        diag=float(np.max(np.abs(np.diag(G)-1)));off=float(np.max(np.abs(G-np.diag(np.diag(G)))))
        assert max(residual)<=gates['mass_scaled_eigen_residual'];assert diag<=gates['mass_orthogonality_max_off_diagonal'] and off<=gates['mass_orthogonality_max_off_diagonal']
        samples=[];mac=[]
        repeats=c['analytic'].get('repeated_positive_mode_indices_zero_based',[])
        full=np.zeros((count,n));full[free,:]=V
        for j in range(n):
            v=full[:,j];v=v/max(abs(v))
            samples.append({'positive_mode_index':j+1,'node_pressure_normalized':{id:float(v[i]) for id,i in node_ix.items()},'edge_pressure_normalized_samples':{e['id']:{'station_m':[float(e['L']*t) for t in (0,.25,.5,.75,1)],'pressure':[float(v[ix[round(subdivisions*t)]]) for t in (0,.25,.5,.75,1)]} for e,ix in records}})
            if j in repeats:continue
            ref=projection_vector(c,f_exact[j],j,records,count,free)
            mac.append({'positive_mode_index':j+1,'mass_mac':float(mass_subspace_mac(ref[:,None],V[:,j:j+1],m)[0])})
        subspace=[]
        if repeats:
            assert c['analytic']['kind']=='equal_star' and len(repeats)==2
            # p_j(x)=a_j sin(pi*x/L); a1+a2+a3=0. Compare the whole
            # degenerate subspace, never force a particular eigenvector order/sign.
            refs=np.column_stack([projection_vector(c,f_exact[repeats[0]],repeats[0],records,count,free,coeff) for coeff in ([1,-1,0],[1,1,-2])])
            subspace=[float(x) for x in mass_subspace_mac(refs,V[:,repeats],m)]
        lev={'elements_per_edge':subdivisions,'free_pressure_dofs':len(free),'zero_mode_count':zcount,'positive_frequencies_hz':freq.tolist(),'max_relative_error_vs_analytic':float(max(abs(freq-f_exact)/f_exact)),'mode_scaled_residuals':residual,'max_mass_orthogonality_off_diagonal':off,'max_mass_normalization_error':diag,'isolated_mode_reference_mac':mac,'repeated_subspace_mac':subspace,'normalized_pressure_shape_samples':samples}
        levels.append(lev)
    last,prev=levels[-1],levels[-2]; f=np.array(last['positive_frequencies_hz']); mesh=float(max(abs(f-np.array(prev['positive_frequencies_hz']))/f))
    assert last['max_relative_error_vs_analytic']<=gates['analytical_fe_positive_frequency_relative']
    assert mesh<=gates['last_fe_mesh_change_relative']
    if last['repeated_subspace_mac']: assert min(last['repeated_subspace_mac'])>=gates['repeated_subspace_mac']
    assert all(x['mass_mac']>=gates['repeated_subspace_mac'] for x in last['isolated_mode_reference_mac'])
    return {'id':c['id'],'description':c['description'],'scope':'lossless metric graph pressure eigenmodes','analytic_positive_frequencies_hz':f_exact.tolist(),'exact_expected_zero_modes':expected_zero,'exact_reference':extra,'levels':levels,'final_mesh_change':mesh,
            'comparison_rule':'Use analytical positive frequencies; independently converged FE mode residual/shape checks. Mode amplitude arbitrary, sign invariant. Repeated pair compare subspace rather than individual eigenvector.'}

def forcing_layout(c):
    nodes=c['nodes'];edges=c['edges'];ni={n['id']:i for i,n in enumerate(nodes)};N=len(nodes);E=len(edges);w=2*math.pi*c['frequency_hz']
    P0=c['reference_pressure_pa']; Z0=edges[0]['Z'];U0=P0/Z0
    return nodes,edges,ni,N,E,w,P0,Z0,U0

def system_solve(A,b):
    cond=float(np.linalg.cond(A))
    require(math.isfinite(cond) and cond<=1e12,'NUMERICAL_INVALID','Normalized forced system singular or ill-conditioned (lossless resonance); no arbitrary damping')
    x=linalg.solve(A,b,assume_a='gen')
    require(np.isfinite(x).all(),'NUMERICAL_INVALID','Nonfinite forced solution')
    res=float(np.linalg.norm(A@x-b)/(np.linalg.norm(A)*np.linalg.norm(x)+np.linalg.norm(b)+1e-300))
    return x,cond,res

def transfer_forced(c):
    nodes,edges,ni,N,E,w,P0,Z0,U0=forcing_layout(c)
    A=np.zeros((N+2*E,N+2*E),complex);rhs=np.zeros(N+2*E,complex)
    # Unknowns [p_node/P0, U0/Uref, UL/Uref per edge].
    # Direct state transfer:
    # p_b=cos(kL)*p_a - i Z sin(kL)*U_a
    # U_b=-i sin(kL)/Z*p_a + cos(kL)*U_a.
    for j,e in enumerate(edges):
        u=N+2*j;v=u+1;row=2*j
        kL=w*e['L']/e['c'];co=math.cos(kL);si=math.sin(kL);za=e['Z']/Z0
        A[row,ni[e['b']]]=1;A[row,ni[e['a']]]-=co;A[row,u]+=1j*za*si
        A[row+1,v]=1;A[row+1,ni[e['a']]]+=1j*si/za;A[row+1,u]-=co
    for i,n in enumerate(nodes):
        row=2*E+i
        if n['kind'] in ('open','prescribed_pressure'):
            A[row,i]=1;rhs[row]=(n.get('pressure',0))/P0;continue
        for j,e in enumerate(edges):
            if e['a']==n['id']:A[row,N+2*j]+=1
            if e['b']==n['id']:A[row,N+2*j+1]-=1
        if n['kind']=='impedance':A[row,i]+=Z0/n['impedance']
        rhs[row]=n['QIn']/U0
    x,cond,res=system_solve(A,rhs)
    return {'p':{n['id']:x[i]*P0 for i,n in enumerate(nodes)},'U':{e['id']:(x[N+2*j]*U0,x[N+2*j+1]*U0) for j,e in enumerate(edges)},'condition':cond,'residual':res}

def traveling_wave_forced(c):
    nodes,edges,ni,N,E,w,P0,Z0,U0=forcing_layout(c)
    A=np.zeros((N+2*E,N+2*E),complex);rhs=np.zeros(N+2*E,complex)
    # Unknowns [p_node/P0, outgoing pressure wave at both ends /P0].
    # Incoming opposite wave at that end is outgoing*exp(-ikL).  Continuity
    # fixes p=a+b; outward flow is (out-in)/Z.  This is independent of the
    # transfer-matrix state formulation even at sin(kL)=0.
    phases=[]
    for j,e in enumerate(edges):
        a=N+2*j;b=a+1;row=2*j;q=np.exp(-1j*w*e['L']/e['c']);phases.append(q)
        A[row,ni[e['a']]]=1;A[row,a]=-1;A[row,b]=-q
        A[row+1,ni[e['b']]]=1;A[row+1,b]=-1;A[row+1,a]=-q
    for i,n in enumerate(nodes):
        row=2*E+i
        if n['kind'] in ('open','prescribed_pressure'):
            A[row,i]=1;rhs[row]=(n.get('pressure',0))/P0;continue
        for j,e in enumerate(edges):
            q=phases[j];za=e['Z']/Z0;a=N+2*j;b=a+1
            if e['a']==n['id']:A[row,a]+=1/za;A[row,b]-=q/za
            if e['b']==n['id']:A[row,b]+=1/za;A[row,a]-=q/za
        if n['kind']=='impedance':A[row,i]+=Z0/n['impedance']
        rhs[row]=n['QIn']/U0
    x,cond,res=system_solve(A,rhs)
    p={n['id']:x[i]*P0 for i,n in enumerate(nodes)}
    U={};waves={}
    for j,e in enumerate(edges):
        a=x[N+2*j]*P0;b=x[N+2*j+1]*P0;q=phases[j];Z=e['Z']
        U[e['id']]=((a-b*q)/Z,(a*q-b)/Z)
        waves[e['id']]={'forward_at_from':a,'backward_at_from':b*q,'forward_at_to':a*q,'backward_at_to':b}
    return {'p':p,'U':U,'waves':waves,'condition':cond,'residual':res}

def power(p,U):return float(.5*(p*np.conj(U)).real)
def phasor_metrics(c,s):
    nodes,edges,ni,N,E,w,P0,Z0,Uref=forcing_layout(c);Pref=P0*Uref/2
    junctions={n['id']:0j for n in nodes};edge_data={}
    for e in edges:
        a,b=e['a'],e['b'];p0,pL=s['p'][a],s['p'][b];U0,UL=s['U'][e['id']];junctions[a]+=U0;junctions[b]-=UL
        edge_data[e['id']]={'orientation':[a,b],'length_m':e['L'],'characteristic_Z_pa_s_per_m3':e['Z'],'p_from_pa':pair(p0),'p_to_pa':pair(pL),'U_from_m3_s':pair(U0),'U_to_m3_s':pair(UL),'real_power_into_from_W':power(p0,U0),'real_power_leaving_to_W':power(pL,UL),'lossless_power_residual_W':power(p0,U0)-power(pL,UL)}
    nd={};Psource=0.;Ploads=0.;balances=[]
    for n in nodes:
        id=n['id'];p=s['p'][id];out=junctions[id];load=p/n['impedance'] if n['kind']=='impedance' else 0j
        # For known pressure (including p=0), reaction flow provides source
        # balance; otherwise the prescribed source Q is the balance target.
        supplied=out+load if n['kind'] in ('open','prescribed_pressure') else n['QIn']
        err=out+load-supplied;Pin=power(p,supplied);Pdiss=power(p,load)
        Psource+=Pin;Ploads+=Pdiss
        if n['kind'] not in ('open','prescribed_pressure'):balances.append(float(abs(err)/Uref))
        nd[id]={'kind':n['kind'],'pressure_pa':pair(p),'outward_pipe_flow_m3_s':pair(out),'load_flow_m3_s':pair(load),'injection_or_pressure_reaction_m3_s':pair(supplied),'complex_balance_residual_m3_s':pair(err),'source_real_power_W':Pin,'passive_load_real_power_W':Pdiss}
    return {'nodes':nd,'edges':edge_data,'pressure_reference_pa':P0,'volume_flow_reference_m3_s':Uref,'power_reference_W':Pref,'max_normalized_junction_flow_residual':max(balances,default=0.),'max_normalized_edge_power_residual':max(abs(x['lossless_power_residual_W'])/Pref for x in edge_data.values()),'total_source_real_power_W':Psource,'total_passive_load_real_power_W':Ploads,'normalized_global_real_power_residual':abs(Psource-Ploads)/Pref}

def verify_forced_analytic(c,t,w,gates):
    kind=c['analytic']['kind'];es=c['edges'];f=c['frequency_hz'];omega=2*math.pi*f;p=t['p'];U=t['U'];extra={}
    if kind=='matched_area_step':
        e1,e2=es;wi=w['waves'];inc=wi[e1['id']]['forward_at_to'];refl=wi[e1['id']]['backward_at_to'];trans=wi[e2['id']]['forward_at_from']
        R=refl/inc;T=trans/inc
        I=abs(inc)**2/(2*e1['Z']);Pback=abs(refl)**2/(2*e1['Z']);Ptrans=abs(trans)**2/(2*e2['Z'])
        a=c['analytic'];assert abs(R-complex(*a['pressure_reflection']))<=gates['analytic_pressure_coefficient_abs'];assert abs(T-complex(*a['pressure_transmission']))<=gates['analytic_pressure_coefficient_abs']
        assert abs(Pback/I-a['reflected_power_fraction'])<=gates['analytic_power_fraction_abs'] and abs(Ptrans/I-a['transmitted_power_fraction'])<=gates['analytic_power_fraction_abs']
        assert abs(Pback/I+Ptrans/I-1)<=gates['analytic_power_fraction_abs']
        assert abs(abs(inc)-a['incident_pressure_peak_pa'])<1e-8
        extra={'incident_pressure_pa':pair(inc),'reflected_pressure_pa':pair(refl),'transmitted_pressure_pa':pair(trans),'pressure_reflection':pair(R),'pressure_transmission':pair(T),'reflected_power_fraction':float(Pback/I),'transmitted_power_fraction':float(Ptrans/I),'incident_real_power_W':float(I),'reflected_real_power_W':float(Pback),'transmitted_real_power_W':float(Ptrans),'normalized_power_fraction_sum':float((Pback+Ptrans)/I)}
    elif kind in ('matched_uniform','rigid_uniform','open_uniform'):
        e=es[0];k=omega/e['c'];L=e['L'];Z=e['Z'];pin=p[e['a']]
        if kind=='matched_uniform':wantP=pin*np.exp(-1j*k*L);wantU0=pin/Z;wantUL=wantP/Z
        elif kind=='rigid_uniform':
            wantP=pin/math.cos(k*L);wantU0=1j*pin/Z*math.tan(k*L);wantUL=0j
        else:
            wantP=0j;wantU0=-1j*pin/Z/math.tan(k*L);wantUL=-1j*pin/(Z*math.sin(k*L))
        assert abs(p[e['b']]-wantP)<1e-8
        assert abs(U[e['id']][0]-wantU0)<1e-10 and abs(U[e['id']][1]-wantUL)<1e-10
        extra={'analytic_terminal_pressure_pa':pair(wantP),'analytic_U_from_m3_s':pair(wantU0),'analytic_U_to_m3_s':pair(wantUL),'analytic_inlet_real_power_W':power(pin,wantU0)}
    elif kind=='two_source_symmetric':
        if c['analytic']['expected_phase']=='opposed':
            for n in c['analytic']['zero_nodes']:assert abs(p[n])<1e-9
            for id in c['analytic']['zero_edges']:assert max(abs(q) for q in U[id])<1e-11
            extra={'exact_zero_node_pressures_pa':c['analytic']['zero_nodes'],'exact_zero_edge_flows_m3_s':c['analytic']['zero_edges'],'requires_coherent_explicit_phase':True}
        else:
            assert abs(p['OUT'])>1;extra={'nonzero_outlet_pressure_pa':pair(p['OUT']),'requires_coherent_explicit_phase':True}
    elif kind in ('transfer_wave_crosscheck','orientation_invariance'):extra={'basis':'Two independent exact matrix formulations; no candidate source data or application kernel'}
    else:raise AssertionError(kind)
    return extra

def forced_reference(c,gates):
    t=transfer_forced(c);w=traveling_wave_forced(c);P0=c['reference_pressure_pa'];Uref=P0/c['edges'][0]['Z']
    dp=float(max(abs(t['p'][n]-w['p'][n])/P0 for n in t['p']))
    du=float(max(abs(a-b)/Uref for id in t['U'] for a,b in zip(t['U'][id],w['U'][id])))
    assert max(dp,du)<=gates['transfer_vs_wave_normalized_complex_error']
    mt=phasor_metrics(c,t);mw=phasor_metrics(c,w)
    for metrics in (mt,mw):
        assert metrics['max_normalized_junction_flow_residual']<=gates['normalized_flow_balance']
        assert metrics['max_normalized_edge_power_residual']<=gates['normalized_power_balance']
        assert metrics['normalized_global_real_power_residual']<=gates['normalized_power_balance']
    extra=verify_forced_analytic(c,t,w,gates)
    return {'id':c['id'],'description':c['description'],'frequency_hz':c['frequency_hz'],'scope':'synthetic lossless peak complex phasor network, exp(+i omega t)','transfer_condition_number':t['condition'],'transfer_relative_backward_error':t['residual'],'wave_condition_number':w['condition'],'wave_relative_backward_error':w['residual'],'max_transfer_vs_wave_normalized_pressure_error':dp,'max_transfer_vs_wave_normalized_volume_flow_error':du,'expected':mt,'analytic':extra}
def mutate(raw,name,common):
    z=copy.deepcopy(raw); base=copy.deepcopy(common)
    if name=='negative_area':z['edges'][0][4]=-1
    elif name=='zero_length':z['edges'][0][3]=0
    elif name=='missing_density':z['edges'][0][5]=None
    elif name=='negative_sound_speed':z['edges'][0][6]=-360
    elif name=='disconnected_nodes':z['nodes']+= [['C','open'],['D','rigid']];z['edges']+=[['SECOND','C','D',1,.01,1.2,360]]
    elif name=='unreviewed_boundary':base['boundary_reviewed']=False
    elif name=='unreviewed_geometry':base['geometry_reviewed']=False
    elif name=='multiphase':base['phase']='multiphase'
    elif name=='unqualified_mean_flow':base['mean_flow_m_s']=10
    elif name=='unqualified_loss':base['loss_model']='unreviewed eta'
    elif name=='active_negative_impedance':z['nodes'][1]['impedance']=[-43200,0]
    elif name=='missing_impedance':del z['nodes'][1]['impedance']
    elif name=='missing_source_phase':z['nodes'][1]['QIn']=[.002]
    elif name=='zero_frequency':z['frequency_hz']=0
    elif name=='exact_lossless_resonance':z['frequency_hz']=z['edges'][0][6]/(4*z['edges'][0][3])
    elif name=='invalid_mode_count':z['positive_modes']=0
    elif name=='no_authorized_source':base['property_basis']=''
    else:raise AssertionError(name)
    return z,base

def run(inp):
    gates=inp['oracle_self_check_gates']; common=inp['common'];modals=[];forced=[];negatives=[];by={}
    for raw in inp['modal_cases']:
        by[raw['id']]=(raw,False);modals.append(modal_reference(normalize_case(raw,common,False),gates))
    for raw in inp['forced_cases']:
        by[raw['id']]=(raw,True);forced.append(forced_reference(normalize_case(raw,common,True),gates))
    frows={r['id']:r for r in forced}
    # Sign under reversal and linearity/phase cancellation independent checks.
    base=frows['B-FIP-10-UNEQUAL-BRANCH-FORCED']['expected'];rev=frows['B-FIP-13-REVERSE-ORIENTATION']['expected']
    for k,r in base['nodes'].items():assert abs(complex(*r['pressure_pa'])-complex(*rev['nodes'][k]['pressure_pa']))<1e-9
    a=base['edges']['BR1'];b=rev['edges']['BR1']
    assert abs(complex(*a['U_from_m3_s'])+complex(*b['U_to_m3_s']))<1e-11 and abs(complex(*a['U_to_m3_s'])+complex(*b['U_from_m3_s']))<1e-11
    assert abs(a['real_power_into_from_W']+b['real_power_leaving_to_W'])<1e-10
    assert abs(a['real_power_leaving_to_W']+b['real_power_into_from_W'])<1e-10
    frows['B-FIP-13-REVERSE-ORIENTATION']['analytic']['orientation_check']='PASS: node pressure unchanged; reversed edge U_from=-prior U_to and U_to=-prior U_from; signed power reverses'
    for raw in inp['negative_cases']:
        original,kind=by[raw['base']];z,co=mutate(original,raw['mutation'],common)
        try:
            c=normalize_case(z,co,kind)
            if kind:forced_reference(c,gates)
            else:modal_reference(c,gates)
            raise AssertionError('Negative control unexpectedly accepted '+raw['id'])
        except Refusal as e:
            assert e.status==raw['expected'],(raw,e.status)
            negatives.append({**raw,'oracle_status':e.status,'reason':str(e),'engineering_result':None})
    return {'schema':'CFDEI-R11-independent-acoustic-expected/1','scope':inp['scope'],'phasor_convention':inp['phasor_convention'],'candidate_gates':inp['candidate_gates'],'oracle_self_check_gates':gates,'modal_cases':modals,'forced_cases':forced,'negative_cases':negatives,
            'summary':{'modal_cases':len(modals),'positive_mode_comparisons':sum(len(r['analytic_positive_frequencies_hz']) for r in modals),'mesh_levels':sum(len(r['levels']) for r in modals),'forced_cases':len(forced),'negative_refusals':len(negatives),
                       'maximum_final_fe_error':max(r['levels'][-1]['max_relative_error_vs_analytic'] for r in modals),'maximum_final_mesh_change':max(r['final_mesh_change'] for r in modals),'maximum_scaled_mode_residual':max(v for r in modals for l in r['levels'] for v in l['mode_scaled_residuals']),
                       'maximum_transfer_wave_pressure_error':max(r['max_transfer_vs_wave_normalized_pressure_error'] for r in forced),'maximum_transfer_wave_flow_error':max(r['max_transfer_vs_wave_normalized_volume_flow_error'] for r in forced),
                       'maximum_normalized_global_power_residual':max(r['expected']['normalized_global_real_power_residual'] for r in forced),'oracle_self_checks':'PASS','candidate_execution':'NOT_RUN','engineering_qualified':False}}

def main():
    p=argparse.ArgumentParser();p.add_argument('--inputs',type=Path,default=ROOT/'inputs.json');p.add_argument('--output',type=Path,default=ROOT/'expected.json');a=p.parse_args()
    data=a.inputs.read_bytes();inp=json.loads(data);result=run(inp);result['input_sha256']=hashlib.sha256(data).hexdigest()
    a.output.write_text(json.dumps(result,indent=2,allow_nan=False)+'\n')
    print(json.dumps(result['summary'],indent=2))
if __name__=='__main__':main()
