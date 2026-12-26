"""Independent direct SciPy verification on exact authored UXML bytes, before candidate.
Only this expressly synthetic PIPE/TEE fixture family; no CFDEI imports."""
import hashlib,json,math,time,resource,sys,xml.etree.ElementTree as ET
from pathlib import Path
from collections import defaultdict
import numpy as np
from scipy.sparse import coo_matrix,diags
from scipy.sparse.linalg import spsolve,eigsh
batch=Path(sys.argv[1]); small=Path(__file__).parent.parent/'tests/fixtures/r23-source-linked/small-nonuniform.uxml'
E_PROFILE={'P-A':200e9,'P-B':195e9,'P6':200e9}
TEE=(130e9,.004,7.5e-6)
def records(root,tag):
 a=[json.loads(e.attrib['data']) for e in root.find(tag)];assert len(a)==len({x['id'] for x in a});return {x['id']:x for x in a}
def coord(a):
 p=a['point'];assert p['z']==0
 return (p['x'],p['y'])
def near(a,b):assert math.isclose(a,b,rel_tol=1e-10,abs_tol=1e-7),(a,b)
def geometry(path):
 root=ET.parse(path).getroot();assert root.attrib=={'schemaVersion':'uxml-topology-v1','profile':'UXML-TOPOLOGY-FULL'}
 C,A,P,S,U=[records(root,t) for t in ('Components','Anchors','Ports','Segments','Supports')]
 assert set(x['type'] for x in C.values())<= {'PIPE','TEE','SUPPORT'}
 # These fixtures have unique working coordinates. Verify all coincident physical PORT pairs
 # carry exact reciprocal identity, so coordinate indexing does not invent links.
 pa=defaultdict(list)
 for pid,p in P.items():
  if C[p['componentId']]['type']!='SUPPORT':pa[coord(A[p['anchorId']])].append(pid)
 for p,ids in pa.items():
  assert len(ids) in [1,2]
  for pid in ids:assert P[pid]['connectsTo']==('ENDPOINT' if len(ids)==1 else next(i for i in ids if i!=pid))
 supports=defaultdict(list);station=defaultdict(list)
 for sid,s in U.items():
  h=s['hostCandidates'];assert len(h)==1 and h[0]['distanceMm']==0
  assert s['restraint']['kind']=='REST';p=coord(A[s['supportAnchorId']]);host=h[0]['componentId'];station[host].append((h[0]['stationMm'],p));supports[p].append(s['componentId'])
 members=[];pipeMass=teeMass=0
 for cid,c in C.items():
  raw=c['rawAttributes']
  if c['type']=='PIPE':
   p,q=coord(A[cid+':EP1']),coord(A[cid+':EP2']);L=math.dist(p,q);near(S[cid+':SEG']['length'],L)
   D=raw['CONNECTION-OD-MM']/1000;t=raw['CONNECTION-WALL-MM']/1000;b=D-2*t
   area=math.pi*(D*D-b*b)/4;I=math.pi*(D**4-b**4)/64;mu=area*raw['MATERIAL-DENSITY-KG-M3'];E=E_PROFILE[raw['CONNECTION-PROFILE-ID']]
   assert raw['FLUID-DENSITY-KG-M3']==0 and raw['INSULATION-THICKNESS']==0 and raw['CORROSION-ALLOWANCE']==0
   prior=p
   for at,s in sorted(station[cid]):
    near(math.dist(p,s),at);near(math.dist(s,q),L-at)
    members.append((prior,s,E,area,I,mu,cid));prior=s
   members.append((prior,q,E,area,I,mu,cid));pipeMass+=mu*L/1000
  if c['type']=='TEE':
   p=coord(A[cid+':CP']);legs=[coord(A[cid+':'+r]) for r in ('EP1','EP2','BP')]
   length=sum(math.dist(p,q) for q in legs)/1000;mass=raw['DRY-MASS-KG'];assert mass>0
   for q in legs:members.append((p,q,*TEE,mass/length,cid))
   teeMass+=mass
 pts=sorted({p for m in members for p in m[:2]});idx={p:i for i,p in enumerate(pts)}
 assert len(members)==len(pts)-1
 return pts,idx,members,supports,pipeMass,teeMass
def element(p,q,E,A,I,mu):
 dx=(q[0]-p[0])/1000;dy=(q[1]-p[1])/1000;L=math.hypot(dx,dy);c=dx/L;s=dy/L
 T=np.array([[c,s,0,0,0,0],[-s,c,0,0,0,0],[0,0,1,0,0,0],[0,0,0,c,s,0],[0,0,0,-s,c,0],[0,0,0,0,0,1.]])
 K=np.zeros((6,6));M=np.zeros((6,6));a=[0,3];b=[1,2,4,5]
 K[np.ix_(a,a)]=E*A/L*np.array([[1,-1],[-1,1.]])
 K[np.ix_(b,b)]=E*I/L**3*np.array([[12,6*L,-12,6*L],[6*L,4*L*L,-6*L,2*L*L],[-12,-6*L,12,-6*L],[6*L,2*L*L,-6*L,4*L*L]])
 M[np.ix_(a,a)]=mu*L/6*np.array([[2,1],[1,2.]])
 M[np.ix_(b,b)]=mu*L/420*np.array([[156,22*L,54,-13*L],[22*L,4*L*L,13*L,-3*L*L],[54,13*L,156,-22*L],[-13*L,-3*L*L,-22*L,4*L*L]])
 return T.T@K@T,T.T@M@T,L
def spring_for(ids,small):
 if not ids:return [0.,0.,0.]
 assert len(ids)==1
 name=ids[0]
 if small:return [2e6,3e6,1e5] if name=='S-BR' else [4e6,5e6,2e5]
 if name.startswith('T1.'):return [0.,0.,0.] # explicitly reviewed inactive first branch rests
 return [8e7,8e7,2e6]
def run(path,tag,authored):
 start=time.perf_counter();pts,idx,members,supports,pipeMass,teeMass=geometry(path);n=len(pts);dim=3*n
 ij=[];jj=[];kv=[];mv=[];totalL=0
 for p,q,E,A,I,mu,cid in members:
  k,m,l=element(p,q,E,A,I,mu);totalL+=l;dd=[idx[p]*3+i for i in range(3)]+[idx[q]*3+i for i in range(3)]
  for a in range(6):
   for b in range(6):ij.append(dd[a]);jj.append(dd[b]);kv.append(k[a,b]);mv.append(m[a,b])
 Kbeam=coo_matrix((kv,(ij,jj)),shape=(dim,dim)).tocsr();M=coo_matrix((mv,(ij,jj)),shape=(dim,dim)).tocsr()
 fixed=np.zeros(dim,dtype=bool);fixed[:3]=True;assert pts[0]==(0,0)
 spring=np.array([k for p in pts for k in spring_for(supports.get(p,[]),tag=='small')]);K=Kbeam+diags(spring);free=np.where(~fixed)[0]
 f=np.zeros(dim)
 for i,(x,y) in enumerate(pts):
  assert abs(x-round(x))<1e-6 and abs(y-round(y))<1e-6
  vals=[(round(x)%7-3)*100.,-(round(y)%5+1)*200.,(round(x+y)%3-1)*25.]
  if i:f[3*i:3*i+3]=vals
 u=np.zeros(dim);u[free]=spsolve(K[free][:,free],f[free]);r=K@u-f;rf=r.copy();rf[free]=-spring[free]*u[free]
 def sums(v):
  vv=v.reshape(-1,3);x=np.array([p[0]/1000 for p in pts]);y=np.array([p[1]/1000 for p in pts]);return [float(vv[:,0].sum()),float(vv[:,1].sum()),float((vv[:,2]+x*vv[:,1]-y*vv[:,0]).sum())]
 val=eigsh(K[free][:,free],M=M[free][:,free],k=4,sigma=0,which='LM',return_eigenvectors=False,tol=1e-10)
 hz=sorted(np.sqrt(val)/2/math.pi)
 probes=[{'pointMm':pts[i],'dof':j,'displacement':float(u[3*i+j])} for i in sorted(set([1,len(pts)//2,len(pts)-1])) for j in range(3)]
 return {'tag':tag,'sourceSha256':hashlib.sha256(path.read_bytes()).hexdigest(),'sourceBytes':path.stat().st_size,'authoredJoints':authored,'workingNodes':n,'elements':len(members),'freeDof':len(free),'fixedDof':3,'sourceSupportRows':sum(map(len,supports.values())),'activeSpringStations':sum(1 for p in pts if any(spring_for(supports.get(p,[]),tag=='small'))),'inactiveSourceStations':sum(1 for p in supports if not any(spring_for(supports[p],tag=='small'))),'totalMassKg':pipeMass+teeMass,'pipeDryMassKg':pipeMass,'declaredTeeMassKg':teeMass,'totalMemberLengthM':totalL,'signedApplied':sums(f),'signedReactions':sums(rf),'staticCompliance':float(f@u),'staticProbes':probes,'frequencyHz':hz[:3],'nextModeHz':hz[3],'referenceWallMs':(time.perf_counter()-start)*1000}
print(json.dumps({'schema':'CFDEI-R23-actual-source-review-reference/1','scope':'exact authored source UXML bytes, independent full sparse planar tree, reviewed synthetic dry mass/tee equivalent stiffness/support/load assumptions only','assumptions':{'pipeEByProfile':E_PROFILE,'teeLegEAI':TEE,'teeMass':'declared source dry allocated by leg length','pipeMass':'nominal source steel section and dry material density; no support mass inferred','rootClamp':'explicit synthetic global X/Y/Rz at (0,0)','largeSupport':'all source REST rows explicitly assigned synthetic bilateral springs [8e7,8e7,2e6] except T1 branch rows reviewed inactive (zero); not inferred from REST','smallSupport':'S-BR [2e6,3e6,1e5]; S-MAIN [4e6,5e6,2e5]','loads':'exact point coordinates deterministic synthetic signed Fx/Fy/Mz, root fixed loads zero'},'gates':{'freqRel':1e-6,'staticRel':1e-7,'staticAbs':1e-9,'massRel':1e-11,'normalizedModalResidual':1e-7,'normalizedStaticResidual':1e-8,'globalEquilibrium':1e-8,'orthogonality':1e-7,'maxTypedArrayBytes':33554432,'maxTierWallMs':60000,'maxIterationPerMode':240,'maxPhysicalNodes':12000,'maxFreeDof':36000},'tiers':[run(small,'small',8)]+[run(batch/f'authored-{n}.uxml',str(n),n) for n in (1000,5000,10000)],'referencePeakRssBytes':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024},indent=2))
