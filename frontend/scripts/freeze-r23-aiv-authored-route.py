"""Independent route reference from exact authored XML bytes, stdlib only.
All endpoints are explicit reciprocal port graph free ends, not proximity.
For this frozen orthogonal PIPE/TEE recipe the path is radial Y to trunk, then +X.
"""
import hashlib, json, math, pathlib, re, sys, xml.etree.ElementTree as ET
base=pathlib.Path(sys.argv[1]); tiers=[]
for n in [1000,5000,10000]:
 p=base/f'authored-{n}.uxml'; b=p.read_bytes(); root=ET.fromstring(b)
 def rows(tag):return [json.loads(x.attrib['data']) for x in root.find(tag)]
 anchors={a['id']:a for a in rows('Anchors')}; ports={r['id']:r for r in rows('Ports')}; comps={c['id']:c for c in rows('Components')}
 for r in ports.values():
  if r['connectsTo']!='ENDPOINT':
   q=ports[r['connectsTo']]; assert q['connectsTo']==r['id']; assert anchors[r['anchorId']]['point']==anchors[q['anchorId']]['point']
 free=[r for r in ports.values() if r['connectsTo']=='ENDPOINT' and comps[r['componentId']]['normalizedType']!='SUPPORT']
 branches=[r for r in free if re.fullmatch(r'T\d+\.P\d+:PIPE_END_2',r['id'])]
 nt=len(branches); assert len(free)==nt+2
 end=next(r for r in free if r['id']==f'MAIN{nt+1}:PIPE_END_2'); inlet=next(r for r in free if r['id']=='MAIN1:PIPE_END_1')
 pts=[f'T{nt}:EP2',end['anchorId']]; refs=[]
 for s in sorted(branches,key=lambda r:int(re.match(r'T(\d+)',r['id']).group(1))):
  a=anchors[s['anchorId']]['point']; distances=[]
  for t in pts:
   q=anchors[t]['point']; assert q['y']==q['z']==a['z']==0 and q['x']>a['x']
   distances.append(dict(pointAnchorId=t,lengthM=(abs(a['y'])+q['x']-a['x'])/1000,signedDeltaM=[(q['x']-a['x'])/1000,-a['y']/1000,0]))
  refs.append(dict(sourceAnchorId=s['anchorId'],sourcePortId=s['id'],routes=distances))
 receipt=json.loads((base/f'authored-{n}-receipt.json').read_text());assert hashlib.sha256(b).hexdigest()==receipt['sourceSha256']
 tiers.append(dict(authorJoints=n,sourceSha256=receipt['sourceSha256'],sourceBytes=len(b),recipe=receipt['recipe'],workingNodes=receipt['workingNodes'],workingEdges=receipt['workingEdges'],supportRows=len(rows('Supports')),pointAnchorIds=pts,inactiveInletAnchorId=inlet['anchorId'],inactiveInletPortId=inlet['id'],activeSources=refs))
print(json.dumps(dict(schema='independent-r23-aiv-exact-authored-route/1',basis='Exact validated synthetic batch XML SHA; explicit branch free-end ports, terminal/main tee outlet anchors, reciprocal links; orthogonal Y + X geometry sum independent of CFDEI traversal. Active branch source labels only; inlet inactive. No acoustic propagation.',tiers=tiers),indent=2))
