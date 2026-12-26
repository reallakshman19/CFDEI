#!/usr/bin/env python3
"""Evaluate a candidate's exported normalized 3D modal receipt on the EXACT reference mesh.

Usage python r08-compare.py candidate.json
Input: fixture='frame3d' or 'uniform', boundary/filled for uniform; subdivisions
equal reference mesh (16 per straight, 32 arc for frame3d; 32 total uniform
elements split 16 each); exact source fixture input_sha256; 6 frequencies,
coordinates and per-mode 6-DOF vectors. Shape amplitudes/signs arbitrary.
Candidate output is data only. No candidate solver is imported or executed.
"""
import json, sys, pathlib, math
import numpy as np
import importlib.util
p=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("r08ref",p/'r08-oracle.py')
ref=importlib.util.module_from_spec(spec);spec.loader.exec_module(ref)
case=json.loads(pathlib.Path(sys.argv[1]).read_text())
expected=json.loads((p/'r08-expected.json').read_text())
assert case['input_sha256']==expected['input_sha256'],'Frozen source input mismatch'
assert len(case['frequency_hz'])==6 and len(case['modes_xyz_rotxyz'])==6,'Exact relevant positive mode count required'
freq=np.asarray(case['frequency_hz'],float)
assert np.isfinite(freq).all() and (freq>0).all() and (np.diff(freq)>=0).all(),'Invalid positive mode ordering'
which=case['fixture']
if which=='frame3d':
 model=ref.cfg['frame3d'];div=model['mesh_levels'][-1];want=expected['frame3d']['levels'][-1]['frequency_hz'];groups=[[i] for i in range(6)]
elif which=='uniform':
 kind=case['boundary'];wet=case['filled'];record=next(r for r in expected['uniform'] if r['boundary']==kind and r['filled']==wet)
 div=ref.cfg['uniform']['mesh_levels'][-1]//2;model=ref.uniform_model(kind,wet);want=record['analytic_frequency_hz'];groups=[[0,1],[2,3],[4,5]]
else:raise ValueError('Unknown frozen fixture')
assert case['reference_mesh_divisions_per_member']==div,'Different mesh; provide independently reviewed common physical shape mapping, do not claim exact-mesh MAC'
sysref=ref.build(model,div);m=ref.mode_solve(sysref,6)
xyz=np.asarray(case['xyz_m'],float);coords=np.array([sysref['points'][id] for id in sysref['ids']])
assert xyz.shape==coords.shape and np.isfinite(xyz).all(),'Mesh coordinates invalid'
per=[]
for point in coords:
 d=np.linalg.norm(xyz-point,axis=1);i=int(np.argmin(d));assert d[i]<=ref.gate['geometry_absolute_m'],'Mesh point mismatch';per.append(i)
assert len(set(per))==len(per),'Coordinate mapping ambiguous'
cand=np.asarray(case['modes_xyz_rotxyz'],float)
assert cand.shape==(6,len(xyz),6) and np.isfinite(cand).all(),'Expected six physical displacement+rotation components at every mesh node'
Q=cand[:,per,:].reshape(6,-1).T
relative=np.abs(freq/np.asarray(want)-1);assert max(relative)<=ref.gate['frequency_relative_analytic_or_same_ideal_model'],relative.tolist()
results=[]
for g in groups:
 if len(g)==1:
   i=g[0];v=ref.mac(m['q'][:,i],Q[:,i],sysref['M']);assert v>=ref.gate['mac_minimum_distinct_mode'],v
   results.append({'mode_numbers_1_based':[i+1],'mass_mac':v})
 else:
   # Within a repeated frequency pair, all rotations and sign/order permutations
   # are valid normalizations if the mass-consistent eigenspace agrees.
   v=ref.subspace(m['q'][:,g],Q[:,g],sysref['M']).tolist();assert min(v)>=ref.gate['repeated_mode_subspace_squared_cosine_minimum'],v
   results.append({'mode_numbers_1_based':[i+1 for i in g],'subspace_squared_cosines':v})
# The candidate result must separately satisfy its own matrix residual and mesh
# gate. Here provide independent reference-matrix normalization/orthogonality
# diagnostics for the identical physical mesh; do not silently substitute
# this reference operator for a different structural formulation.
norm=np.sqrt(np.diag(Q.T@sysref['M']@Q));assert np.isfinite(norm).all() and (norm>0).all()
Q=Q/norm
orth=float(np.max(abs(Q.T@sysref['M']@Q-np.eye(6))))
assert orth<=ref.gate['mass_orthogonality_absolute'],orth
print(json.dumps({'fixture':which,'frequency_hz':freq.tolist(),'expected_hz':want,'relative_errors':relative.tolist(),'mass_consistent_comparisons':results,'reference_mass_orthogonality_error':orth,'geometry_mapping':'Exact reference mesh coordinates; no interpolation or ambiguous node association','scope':'Synthetic oracle comparison only; no engineering qualification','engineering_qualified':False},indent=2))
