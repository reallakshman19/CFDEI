"""Independent R23 synthetic straight-chain geometry/nominal mass reconciliation.
The expected model is declared independently: 1000 authored points at 1 m spacings,
999 pipe axes and 99 exact interior stations; no CFDEI imports."""
import json,math,hashlib,sys
from pathlib import Path
from xml.etree import ElementTree as ET
p=Path(sys.argv[1]);root=ET.parse(p).getroot()
def records(tag):
    a=[json.loads(e.attrib['data']) for e in root.find(tag)]
    assert len(a)==len({r['id'] for r in a}),tag
    return {r['id']:r for r in a}
C,A,P,S,U=map(records,['Components','Anchors','Ports','Segments','Supports'])
assert len(C)==1098 and len(S)==1098 and len(U)==99
def xyz(r):return tuple(r['point'][k] for k in 'xyz')
expected_length_mm=0
for i in range(1,1000):
    cid=f'PIPE{i}';a,b=xyz(A[cid+':EP1']),xyz(A[cid+':EP2'])
    assert a==((i-1)*1000,0,0) and b==(i*1000,0,0)
    axis=S[cid+':SEG'];assert axis['lengthUnit']=='MM' and axis['length']==1000
    expected_length_mm+=1000
    attrs=C[cid]['rawAttributes']
    assert (attrs['CONNECTION-OD-MM'],attrs['CONNECTION-WALL-MM'],attrs['MATERIAL-DENSITY-KG-M3'])==(168.3,7.11,7850)
    # Each continuation's source reciprocal port identity must connect, not merely be nearby.
    lhs=P[cid+':PIPE_END_1'];rhs=P[cid+':PIPE_END_2']
    assert lhs['connectsTo']==('ENDPOINT' if i==1 else f'PIPE{i-1}:PIPE_END_2')
    assert rhs['connectsTo']==('ENDPOINT' if i==999 else f'PIPE{i+1}:PIPE_END_1')
for i in range(10,991,10):
    cid=f'PIPE{i}';sid=f'S{i}';s=U[sid+':SUPPORT']
    assert xyz(A[sid+':SUPPORT_POINT'])==((i-1)*1000+500,0,0)
    h=s['hostCandidates'];assert len(h)==1 and h[0]['componentId']==cid and h[0]['stationMm']==500 and h[0]['distanceMm']==0
mass=math.pi*(.1683**2-(.1683-2*.00711)**2)/4*7850*expected_length_mm/1000
print(json.dumps({'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'authoredJointCount':1000,'pipeCount':999,'supportCount':99,'physicalWorkingNodes':1099,'physicalWorkingEdges':1098,'nominalPipeLengthM':expected_length_mm/1000,'nominalDryPipeMassKg':mass,'status':'VERIFIED_GEOMETRY_ONLY','noStructuralSolve':True},indent=2))
