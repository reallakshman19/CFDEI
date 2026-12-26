"""Independent fully occupied/prescribed momentum control only, no slug solver.

Directions are signed global unit vectors in the flow direction. Momentum and
pressure resultant on the pipe are kept distinct; the fixed-control-volume
sum is admitted only for fully specified steady synthetic state and common
external-reference pressure. No inferred flow regime, slug frequency, pressure
history, DLF, force adoption, or plant assessment.
"""
from math import sqrt,isfinite
def norm(v):return sqrt(sum(x*x for x in v))
def unit(v):
    if len(v)!=3 or any(not isfinite(x) for x in v) or abs(norm(v)-1)>1e-10:raise ValueError("Explicit global unit direction required")
    return tuple(v)
def requirepositive(*values):
    if any(not isfinite(v) or v<=0 for v in values):raise ValueError("Positive explicit physical values required")
def momentum_reaction(rho,A,U,ein,eout):
    requirepositive(rho,A,U);ei=unit(ein);eo=unit(eout)
    return tuple(rho*A*U*U*(a-b) for a,b in zip(ei,eo))
def pressure_thrust(Pin_gauge,Pout_gauge,Ain,Aout,ein,eout,common_external_reference):
    requirepositive(Ain,Aout);ei=unit(ein);eo=unit(eout)
    if not common_external_reference:raise ValueError("Explicit common external pressure reference required")
    if any(not isfinite(v) for v in (Pin_gauge,Pout_gauge)):raise ValueError("Finite declared signed pressure relative to external environment")
    return tuple(Pin_gauge*Ain*a-Pout_gauge*Aout*b for a,b in zip(ei,eo))
def delay(spacing,speed):
    requirepositive(speed)
    if not isfinite(spacing) or spacing<0:raise ValueError("Exact nonnegative physical path spacing")
    return spacing/speed
def shifted_intervals(starts,duration,spacing,speed):
    requirepositive(duration)
    if any(not isfinite(t) or t<0 for t in starts):raise ValueError("Finite nonnegative explicit event times")
    times=sorted(starts)
    travel=delay(spacing,speed)
    intervals=[(t+travel,t+travel+duration) for t in times]
    overlap=any(a[1]>b[0] for a,b in zip(intervals,intervals[1:]))
    return {"intervals_s":intervals,"disposition":"REVIEW_REQUIRED_NO_DOUBLE_COUNT" if overlap else "PRESCRIBED_INTERVALS_ONLY","force_history":None}
