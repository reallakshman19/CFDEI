"""Independent reconciliation of exact synthetic authoring and neutral UXML.
Uses only Python stdlib, not CFDEI code or its graph calculations.
Frozen recipe: 4000 mm pitch, equal tee 143 mm centre/end, 1000 mm branch
reaches, OD168.3/wall7.11 steel rho7850, declared synthetic tee 12.5 kg.
"""
import hashlib,json,math,os,sys,xml.etree.ElementTree as ET
from pathlib import Path
from collections import defaultdict,Counter,deque
out=Path(sys.argv[1]) if len(sys.argv)>1 else Path(os.environ.get("CFDEI_BROWSER_EVIDENCE","browser-evidence"))/"r23-large-authoring"
reports=[]
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def xyz(p):return tuple(p[a] for a in 'xyz')
def near(a,b,tol=1e-8):assert math.isclose(a,b,rel_tol=tol,abs_tol=tol),(a,b)
for target in [1000,5000,10000]:
 prefix=out/f'authored-{target}'
 xml=Path(str(prefix)+'.uxml');draft_path=Path(str(prefix)+'-draft.json')
 r=json.loads(Path(str(prefix)+'-receipt.json').read_text());draft=json.loads(draft_path.read_text())
 recipe=json.loads(Path(str(prefix)+'-recipe.json').read_text())
 assert recipe['targetJoints']==target and recipe['reviewed'] is True
 count=(target-2)//34;branch_cells=target-2-4*count;each,extra=divmod(branch_cells,count)
 nodes={};pipe={};tee={};supports={};expected_anchors={}
 def vertex(id,x,y):nodes[id]=(x,y,0);return id
 def pipe_segment(id,a,b):pipe[id]=(a,b);expected_anchors[id+':EP1']=nodes[a];expected_anchors[id+':EP2']=nodes[b]
 prior=vertex('TRUNK-A',0,0)
 for i in range(1,count+1):
  name=f'T{i}';x=i*4000;sign=1 if i%2 else -1
  a=vertex(name+'.IN',x-143,0);c=vertex(name+'.CP',x,0);b=vertex(name+'.OUT',x+143,0);br=vertex(name+'.BR',x,sign*143)
  pipe_segment(f'MAIN{i}',prior,a);tee[name]=(a,c,b,br)
  expected_anchors.update({name+':EP1':nodes[a],name+':CP':nodes[c],name+':EP2':nodes[b],name+':BP':nodes[br]})
  prior=b;last=br
  for j in range(1,1+each+(i<=extra)):
   pid=f'{name}.P{j}';end=vertex(f'{name}.N{j}',x,sign*(143+j*1000));pipe_segment(pid,last,end)
   if j%10==0:supports[f'{name}.S{j}']=(pid,500,(x,sign*(143+j*1000-500),0))
   last=end
 end=vertex('TRUNK-END',(count+1)*4000,0);pipe_segment(f'MAIN{count+1}',prior,end)
 for i in range(1,count//2+1):
  pid=f'MAIN{i}';a,b=pipe[pid];s=nodes[a];supports[f'MAIN-S{i}']=(pid,1000,(s[0]+1000,0,0))
 for name,(_,_,p) in supports.items():expected_anchors[name+':SUPPORT_POINT']=p
 assert len(nodes)==target and len(set(nodes.values()))==target
 assert {n['id']:xyz(n) for n in draft['nodes']}==nodes
 assert {c['id']:(c['from'],c['to']) for c in draft['components'] if c['kind']=='PIPE'}==pipe
 assert {c['id']:(c['from'],c['center'],c['to'],c['branch']) for c in draft['components'] if c['kind']=='TEE'}==tee
 assert {s['id']:(s['hostPipeId'],s['stationMm']) for s in draft['supports']}=={k:(v[0],v[1]) for k,v in supports.items()}
 root=ET.parse(xml).getroot()
 assert root.tag=='UXML' and root.attrib=={'schemaVersion':'uxml-topology-v1','profile':'UXML-TOPOLOGY-FULL'}
 def records(tag):
  rows=[json.loads(e.attrib['data']) for e in root.find(tag)]
  assert len(rows)==len({x['id'] for x in rows})
  return {x['id']:x for x in rows}
 C,A,P,S,U=map(records,['Components','Anchors','Ports','Segments','Supports'])
 assert Counter(c['type'] for c in C.values())=={'PIPE':len(pipe),'TEE':len(tee),'SUPPORT':len(supports)}
 assert set(A)==set(expected_anchors)
 max_coordinate_error=max(math.dist(xyz(A[k]['point']),v) for k,v in expected_anchors.items());assert max_coordinate_error<=1e-6
 physical_ports=defaultdict(list);support_component_ids=set(supports)
 for k,p in P.items():
  assert p['anchorId'] in A and A[p['anchorId']]['componentId']==p['componentId']
  if p['componentId'] not in support_component_ids:physical_ports[xyz(A[p['anchorId']]['point'])].append(k)
 links=0;free=0;componentadj=defaultdict(set)
 for loc,ids in physical_ports.items():
  assert len(ids) in (1,2)
  if len(ids)==1:assert P[ids[0]]['connectsTo']=='ENDPOINT';free+=1
  else:
   a,b=ids;assert P[a]['connectsTo']==b and P[b]['connectsTo']==a
   x,y=P[a]['componentId'],P[b]['componentId'];assert x!=y
   componentadj[x].add(y);componentadj[y].add(x);links+=1
 assert free==count+2 and links==len(pipe)+len(tee)-1
 seen=set();todo=[next(iter(pipe))]
 while todo:
  x=todo.pop()
  if x in seen:continue
  seen.add(x);todo.extend(componentadj[x]-seen)
 assert seen==set(pipe)|set(tee)
 total_mm=0;graph=defaultdict(set);stations=defaultdict(list)
 for k,(pid,at,p) in supports.items():
  s=U[k+':SUPPORT'];assert s['supportAnchorId']==k+':SUPPORT_POINT';h=s['hostCandidates'];assert len(h)==1
  assert (h[0]['componentId'],h[0]['segmentId'],h[0]['stationMm'],h[0]['distanceMm'])==(pid,pid+':SEG',at,0)
  assert s['restraint']['kind']=='REST';stations[pid].append((at,p))
 def edge(a,b):assert a!=b;b1=graph[a];assert b not in b1;b1.add(b);graph[b].add(a)
 for pid,(a,b) in pipe.items():
  x,y=nodes[a],nodes[b];l=math.dist(x,y);s=S[pid+':SEG']
  assert s['type']=='PIPE_AXIS' and s['startAnchorId']==pid+':EP1' and s['endAnchorId']==pid+':EP2' and s['lengthUnit']=='MM'
  near(s['length'],l);total_mm+=l
  attr=C[pid]['rawAttributes'];assert (attr['CONNECTION-OD-MM'],attr['CONNECTION-WALL-MM'],attr['MATERIAL-DENSITY-KG-M3'])==(168.3,7.11,7850)
  prev=x
  for _,q in sorted(stations[pid]):edge(prev,q);prev=q
  edge(prev,y)
 for name,(a,c,b,br) in tee.items():
  assert C[name]['rawAttributes']['DRY-MASS-KG']==12.5
  for j in (a,b,br):edge(nodes[c],nodes[j])
 edges=sum(map(len,graph.values()))//2
 expected_working=target+len(supports)
 assert len(graph)==expected_working and edges==expected_working-1
 seen=set();todo=[next(iter(graph))]
 while todo:
  x=todo.pop()
  if x in seen:continue
  seen.add(x);todo.extend(graph[x]-seen)
 assert len(seen)==expected_working
 pipe_mass=total_mm/1000*math.pi/4*(.1683**2-(.1683-2*.00711)**2)*7850
 tee_mass=count*12.5
 near(r['totalStraightPipeM'],total_mm/1000);near(r['nominalDryPipeMassKg'],pipe_mass);near(r['declaredTeeMassKg'],tee_mass);near(r['nominalDryPipePlusDeclaredTeeMassKg'],pipe_mass+tee_mass)
 assert r['sourceSha256']==sha(xml) and r['draftSha256']==sha(draft_path) and r['sourceBytes']==xml.stat().st_size
 assert (r['authorJoints'],r['workingNodes'],r['workingEdges'],r['sourceLinks'],r['freePhysicalEnds'],r['connectedGroups'])==(target,expected_working,edges,links,free,1)
 assert r['engineeringQualified'] is False and r['solverAdoption']=='NOT_AUTHORIZED' and r['supportMass']=='UNKNOWN_NOT_INCLUDED'
 reports.append({'target':target,'authoredJoints':len(nodes),'pipeComponents':len(pipe),'teeComponents':len(tee),'supportRows':len(supports),'workingNodes':expected_working,'workingEdges':edges,'reciprocalSourceLinks':links,'freePhysicalEnds':free,'independentCoordinateMaxErrorMm':max_coordinate_error,'nominalDryPipePlusDeclaredTeeMassKg':pipe_mass+tee_mass,'sourceSha256':r['sourceSha256'],'sourceBytes':xml.stat().st_size})
print(json.dumps({'passed':len(reports),'method':'Standalone Python XML/source-recipe graph/geometry/mass reconciliation','engineeringQualified':False,'results':reports},indent=2))
