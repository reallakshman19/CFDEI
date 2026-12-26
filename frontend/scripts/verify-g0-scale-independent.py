"""Independent geometry/source-mass reconciliation of the 1000-joint synthetic export.
No CFDEI code or generated draft input is imported. Recipe constants follow the frozen
synthetic test definition: 29 identical equal tees at 4 m centres; 30 branch reaches
each with one extra for the first 12; 143 mm tee centre-to-end; 100 supports.
This is nominal geometry and source-declared dry mass, not a large solver benchmark.
"""
import json, math, hashlib, sys, xml.etree.ElementTree as ET
from collections import defaultdict, Counter
from pathlib import Path
p=Path(sys.argv[1]); root=ET.parse(p).getroot()
def items(tag):
    rows=[json.loads(e.attrib['data']) for e in root.find(tag)]
    assert len({r['id'] for r in rows})==len(rows),tag
    return {r['id']:r for r in rows}
C,A,P,S,U=map(items,['Components','Anchors','Ports','Segments','Supports'])
xyz=lambda d:tuple(d[k] for k in 'xyz')
expected={};members={};support={}
def pipe(cid,a,b):
    expected[cid+':EP1']=a;expected[cid+':EP2']=b;members[cid]=(a,b)
prior=(0,0,0)
for i in range(1,30):
    x=i*4000;sgn=1 if i%2 else -1; t=f'T{i}'
    a,b,c,br=(x-143,0,0),(x+143,0,0),(x,0,0),(x,sgn*143,0)
    pipe(f'MAIN{i}',prior,a)
    expected.update({t+':EP1':a,t+':EP2':b,t+':CP':c,t+':BP':br})
    prior=b
    last=br
    for j in range(1,31+(i<=12)):
        cid=f'{t}.P{j}';end=(x,sgn*(143+j*1000),0);pipe(cid,last,end)
        if j%10==0:support[f'{t}.S{j}']=(cid,500,(x,sgn*(143+j*1000-500),0))
        last=end
pipe('MAIN30',prior,(120000,0,0))
for i in range(1,14):
    cid=f'MAIN{i}';a,b=members[cid];support[f'MAIN-S{i}']=(cid,1000,(a[0]+1000,0,0))
for k,(_,_,at) in support.items():expected[k+':SUPPORT_POINT']=at
assert len(members)==912 and len(support)==100
assert set(A)==set(expected)
max_coordinate_error_mm=max(math.dist(xyz(A[key]['point']),v) for key,v in expected.items())
assert max_coordinate_error_mm<=1e-6
assert Counter(c['type'] for c in C.values())=={'PIPE':912,'TEE':29,'SUPPORT':100}
total_pipe_mm=0
for cid,(a,b) in members.items():
    s=S[cid+':SEG'];assert s['type']=='PIPE_AXIS';assert s['startAnchorId']==cid+':EP1' and s['endAnchorId']==cid+':EP2'
    l=math.dist(a,b);assert s['lengthUnit']=='MM' and abs(l-s['length'])<1e-6
    total_pipe_mm+=l
    raw=C[cid]['rawAttributes'];assert (raw['CONNECTION-OD-MM'],raw['CONNECTION-WALL-MM'],raw['MATERIAL-DENSITY-KG-M3'])==(168.3,7.11,7850)
for k,(cid,station,at) in support.items():
    s=U[k+':SUPPORT']; assert s['supportAnchorId']==k+':SUPPORT_POINT'
    h=s['hostCandidates'];assert len(h)==1
    assert h[0]['componentId']==cid and h[0]['segmentId']==cid+':SEG' and h[0]['stationMm']==station and h[0]['distanceMm']==0
# Derive exact graph from source component ports, not from app's topology.
# Only coincident pairs of physical ports are joined, then source reciprocal links must match.
port_at=defaultdict(list)
for pid,row in P.items():
    if C[row['componentId']]['type']!='SUPPORT':
        port_at[expected[row['anchorId']]].append(pid)
for at,ids in port_at.items():
    assert len(ids) in (1,2),(at,ids)
    for pid in ids:
        want='ENDPOINT' if len(ids)==1 else next(z for z in ids if z!=pid)
        assert P[pid]['connectsTo']==want,(pid,P[pid]['connectsTo'],want)
graph=defaultdict(set)
def connect(a,b):assert a!=b;graph[a].add(b);graph[b].add(a)
for cid,(a,b) in members.items():
    stops=sorted([(station,at) for host,station,at in support.values() if host==cid])
    prev=a
    for _,at in stops:connect(prev,at);prev=at
    connect(prev,b)
for i in range(1,30):
    t=f'T{i}';cp=expected[t+':CP']
    for role in ('EP1','EP2','BP'):connect(cp,expected[t+':'+role])
vertices=len(graph);edges=sum(len(n) for n in graph.values())//2
assert (vertices,edges)==(1100,1099)
seen=set();todo=[next(iter(graph))]
while todo:
    k=todo.pop()
    if k not in seen:seen.add(k);todo.extend(graph[k]-seen)
assert len(seen)==vertices
# Independent continuous tube nominal dry mass and explicitly declared fitting masses only.
assert total_pipe_mm==993706
tee_mass=0
for i in range(1,30):
    r=C[f'T{i}']['rawAttributes'];assert r['DRY-MASS-KG']==r['WEIGHT']==16.48
    tee_mass+=r['DRY-MASS-KG']
pipe_mass=math.pi*(.1683**2-(.1683-2*.00711)**2)/4*7850*total_pipe_mm/1000
report={'candidate_export_sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'nominal_pipe_length_m':total_pipe_mm/1000,'pipe_count':len(members),'tee_count':29,'support_count':len(support),'all_source_anchors':len(A),'max_coordinate_error_mm':max_coordinate_error_mm,'physical_graph_nodes':vertices,'physical_graph_edges':edges,'connected_groups':1,'nominal_pipe_mass_kg':pipe_mass,'source_declared_tee_mass_kg':tee_mass,'nominal_pipe_plus_tee_mass_kg':pipe_mass+tee_mass,'status':'PASS','scope':'Independent synthetic geometry and nominal pipe+declared tee dry mass only; no support installed mass, modal solution or plant validation inferred.'}
print(json.dumps(report,indent=2))
