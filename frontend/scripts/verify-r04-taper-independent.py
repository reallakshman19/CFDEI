"""Independent Rayleigh-Ritz continuum tapered beam eigenfrequency oracle.

The basis is distinct from CFDEI's piecewise cubic Hermite FEM: clamped global
trial functions s**2 P_j(2s-1), Gauss-Legendre quadrature, dense LAPACK eigenproblem.
No candidate output or source is imported. Numerical thresholds are the
pre-existing R04 plan (0.5% candidate f; refinement <=1%); the new reference
checks its own basis refinement <=1e-6. Not ASME qualification.
"""
import json, math, pathlib
import numpy as np
from numpy.polynomial import Polynomial, Legendre
from scipy.linalg import eigh

parameters={'length_m':.3,'root_od_m':.025,'tip_od_m':.012,'bore_m':.008,'young_pa':190e9,'solid_density':7800,'sensor_mass_kg_m':.1,'added_mass_kg_m':.15}
L,D,B,d,E,rho,m_s,m_a=parameters.values()
g,w=np.polynomial.legendre.leggauss(64)
s=(g+1)/2
w=w/2
od=D+(B-D)*s
A=math.pi*(od**2-d**2)/4
I=math.pi*(od**4-d**4)/64
levels=[]
for n in [6,8,10,12]:
    # Build with global shifted-Legendre polynomials; no FEM basis or code reuse.
    u=[Polynomial([0,0,1])*Legendre.basis(i,domain=[0,1]).convert(kind=Polynomial) for i in range(n)]
    N=np.array([p(s) for p in u])
    B2=np.array([p.deriv(2)(s)/L**2 for p in u])
    K=(B2*(w*E*I*L))@B2.T
    def freq(added):
        M=(N*(w*(rho*A+m_s+added)*L))@N.T
        return float(math.sqrt(eigh(K,M,subset_by_index=[0,0],eigvals_only=True)[0])/(2*math.pi))
    levels.append({'basis_count':n,'dry_hz':freq(0),'wet_hz':freq(m_a)})
change=max(abs(levels[-1][k]/levels[-2][k]-1) for k in ('dry_hz','wet_hz'))
assert change<=1e-6,change
result={'schema':'CFDEI-R04-independent-ritz/1','scope':'synthetic tapered fixed-root Euler-Bernoulli continuum, distributed sensor and fluid added mass, no structural mount/ASME PTC qualification','parameters':parameters,'oracle':'64-point Gauss-Legendre quadrature and scipy.linalg.eigh on clamped global shifted Legendre basis','levels':levels,'relative_oracle_refinement':change,'acceptance_relative_frequency':.005}
print(json.dumps(result,indent=2))
