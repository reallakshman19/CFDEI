"""Independent SciPy sparse planar Euler–Bernoulli frame benchmark.
Frozen before TypeScript implementation; no CFDEI imports. All model dimensions and loads synthetic."""
import json, math,time,resource
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.linalg import spsolve,eigsh
D=.1683; t=.00711; E=200e9; rho=7850.; fluid=998.; b=D-2*t
A=math.pi*(D*D-b*b)/4; I=math.pi*(D**4-b**4)/64; mu=rho*A+fluid*math.pi*b*b/4
def fixture(ndof):
    nodes=[(0.,0.,(True,True,True),0.)]; edges=[]; free=0; modules=0
    def new(x,y,mask,parent,spring=0.):
        n=len(nodes);nodes.append((float(x),float(y),mask,spring));edges.append((parent,n));return n
    def free_node(x,y,parent):
        nonlocal free
        count=min(3,ndof-free);free+=count
        return new(x,y,tuple(i>=count for i in range(3)),parent)
    a=0
    while free<ndof:
        # Connected backbone with anchored ends of successive modules. Genuine branch junctions.
        x=2*modules
        j=free_node(x+1,0,a)
        # All intermediate backbone anchor x DOFs remain connected through actual frame axial stiffness.
        # Explicit bilateral ground spring stabilizes the free x DOF; y and theta fixed.
        if free<ndof:
            a=new(x+2,0,(False,True,True),j,1e8);free+=1
        else: a=new(x+2,0,(True,True,True),j)
        if free<ndof:free_node(x+1,8 if modules==0 else 1.15+(modules%7)*.04,j)
        if free<ndof:free_node(x+1.4,-5 if modules==0 else -1.05-(modules%5)*.05,j)
        modules+=1
    return nodes,edges,modules
def element(p,q):
    dx=q[0]-p[0];dy=q[1]-p[1];L=math.hypot(dx,dy);c=dx/L;s=dy/L
    T=np.array([[c,s,0,0,0,0],[-s,c,0,0,0,0],[0,0,1,0,0,0],[0,0,0,c,s,0],[0,0,0,-s,c,0],[0,0,0,0,0,1.]])
    K=np.zeros((6,6));M=np.zeros((6,6))
    axial=[0,3];bend=[1,2,4,5]
    K[np.ix_(axial,axial)]=E*A/L*np.array([[1,-1],[-1,1.]])
    K[np.ix_(bend,bend)]=E*I/L**3*np.array([[12,6*L,-12,6*L],[6*L,4*L*L,-6*L,2*L*L],[-12,-6*L,12,-6*L],[6*L,2*L*L,-6*L,4*L*L]])
    M[np.ix_(axial,axial)]=mu*L/6*np.array([[2,1],[1,2.]])
    M[np.ix_(bend,bend)]=mu*L/420*np.array([[156,22*L,54,-13*L],[22*L,4*L*L,13*L,-3*L*L],[54,13*L,156,-22*L],[-13*L,-3*L*L,-22*L,4*L*L]])
    return T.T@K@T,T.T@M@T,L
def case(n):
    start=time.perf_counter();nodes,edges,modules=fixture(n);dim=len(nodes)*3
    ik=[];jk=[];vk=[];vm=[];Ltot=0
    for a,b in edges:
        K,M,L=element(nodes[a],nodes[b]);Ltot+=L
        ii=[a*3+j for j in range(3)]+[b*3+j for j in range(3)]
        for i in range(6):
            for j in range(6):ik.append(ii[i]);jk.append(ii[j]);vk.append(K[i,j]);vm.append(M[i,j])
    Kbeam=coo_matrix((vk,(ik,jk)),shape=(dim,dim)).tocsr();M=coo_matrix((vm,(ik,jk)),shape=(dim,dim)).tocsr()
    spring=np.zeros(dim);spring[0::3]=[node[3] for node in nodes];from scipy.sparse import diags
    K=Kbeam+diags(spring)
    fixed=np.array([x for node in nodes for x in node[2]]);free=np.where(~fixed)[0];assert len(free)==n
    f=np.zeros(dim)
    for i,(_,_,mask,_) in enumerate(nodes):
        vals=[(i%7-3)*100.,-(i%5+1)*200.,(i%3-1)*25.]
        for k in range(3):
            if not mask[k]:f[3*i+k]=vals[k]
    u=np.zeros(dim);u[free]=spsolve(K[free][:,free],f[free]);r=K@u-f
    def sums(v):
        pts=np.array(nodes,dtype=object);x=np.array([p[0] for p in nodes]);y=np.array([p[1] for p in nodes])
        a=v.reshape(-1,3);return [float(a[:,0].sum()),float(a[:,1].sum()),float((a[:,2]+x*a[:,1]-y*a[:,0]).sum())]
    rf=r.copy();rf[free]=-spring[free]*u[free]
    val=eigsh(K[free][:,free],M=M[free][:,free],k=3,sigma=0,which='LM',return_eigenvectors=False,tol=1e-11)
    hz=sorted(np.sqrt(val)/2/math.pi)
    probes=sorted(set([int(free[i]) for i in [0,1,2,3,4,5,len(free)//2,len(free)-1]]))
    return {'freeDof':n,'physicalNodes':len(nodes),'elements':len(edges),'modules':modules,'connectedGroups':1,'fixedDof':dim-n,'axialGroundSpringCount':sum(1 for node in nodes if node[3]),'totalLengthM':Ltot,'totalMassKg':Ltot*mu,'signedApplied':sums(f),'signedReactions':sums(rf),'staticProbes':[{'globalDof':i,'displacement':float(u[i])} for i in probes],'staticCompliance':float(f@u),'frequencyHz':hz,'referenceWallMs':(time.perf_counter()-start)*1000}
print(json.dumps({'schema':'CFDEI-R23-planar-tree-reference/1','scope':'Uniform synthetic planar tree, fixed support DOFs and explicit bilateral axial spring supports; free-backbone connectivity, axial and bending, consistent mass. No cycles, shear, prestress, pressure, damping, contact, 3D or plant model.','material':{'odM':D,'wallM':t,'youngPa':E,'metalDensity':rho,'fluidDensity':fluid},'section':{'areaM2':A,'inertiaM4':I,'massKgM':mu},'gates':{'freqRel':1e-7,'staticRel':1e-8,'staticAbsolute':1e-10,'normalizedModalResidual':1e-7,'normalizedStaticResidual':1e-9,'normalizedGlobalEquilibrium':1e-9,'massRelative':1e-12,'orthogonality':1e-7,'maxTypedArrayBytes':32*1024*1024,'maxTierWallMs':10000,'maxIterationPerMode':120},'tiers':[case(n) for n in (1000,5000,10000)],'referencePeakRssBytes':resource.getrusage(resource.RUSAGE_SELF).ru_maxrss*1024},indent=2))
