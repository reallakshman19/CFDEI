"""Independent reviewed-arc numerical reference: quadrature of Hermite energy, exact rigid
constraint nullspace and LAPACK generalized eigensolution, not JS matrices."""
import json, sys
import numpy as np
from scipy.linalg import eigh, null_space
from numpy.polynomial.legendre import leggauss
def skew(v):
 x,y,z=v
 return np.array([[0,-z,y],[z,0,-x],[-y,x,0]])
def calculate(s, divisions):
 p={n['id']:np.array(list(n['xyzM'].values())) for n in s['nodes']}
 elastic=[]; rigid=[]
 for m in s['members']:
  a,b=m['from'],m['to']
  if m['kind']=='rigid': rigid.append(m);continue
  last=a
  curved=m['kind']=='arc'
  div=max(2,2*divisions) if curved else divisions
  if curved:
   center=np.array(list(m['centerM'].values()));normal=np.array(list(m['normal'].values()))
   radial=p[a]-center;arc_length=m['radiusM']*m['sweepRad']
  for j in range(1,div+1):
   nxt=b if j==div else f"{m['id']}/{j}"
   if j<div:
    if curved:
     theta=m['sweepRad']*j/div
     p[nxt]=center+np.cos(theta)*radial+np.sin(theta)*np.cross(normal,radial)
    else:p[nxt]=p[a]+j/div*(p[b]-p[a])
   member=m.copy()
   if curved:
    chord=np.linalg.norm(p[nxt]-p[last]);ratio=arc_length/div/chord
    member['massKgM']*=ratio;member['torsionalInertiaKgM']*=ratio;member['localZ']=normal.tolist()
   elastic.append((member,last,nxt));last=nxt
 ids=list(p); n=6*len(ids); K=np.zeros((n,n));M=K.copy(); C=[]
 def ix(a):return np.arange(6)+6*ids.index(a)
 for m,a,b in elastic:
  dx=p[b]-p[a];L=np.linalg.norm(dx);x=dx/L
  axis=np.array(m['localZ']) if 'localZ' in m else np.eye(3)[np.argmin(np.abs(x))];y=np.cross(axis,x);y/=np.linalg.norm(y);z=np.cross(x,y);R=np.array([x,y,z]);T=np.kron(np.eye(4),R)
  kl=np.zeros((12,12));ml=kl.copy()
  for q,w in zip(*leggauss(5)):
   t=(1+q)/2;w*=L/2
   N=np.array([1-t,t]);D=np.array([-1,1])/L
   H=np.array([1-3*t*t+2*t**3,L*(t-2*t*t+t**3),3*t*t-2*t**3,L*(-t*t+t**3)])
   HH=np.array([-6+12*t,L*(-4+6*t),6-12*t,L*(-2+6*t)])/L**2
   for indexes,nn,dd,stiff,mass in [([0,6],N,D,m['E']*m['A'],m['massKgM']),([3,9],N,D,m['G']*m['J'],m['torsionalInertiaKgM']),([1,5,7,11],H,HH,m['E']*m.get('Iz',m['I']),m['massKgM']),([2,4,8,10],H*np.array([1,-1,1,-1]),HH*np.array([1,-1,1,-1]),m['E']*m.get('Iy',m['I']),m['massKgM'])]:
    ii=np.ix_(indexes,indexes);kl[ii]+=w*stiff*np.outer(dd,dd);ml[ii]+=w*mass*np.outer(nn,nn)
  ii=np.ix_(np.r_[ix(a),ix(b)],np.r_[ix(a),ix(b)]);K[ii]+=T.T@kl@T;M[ii]+=T.T@ml@T
 for m in rigid:
  a,b=m['from'],m['to'];ia,ib=ix(a),ix(b);c=np.zeros((6,n));c[:,ib]=np.eye(6);c[:,ia]=-np.eye(6);c[:3,ia[3:]]=skew(p[b]-p[a]);C.extend(c)
  for i in [ia,ib]:M[i[:3],i[:3]]+=m['massKg']/2
 for r in s['supports']:
  i=ix(r['nodeId'])
  for j,fixed in enumerate(r['fixed']):
   if fixed:c=np.zeros(n);c[i[j]]=1;C.append(c)
   K[i[j],i[j]]+=r['springs'][j]
  for d in r.get('directional',[]):
   direction=np.array(list(d['direction'].values()));v=np.zeros(n);v[i[:3]]=direction
   if d['condition']=='fixed':C.append(v)
   else: K+=d['stiffnessNPerM']*np.outer(v,v)
 Q=null_space(np.asarray(C))
 kk=Q.T@K@Q;mm=Q.T@M@Q
 vals=eigh(kk,mm,subset_by_index=[0,s['modeCount']-1],driver='gvx')[0]
 return {'subdivisions':divisions,'freeDofs':kk.shape[0],'modeHz':(np.sqrt(vals)/(2*np.pi)).tolist()}
if __name__=='__main__':
 s=json.load(open(sys.argv[1]));s=s.get("scenario",s);r=json.load(open(sys.argv[2]));r=r.get("result",r);out=[]
 for d in s['meshLevels']:
  v=calculate(s,d);a=np.array(v['modeHz']);b=np.array([x['modeHz'] for x in next(x for x in r['levels'] if x['subdivisions']==d)['modes']]);v['maxRelativeDifference']=float(max(abs(a-b)/a));assert v['maxRelativeDifference']<.001,v;out.append(v)
 print(json.dumps(out,indent=2))
