#!/usr/bin/env python3
"""Candidate-neutral strict acceptance comparator. Does not execute CFDEI.

Candidate supplies its own returned observables in the documented normalized
schema. This comparator must be run only on exact candidate results with a
separate immutable receipt/solver provenance. It does not substitute reference
values for missing outputs or confer engineering qualification.
"""
from __future__ import annotations
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import numpy as np

ROOT=Path(__file__).resolve().parent
def check(test,reason):
    if not bool(test):raise AssertionError(reason)
def finite_number(x):return isinstance(x,(int,float)) and not isinstance(x,bool) and math.isfinite(x)
def finite_array(x,n,name):
    check(isinstance(x,list) and len(x)==n and all(finite_number(v) for v in x),name+' missing/invalid count or nonfinite value')
    return np.asarray(x,float)
def phasor(x,name):return complex(*finite_array(x,2,name))
def keyed(rows,ids,label):
    check(isinstance(rows,list),label+' missing')
    out={r['id']:r for r in rows}
    check(len(out)==len(rows) and set(out)==set(ids),label+' exact IDs/count required')
    return out
def normalized_phase_error_deg(actual,ref):
    return abs(math.degrees(np.angle(actual/ref)))
def compare_phasor(actual,ref,scale,g,label):
    if abs(ref)<=g['nonzero_phasor_phase_threshold_fraction_reference']*scale:
        check(abs(actual-ref)<=g['declared_zero_normalized_absolute']*scale,label+' small/zero phasor absolute error')
    else:
        check(abs(abs(actual)/abs(ref)-1)<=g['complex_amplitude_relative'],label+' amplitude error')
        check(abs(actual)>0 and normalized_phase_error_deg(actual,ref)<=g['complex_phase_degrees'],label+' phase error')
def weighted_shapes(raw,levels,mode_count):
    modes=levels['normalized_pressure_shape_samples']
    check(isinstance(modes,list) and len(modes)==mode_count,'Mode pressure shape sample count')
    vectors=[];weights=[]
    for i,m in enumerate(modes):
        check(m['positive_mode_index']==i+1,'Positive mode sample ID must match returned frequency order')
        vals=[];ww=[];edge_shape=m['edge_pressure_normalized_samples']
        check(set(edge_shape)=={e[0] for e in raw['edges']},'All scoped reaches required in mode samples')
        for e in raw['edges']:
            id,a,b,L,A,rho,c=e
            v=edge_shape[id];xs=finite_array(v['station_m'],5,'Mode physical stations')
            check(max(abs(xs-L*np.linspace(0,1,5)))<=1e-9*max(1,L),'Mode station coordinates mismatch')
            vals.extend(finite_array(v['pressure'],5,'Mode pressure'))
            # Trapezoid weight on the acoustic mass form. Duplicate shared
            # junction samples have physical contributions from each incident reach.
            ww.extend(np.array([.5,1,1,1,.5])*(L/4)*A/(rho*c*c))
        vectors.append(vals);weights=ww
    return np.asarray(vectors).T,np.sqrt(weights)
def mode_shape_metrics(raw,expected,actual,g):
    n=raw['positive_modes'];F,w=weighted_shapes(raw,expected,n);C,_=weighted_shapes(raw,actual,n);F=F*w[:,None];C=C*w[:,None]
    repeats=raw['analytic'].get('repeated_positive_mode_indices_zero_based',[]); isolated=[]
    for j in range(n):
        if j in repeats:continue
        a,b=F[:,j],C[:,j];den=np.dot(a,a)*np.dot(b,b);check(den>0,'Zero nondegenerate pressure mode')
        mac=float(np.dot(a,b)**2/den);check(mac>=g['repeated_mode_min_subspace_mac'],'Isolated pressure mode MAC below gate');isolated.append(mac)
    subspace=[]
    if repeats:
        a=F[:,repeats];b=C[:,repeats];k=len(repeats)
        sa=np.linalg.svd(a,compute_uv=False);sb=np.linalg.svd(b,compute_uv=False)
        check(min(sa)>max(sa)*1e-9 and min(sb)>max(sb)*1e-9,'Repeated eigenspace rank loss')
        QA=np.linalg.qr(a)[0][:,:k];QB=np.linalg.qr(b)[0][:,:k]
        subspace=np.linalg.svd(QA.T@QB,compute_uv=False)**2
        check(min(subspace)>=g['repeated_mode_min_subspace_mac'],'Repeated pressure mode subspace MAC below gate')
    return {'isolated_weighted_mac':isolated,'repeated_weighted_subspace_mac':list(subspace)}
def modal_compare(raw,exp,got,g):
    n=raw['positive_modes'];f=np.asarray(exp['analytic_positive_frequencies_hz'])
    levels=got['levels'];check(isinstance(levels,list) and len(levels)>=2,'At least two independently executed mesh levels required')
    prevlevel=levels[-2];level=levels[-1]
    check(finite_number(prevlevel['free_pressure_dofs']) and finite_number(level['free_pressure_dofs']) and level['free_pressure_dofs']>prevlevel['free_pressure_dofs'],'Verified distinct refined pressure DOF counts')
    prev=finite_array(prevlevel['positive_frequencies_hz'],n,'Previous refined frequencies');act=finite_array(level['positive_frequencies_hz'],n,'Final frequencies')
    check(np.all(act>0) and np.all(np.diff(act)>=0) and np.all(prev>0) and np.all(np.diff(prev)>=0),'Positive ordered modes required; no nullspace/negative substitution')
    maxerr=float(max(abs(act/f-1)));mesh=float(max(abs(act-prev)/act))
    check(maxerr<=g['each_positive_eigenfrequency_relative'],'Positive eigenfrequency exceeds analytic tolerance')
    check(mesh<=g['last_mesh_frequency_change_relative'],'Last mesh change exceeds frozen tolerance')
    for l in levels:
        check(l['zero_mode_count']==exp['exact_expected_zero_modes'],'Exact nullspace classification')
        check(max(finite_array(l['mode_scaled_residuals'],n,'Scaled positive-mode residuals'))<=g['normalized_positive_mode_residual'] and min(l['mode_scaled_residuals'])>=0,'Invalid scaled mode residual')
        check(finite_number(l['max_mass_orthogonality_off_diagonal']) and 0<=l['max_mass_orthogonality_off_diagonal']<=g['mass_orthogonality_max_off_diagonal'],'Mass orthogonality')
        check(finite_number(l['max_mass_normalization_error']) and 0<=l['max_mass_normalization_error']<=g['mass_normalization_diagonal_error'],'Mass normalization')
    shapes=mode_shape_metrics(raw,exp['levels'][-1],level,g)
    return {'max_relative_frequency_error':maxerr,'last_refinement_change':mesh,**shapes}
def power(p,u):return float(.5*(p*np.conj(u)).real)
def forced_compare(raw,exp,got,g):
    ex=exp['expected']; r=got['expected'];P0=ex['pressure_reference_pa'];U0=ex['volume_flow_reference_m3_s'];Pref=ex['power_reference_W']
    check(set(r['nodes'])==set(ex['nodes']) and set(r['edges'])==set(ex['edges']),'Correct complete forced node/edge source coverage')
    pressures={};out={n:0j for n in ex['nodes']};flows={};power_errors=[]
    for n,ref in ex['nodes'].items():
        p=phasor(r['nodes'][n]['pressure_pa'],n+' pressure');pressures[n]=p
        compare_phasor(p,complex(*ref['pressure_pa']),P0,g,n+' pressure')
    for id,ref in ex['edges'].items():
        cand=r['edges'][id];a,b=ref['orientation'];check(cand.get('orientation')==[a,b],id+' signed original edge orientation mismatch')
        u=phasor(cand['U_from_m3_s'],id+' from flow');v=phasor(cand['U_to_m3_s'],id+' to flow')
        compare_phasor(u,complex(*ref['U_from_m3_s']),U0,g,id+' from flow');compare_phasor(v,complex(*ref['U_to_m3_s']),U0,g,id+' to flow')
        out[a]+=u;out[b]-=v;flows[id]=(u,v)
        power_errors.append(abs(power(pressures[a],u)-power(pressures[b],v))/Pref)
    node_bal=[];Psource=0.;Pload=0.
    for n in raw['nodes']:
        id=n['id'];p=pressures[id];kind=n['kind']
        load=p/complex(*n['impedance']) if kind=='impedance' else 0j
        supply=out[id]+load if kind in ('open','prescribed_pressure') else complex(*n.get('QIn',[0,0]))
        calculated=out[id]+load-supply
        node_bal.append(abs(calculated)/U0);Psource+=power(p,supply);Pload+=power(p,load)
    check(max(node_bal)<=g['junction_normalized_complex_flow_balance'],'Independent junction complex flow balance')
    check(max(power_errors)<=g['normalized_real_power_balance'],'Independent edge power balance')
    globalpow=abs(Psource-Pload)/Pref
    check(globalpow<=g['normalized_real_power_balance'],'Independent whole-network real power balance')
    extra={}
    if raw['analytic']['kind']=='matched_area_step':
        e1,e2=raw['edges']; id1,id2=e1[0],e2[0];J=e1[2]
        Z1=e1[5]*e1[6]/e1[4];Z2=e2[5]*e2[6]/e2[4]
        incident=(pressures[J]+Z1*flows[id1][1])/2
        reflected=(pressures[J]-Z1*flows[id1][1])/2
        transmitted=(pressures[J]+Z2*flows[id2][0])/2
        check(abs(incident)>0,'Nonzero incident wave required')
        R=reflected/incident;T=transmitted/incident
        for x,k in [(R,'pressure_reflection'),(T,'pressure_transmission')]:check(abs(x-complex(*exp['analytic'][k]))<=g['pressure_coefficient_absolute_error'],k+' error')
        rr=abs(R)**2;tt=abs(T)**2*Z1/Z2
        check(abs(rr-exp['analytic']['reflected_power_fraction'])<=g['power_fraction_absolute_error'] and abs(tt-exp['analytic']['transmitted_power_fraction'])<=g['power_fraction_absolute_error'] and abs(rr+tt-1)<=g['power_fraction_absolute_error'],'Area-step power fraction/balance')
        extra={'reflection':[R.real,R.imag],'transmission':[T.real,T.imag],'reflected_fraction':rr,'transmitted_fraction':tt}
    return {'max_normalized_junction_balance':max(node_bal),'max_normalized_edge_power_error':max(power_errors),'normalized_global_power_error':globalpow,**extra}
def compare(inp,expected,candidate):
    g=inp['candidate_gates'];mids=[x['id'] for x in inp['modal_cases']];fids=[x['id'] for x in inp['forced_cases']];nids=[x['id'] for x in inp['negative_cases']]
    M=keyed(candidate.get('modal_cases'),mids,'Modal cases');F=keyed(candidate.get('forced_cases'),fids,'Forced cases');N=keyed(candidate.get('negative_cases'),nids,'Negative cases')
    rows=[]
    for family,inputs,refs,actual,fn in [('modal',inp['modal_cases'],expected['modal_cases'],M,modal_compare),('forced',inp['forced_cases'],expected['forced_cases'],F,forced_compare)]:
        for raw,exp in zip(inputs,refs):
            try:result=fn(raw,exp,actual[raw['id']],g);rows.append({'id':raw['id'],'family':family,'status':'PASS','comparison':result})
            except (AssertionError,KeyError,TypeError,ValueError,ZeroDivisionError) as e:rows.append({'id':raw['id'],'family':family,'status':'FAIL','reason':str(e)})
    for raw in inp['negative_cases']:
        x=N[raw['id']]
        ok=x.get('status',x.get('oracle_status'))==raw['expected'] and 'engineering_result' in x and x['engineering_result'] is None
        rows.append({'id':raw['id'],'family':'negative','status':'PASS' if ok else 'FAIL','expected_status':raw['expected'],'observed_status':x.get('status',x.get('oracle_status'))})
    return {'summary':{'total':len(rows),'passed':sum(r['status']=='PASS' for r in rows),'failed':sum(r['status']=='FAIL' for r in rows),'engineering_qualified':False},'rows':rows}
def self_test(inp,exp):
    test=copy.deepcopy(exp);out=compare(inp,exp,test);check(out['summary']['failed']==0,'Reference-shaped positive comparator self control failed')
    cases=[]
    for name,mutation in [
        ('wrong eigenfrequency',lambda z:z['modal_cases'][0]['levels'][-1]['positive_frequencies_hz'].__setitem__(0,250.215)),
        ('truncated positive mode count',lambda z:z['modal_cases'][0]['levels'][-1]['positive_frequencies_hz'].pop()),
        ('wrong nullspace',lambda z:z['modal_cases'][2]['levels'][-1].__setitem__('zero_mode_count',0)),
        ('repeated basis rank collapse',lambda z:z['modal_cases'][3]['levels'][-1]['normalized_pressure_shape_samples'][2].update(edge_pressure_normalized_samples=copy.deepcopy(z['modal_cases'][3]['levels'][-1]['normalized_pressure_shape_samples'][1]['edge_pressure_normalized_samples']))),
        ('reversed flow sign',lambda z:z['forced_cases'][0]['expected']['edges']['SMALL'].__setitem__('U_from_m3_s',[-v for v in z['forced_cases'][0]['expected']['edges']['SMALL']['U_from_m3_s']])),
        ('phase mismatch',lambda z:z['forced_cases'][1]['expected']['nodes']['B'].__setitem__('pressure_pa',list(reversed(z['forced_cases'][1]['expected']['nodes']['B']['pressure_pa'])))),
        ('false nonzero cancellation',lambda z:z['forced_cases'][6]['expected']['nodes']['OUT'].__setitem__('pressure_pa',[1,0])),
        ('negative gate falsely accepted',lambda z:z['negative_cases'][0].__setitem__('engineering_result',{'mode_hz':90}))
    ]:
        z=copy.deepcopy(test);mutation(z);result=compare(inp,exp,z);check(result['summary']['failed']>=1,'Comparator failed to reject '+name);cases.append({'mutation':name,'status':'REJECTED'})
    return {'reference_shaped_comparator_self_check':out['summary'],'mutation_controls':cases,'note':'Reference-as-candidate is a comparator self-test only, not CFDEI validation.'}
def main():
    p=argparse.ArgumentParser();p.add_argument('--inputs',type=Path,default=ROOT/'inputs.json');p.add_argument('--expected',type=Path,default=ROOT/'expected.json');p.add_argument('--candidate',type=Path);p.add_argument('--self-test',action='store_true');a=p.parse_args()
    inp=json.loads(a.inputs.read_bytes());exp=json.loads(a.expected.read_bytes())
    check(exp['input_sha256']==hashlib.sha256(a.inputs.read_bytes()).hexdigest(),'Frozen fixture input hash mismatch')
    if a.self_test:
        print(json.dumps(self_test(inp,exp),indent=2));return
    check(a.candidate is not None,'Supply --candidate or --self-test');out=compare(inp,exp,json.loads(a.candidate.read_bytes()));print(json.dumps(out,indent=2));raise SystemExit(0 if out['summary']['failed']==0 else 1)
if __name__=='__main__':main()
