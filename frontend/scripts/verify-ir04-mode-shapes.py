import sys, json, math, hashlib, collections, time, os
from pathlib import Path
import xml.etree.ElementTree as ET
import numpy as np
from scipy.sparse import coo_matrix,diags
from scipy.sparse.linalg import spsolve,eigsh
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def source_geom(p):
 r=ET.parse(p).getroot()
 parse=lambda name:[json.loads(x.attrib['data']) for x in r.findall(name+'/Item')]
 comps={c['id']:c for c in parse('Components')}; anchors={a['id']:a for a in parse('Anchors')}; roles=collections.defaultdict(dict)
 for a in anchors.values():roles[a['componentId']][a['role']]=a['id']
 point=lambda id:tuple(float(anchors[id]['point'][a])/1000 for a in ('x','y','z'))
 supports=collections.defaultdict(list)
 for s in parse('Supports'):
  for i,h in enumerate(s['hostCandidates']):supports[h['segmentId']].append((h['stationMm'],point(s['supportAnchorId']),s['id']+'#'+str(i)))
 key=lambda p:tuple(round(v,9) for v in p)
 edges={}; ports=set(); rows={}
 for seg in parse('Segments'):
  if seg['type']=='PIPE_AXIS':
   a,b=point(seg['startAnchorId']),point(seg['endAnchorId']);ports.update((key(a),key(b)))
   split=[(0,a,None),*supports[seg['id']],(math.dist(a,b)*1000,b,None)]
   split.sort()
   for station,t,sid in split:
    if sid:rows[sid]=key(t)
   for (_,u,_),(_,v,_) in zip(split,split[1:]):
    edges[(seg['componentId'],seg['id'],tuple(sorted((key(u),key(v)))))]='PIPE_AXIS'
  elif seg['type']=='TEE_MAIN_RUN':
   role=roles[seg['componentId']];c=point(role['CP'])
   for port in ('EP1','EP2','BP'):
    a=point(role[port]);ports.add(key(a));edges[(seg['componentId'],role[port],tuple(sorted((key(c),key(a)))))]='TEE_LEG'
 return comps,edges,ports,rows
def solve(source,assign,browser):
 t=time.perf_counter();c,edges,ports,rows=source_geom(source);r=json.loads(assign.read_text());b=json.loads(browser.read_text())
 assert sha(source)==r['sourceSha256']==b['sourceSha256']
 ns=r['nodes'];ids={n['id']:i for i,n in enumerate(ns)}
 assert len(ids)==len(ns)
 xy=np.array([[n['xM'],n['yM']] for n in ns]); ck=lambda i:(round(float(xy[i,0]),9),round(float(xy[i,1]),9),0.)
 actual_nodes={ck(i) for i in range(len(ns))}
 expected_nodes={node for e in edges for node in e[2]}
 assert actual_nodes==expected_nodes, (len(actual_nodes),len(expected_nodes))
 assert len(actual_nodes)==len(ns), 'coincident source identity ambiguity'
 actual_edges={}; actual_rows={s:ck(i) for i,n in enumerate(ns) for s in n['sourceRows']};assert rows==actual_rows
 for m in r['members']:
  i,j=ids[m['from']],ids[m['to']];k=(m['sourceComponentId'],m['sourceSegmentId'],tuple(sorted((ck(i),ck(j)))))
  assert k not in actual_edges
  actual_edges[k]=m['kind']
 assert edges==actual_edges, (len(edges),len(actual_edges))
 # Independent numerical integration of axial linear and cubic Hermite interpolation.
 w,xi=np.polynomial.legendre.leggauss(4); # correct variable names swapped below
 gauss,weight=np.polynomial.legendre.leggauss(4)
 rr=[];cc=[];ks=[];ms=[];mass=0.;length=0.;tee_mass=collections.defaultdict(float)
 for m in r['members']:
  i,j=ids[m['from']],ids[m['to']];d=xy[j]-xy[i];L=np.linalg.norm(d);co,si=d/L
  E,A,I,mu=(m[x] for x in ('E','A','I','mu'));length+=L;mass+=mu*L
  src=c[m['sourceComponentId']]['rawAttributes']
  if m['kind']=='PIPE_AXIS':
   od=src['CONNECTION-OD-MM']*.001;id_=od-2*src['CONNECTION-WALL-MM']*.001
   expectA=math.pi*(od**2-id_**2)/4;expectI=math.pi*(od**4-id_**4)/64
   assert math.isclose(A,expectA,rel_tol=1e-12) and math.isclose(I,expectI,rel_tol=1e-12) and math.isclose(mu,expectA*src['MATERIAL-DENSITY-KG-M3'],rel_tol=1e-12)
  else:tee_mass[m['sourceComponentId']]+=mu*L
  S=np.zeros((6,6));Mass=np.zeros((6,6))
  ax=np.array([-1/L,0,0,1/L,0,0])
  for x,g in zip(gauss,weight):
   p=(x+1)/2;dv=np.array([0,(-6+12*p)/L**2,(-4+6*p)/L,0,(6-12*p)/L**2,(-2+6*p)/L])
   Nax=np.array([1-p,0,0,p,0,0]);Nv=np.array([0,1-3*p*p+2*p**3,L*(p-2*p*p+p**3),0,3*p*p-2*p**3,L*(-p*p+p**3)])
   S+=(E*A*np.outer(ax,ax)+E*I*np.outer(dv,dv))*g*L/2
   Mass+=mu*(np.outer(Nax,Nax)+np.outer(Nv,Nv))*g*L/2
  Q=np.array([[co,si,0],[-si,co,0],[0,0,1.]])
  T=np.zeros((6,6));T[:3,:3]=Q;T[3:,3:]=Q;S=T.T@S@T;Mass=T.T@Mass@T
  dofs=np.array([3*i,3*i+1,3*i+2,3*j,3*j+1,3*j+2]);rr.extend(np.repeat(dofs,6));cc.extend(np.tile(dofs,6));ks.extend(S.ravel());ms.extend(Mass.ravel())
 for k,m in tee_mass.items():assert math.isclose(m,c[k]['rawAttributes']['DRY-MASS-KG'],rel_tol=1e-12)
 n=3*len(ns);K0=coo_matrix((ks,(rr,cc)),shape=(n,n)).tocsc();M=coo_matrix((ms,(rr,cc)),shape=(n,n)).tocsc()
 f=np.array([a for x in ns for a in x['loads']],dtype=float);spr=np.array([a for x in ns for a in x['springs']],dtype=float)
 fixed=np.array([a for x in ns for a in x['fixed']],dtype=bool);free=np.flatnonzero(~fixed)
 K=K0+diags(spr,format='csc');Kr=K[free][:,free];Mr=M[free][:,free]
 u=np.zeros(n);u[free]=spsolve(Kr,f[free]);reac=-spr*u;reac[fixed]=(K@u-f)[fixed]
 def signed(v):v=v.reshape(-1,3);return [float(v[:,0].sum()),float(v[:,1].sum()),float((xy[:,0]*v[:,1]-xy[:,1]*v[:,0]+v[:,2]).sum())]
 res=K@u-f; freeres=float(np.linalg.norm(res[free])/max(np.linalg.norm(f[free]),1e-30))
 vals_all,vecs_all=eigsh(Kr,k=4,M=Mr,sigma=0,which='LM',tol=1e-10,v0=np.ones(len(free)))
 ix_all=np.argsort(vals_all);vals_all=vals_all[ix_all];vecs_all=vecs_all[:,ix_all];vals=vals_all[:3];vecs=vecs_all[:,:3]
 ix=np.argsort(vals);vals=vals[ix];vecs=vecs[:,ix];freq=np.sqrt(vals)/(2*np.pi)
 mr=Mr@vecs;kr=Kr@vecs;modalres=[float(np.linalg.norm(kr[:,j]-vals[j]*mr[:,j])/(np.linalg.norm(kr[:,j])+abs(vals[j])*np.linalg.norm(mr[:,j]))) for j in range(3)]
 orth=float(np.max(np.abs(vecs.T@mr-np.eye(3))))
 compare=np.array([m['frequencyHz'] for m in b['modes']])
 ev=b.get('modeShapeEvidence')
 if ev is None:raise ValueError('Explicit candidate modeShapeEvidence missing')
 assert ev['schema']=='CFDEI-modal-vector-evidence/1'
 assert ev['normalization']=='MASS_NORMALIZED'
 assert ev['dofs']==['ux','uy','rz']
 assert ev['sourceSha256']==r['sourceSha256'] and ev['reviewSha256']==b['reviewSha256']
 assert set(ev['nodeIds'])==set(ids) and len(ev['nodeIds'])==len(ids)
 assert len(ev['vectors'])==3
 order=[ev['nodeIds'].index(q['id']) for q in ns] if len(ns)<100 else None
 if order is None:
  zp={v:i for i,v in enumerate(ev['nodeIds'])};order=[zp[q['id']] for q in ns]
 Cfull=np.column_stack([np.asarray(v,dtype=float).reshape(-1,3)[order].ravel() for v in ev['vectors']])
 assert Cfull.shape==(n,3) and np.all(np.isfinite(Cfull))
 assert np.max(np.abs(Cfull[fixed]))<=1e-10
 C=Cfull[free,:];mass_gram=C.T@(Mr@C);orth_c=float(np.max(np.abs(mass_gram-np.eye(3))))
 assert orth_c<=1e-7,orth_c
 cross=vecs.T@(Mr@C)
 mac=np.abs(cross)**2
 candidate_residual=[float(np.linalg.norm(Kr@C[:,i]-compare[i]**2*(2*np.pi)**2*(Mr@C[:,i]))/(np.linalg.norm(Kr@C[:,i])+abs(compare[i]**2*(2*np.pi)**2)*np.linalg.norm(Mr@C[:,i]))) for i in range(3)]
 assert max(candidate_residual)<=1e-7,candidate_residual
 assert max(abs(compare-freq)/freq)<=1e-6,(compare,freq)
 assert max(modalres)<=1e-7 and orth<=1e-7,(modalres,orth)
 ref_freq=np.sqrt(vals_all)/(2*np.pi)
 # Cluster threshold is a reporting/matching rule, not relaxed frequency,
 # equilibrium or eigen residual tolerance. An incomplete cluster is HELD.
 groups=[];i=0
 while i<3:
  j=i+1
  while j<4 and abs(ref_freq[j]/ref_freq[j-1]-1)<1e-3:j+=1
  if j>3:groups.append({'indices':list(range(i,4)),'status':'HELD_CLUSTER_TRUNCATED'});break
  block=cross[i:j,i:j];sing=np.linalg.svd(block,compute_uv=False)
  groups.append({'indices':list(range(i,j)),'minSquaredCanonicalCorrelation':float(min(abs(sing)**2)),'status':'PASS' if min(abs(sing)**2)>=.99 else 'FAIL'})
  i=j
 assert all(x['status']=='PASS' for x in groups),groups
 evidence={'candidateMassOrthogonality':orth_c,'independentMassMAC':mac.tolist(),'clusterGroups':groups,'maxIndependentCandidateResidual':max(candidate_residual),'candidateModeShapesExported':True}
 byxy={(round(float(d['xM']),9),round(float(d['yM']),9)):d for d in b['displacements']}
 db=np.array([[byxy[tuple(np.round(q,9))][k] for k in ('uxM','uyM','rzRad')] for q in xy]).ravel()
 rel_disp=float(np.linalg.norm(u-db)/max(np.linalg.norm(u),1e-30))
 assert rel_disp<=1e-7,rel_disp
 assert abs(mass-b['totalMassKg'])/mass<=1e-11
 return {'sourceSha256':sha(source),'sourceBytes':source.stat().st_size,'authoredPortCoordinates':len(ports),'workingNodes':len(ns),'edges':len(edges),'supportRows':len(rows),'freeDof':len(free),'verifiedSourceEdges':len(actual_edges),'independentMassKg':mass,'candidateMassKg':b['totalMassKg'],'massRelativeError':abs(mass-b['totalMassKg'])/mass,'lengthM':length,'independentCompliance':float(f@u),'candidateCompliance':b['staticCompliance'],'complianceRelativeError':abs(f@u-b['staticCompliance'])/abs(f@u),'independentSignedApplied':signed(f),'independentSignedReactions':signed(reac),'candidateReactions':b['signedReactions'],'independentFreeResidual':freeres,'candidateGlobalEquilibrium':b['globalEquilibrium'],'independentFreqHz':freq.tolist(),'candidateFreqHz':compare.tolist(),'maxFrequencyRelativeError':float(np.max(np.abs(freq-compare)/freq)),'independentModalResidual':modalres,'independentMassOrthogonality':orth,'displacementRelativeL2Error':rel_disp,'modeEvidence':evidence,'elapsedS':time.perf_counter()-t}
# Independent mathematical adversarial controls: equal-rank repeated mode bases
# may rotate, while a mismatched subspace or opposite relative rotation fails.
a=np.eye(3)[:,:2];q=np.array([[1,1],[-1,1]])/np.sqrt(2);rot=a@q
assert np.allclose(abs(a.T@rot)**2,0.5)
assert min(np.linalg.svd(a.T@rot,compute_uv=False)**2)>=.99
bad=np.eye(3)[:,[0,2]];assert min(np.linalg.svd(a.T@bad,compute_uv=False)**2)<.99
v=np.array([1.,1.])/np.sqrt(2);wrong=np.array([1.,-1.])/np.sqrt(2)
assert abs(v@wrong)**2<.99
base=Path.cwd();h=Path(os.environ.get('CFDEI_BROWSER_EVIDENCE','browser-evidence')).resolve();candidate_dir=h/'ir04-mode-shapes';results=[]
for tag in ['small','1000','5000','10000']:
 src=base/'tests'/'fixtures'/'r23-source-linked'/'small-nonuniform.uxml' if tag=='small' else h/'r23-large-authoring'/f'authored-{tag}.uxml'
 a=h/'r23-actual-source'/f'review-{tag}.json';b=candidate_dir/f'browser-{tag}.json'
 try: o=solve(src,a,b);o['tag']=tag
 except Exception as e: o={'tag':tag,'error':repr(e)}
 print(json.dumps(o),flush=True);results.append(o)
(candidate_dir/'independent-mode-mac.json').write_text(json.dumps(results,indent=2))
assert len(results)==4 and all('error' not in x for x in results),results
print(json.dumps({'passed':4,'scope':'Independent mass MAC and residuals for exact authored source four tiers','results':results}))

