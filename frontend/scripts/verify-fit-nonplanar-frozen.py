"""Independent pre-candidate reference: explicit tangents and mass from frozen inputs,
then quadrature/LAPACK energy solution. Does not read candidate receipt to build reference."""
import json, pathlib, sys, math
import numpy as np
import importlib.util
spec=importlib.util.spec_from_file_location('independent_energy',pathlib.Path(__file__).with_name('verify-spatial-reviewed-independent.py')); ref=importlib.util.module_from_spec(spec);spec.loader.exec_module(ref);calculate=ref.calculate

inp=json.loads((pathlib.Path(__file__).parent/'../tests/fixtures/authoring/fit-nonplanar-reference-input.json').read_text())
p=inp['profile']; D=p['odMm']/1000; di=D-2*p['wallMm']/1000; A=math.pi*(D**2-di**2)/4; I=math.pi*(D**4-di**4)/64; J=2*I;rho=p['metalDensityKgM3']; E=p['eGPa']*1e9; G=E/(2*(1+p['poisson'])); mass=rho*A+math.pi*di**2/4*p['fluidDensityKgM3']+math.pi*((D+2*p['insulationMm']/1000)**2-D**2)/4*p['insulationDensityKgM3']
R=inp['arcRadiusMm']/1000; f=inp['elbowFlexibility'];xyz={k:dict(zip(('x','y','z'),np.asarray(v)/1000)) for k,v in inp['pipeEndpoints'].items() if k not in ('B','C')}
def pt(x,y,z):return dict(x=x,y=y,z=z)
xyz.update(B1=pt(3-R,0,0),B2=pt(3,R,0),C1=pt(3,3-R,0),C2=pt(3,3,R))
base=dict(E=E,G=G,A=A,I=I,J=J,massKgM=mass,torsionalInertiaKgM=rho*J,basis='frozen independent EB input')
members=[dict(id=id,kind='beam',**{'from':a,'to':b},**base) for id,a,b in [('P1','A','B1'),('P2','B2','C1'),('P3','C2','TI'),('P4','TO','D'),('P5','TB','E')]]
for id,a,b,center,normal in [('ARC-B','B1','B2',pt(3-R,R,0),pt(0,0,1)),('ARC-C','C1','C2',pt(3,3-R,R),pt(1,0,0))]:
  vals={**base,'Iy':I/f['outOfPlane'],'Iz':I/f['inPlane'],'J':J/f['torsion']}
  members.append(dict(id=id,kind='arc',**{'from':a,'to':b},centerM=center,normal=normal,radiusM=R,sweepRad=math.pi/2,**vals))
for end in ['TI','TO','TB']:members.append(dict(id='T-'+end,kind='rigid',**{'from':'TC','to':end},massKg=inp['teeDryMassKg']/3,basis='independent equal-leg tee mass'))
supports=[]
for r in inp['supports']:
  if r['kind']=='fixed6':supports.append(dict(nodeId=r['point'],fixed=[True]*6,springs=[0]*6,basis='fixed six DOF'))
  else:
    v=np.asarray(r['axis']);v=v/np.linalg.norm(v);supports.append(dict(nodeId=r['point'],fixed=[False]*6,springs=[0]*6,basis='directional spring',directional=[dict(direction=pt(*v),condition='spring',stiffnessNPerM=r['rateNPerM'],basis='explicit')]))
scenario=dict(schema='CFDEI-spatial-reviewed-frame-modal/1',sourceDigest='independent-frozen',caseId='nonplanar-frozen-reference',nodes=[dict(id=k,xyzM=v) for k,v in xyz.items()],members=members,supports=supports,meshLevels=inp['meshLevels'],modeCount=inp['modeCount'],assumptions=[inp['scope']],reviewed=True)
levels=[calculate(scenario,n) for n in inp['meshLevels']]
straight=sum(np.linalg.norm(np.array(list(xyz[m['to']].values()))-np.array(list(xyz[m['from']].values()))) for m in members if m['kind']=='beam')
total=mass*(straight+2*R*math.pi/2)+inp['teeDryMassKg']
frozen=dict(sourceScope=inp['scope'],expectedMassKg=total,straightLengthM=straight,arcLengthM=R*math.pi,levels=levels,limits=inp['limits'])
if len(sys.argv)==1:
 print(json.dumps(frozen,indent=2));sys.exit()
r=json.load(open(sys.argv[1]));res=r['result'];actual=[]
for l in levels:
 a=np.asarray(l['modeHz']); got=next(v for v in res['levels'] if v['subdivisions']==l['subdivisions']);b=np.asarray([v['modeHz'] for v in got['modes']]);diff=float(max(abs(a-b)/a));deltaM=abs(got['totalMassKg']-total)/total
 assert diff<inp['limits']['relativeFrequency'],(l,b,diff);assert deltaM<inp['limits']['relativeMass'],(got['totalMassKg'],total);actual.append(dict(subdivisions=l['subdivisions'],referenceHz=l['modeHz'],actualHz=b.tolist(),maxRelativeDifference=diff,totalMassKg=got['totalMassKg'],massRelativeDifference=deltaM))
assert res['refinementChange']<=inp['limits']['maxFinalRefinementChange'];assert res['engineeringQualified'] is False
assert len(r['scenario']['nodes'])==len(scenario['nodes']);assert len(r['scenario']['members'])==len(members);assert len(r['scenario']['supports'])==3
expected_coords=np.array(sorted(tuple(v.values()) for v in xyz.values()));actual_coords=np.array(sorted(tuple(n['xyzM'].values()) for n in r['scenario']['nodes']))
assert np.max(np.abs(expected_coords-actual_coords))<inp['limits']['absoluteCoordinateM']
directions=[v for support in r['scenario']['supports'] for v in support.get('directional',[])]
assert len(directions)==2
for sr in [x for x in inp['supports'] if x['kind']=='spring']:
 matching=[d for d in directions if d['stiffnessNPerM']==sr['rateNPerM']]
 assert len(matching)==1; axis=np.asarray(sr['axis'])/np.linalg.norm(sr['axis']);assert abs(np.dot(axis,np.array(list(matching[0]['direction'].values()))))>1-1e-10
assert abs(sum(m['massKg'] for m in r['scenario']['members'] if m['kind']=='rigid')-inp['teeDryMassKg'])<1e-10
assert len([m for m in r['scenario']['members'] if m['kind']=='arc'])==2

print(json.dumps(dict(expected=frozen,actual=actual,meshRefinementChange=res['refinementChange'],engineeringQualified=False),indent=2))
