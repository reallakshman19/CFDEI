"""Independent polygon centroid, force, moment and affine virtual work checks."""
import numpy as np
# Nonuniform, translated, tilted polygon, not a rectangle; independent
# direct shoelace polygon centroid in 2-D mapped to 3-D affine plane.
P=np.array([[0.,0.],[2.,0.],[1.7,1.1],[-.4,.7]])
A=np.array([[1.,.3],[.2,1.],[-.4,.8]])
x=P@A.T+np.array([3.,-2.,1.])
p1=np.roll(P,-1,axis=0); cross=P[:,0]*p1[:,1]-P[:,1]*p1[:,0]
c=((P+p1)*cross[:,None]).sum(axis=0)/(3*cross.sum())@A.T+[3.,-2.,1.]
a=np.linalg.norm(np.cross(x-x.mean(axis=0),np.roll(x,-1,axis=0)-x.mean(axis=0)),axis=1)
w=1/(3*len(x))+(a+np.roll(a,1))/(3*a.sum())
f=np.array([13.,-4.,22.]);g=w[:,None]*f
assert abs(w.sum()-1)<1e-14 and np.linalg.norm(w@x-c)<1e-13
assert np.allclose(g.sum(axis=0),f) and np.allclose(np.cross(x,g).sum(axis=0),np.cross(c,f))
B=np.array([[.03,-.01,.04],[.05,.01,0.],[-.02,.03,.01]])
t=np.array([.012,-.007,.005]); u=x@B.T+t
assert np.isclose((g*u).sum(),f@(B@c+t),rtol=1e-13)
# A non-affine nodal shape does not assert actual FV centroid work equality:
# actual accepted centroids and forces remain independently observed.
assert np.linalg.norm(x.mean(axis=0)-c)>0.01
print('PASS: skew polygon source centroid, force/moment, affine work; unequal arithmetic centroid falsifier')
