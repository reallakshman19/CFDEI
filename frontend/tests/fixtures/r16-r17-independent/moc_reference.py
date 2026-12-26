"""Independent, standard-library lossless pressure/flow MOC mathematical reference.

No candidate imports; explicit pipes and boundary declarations. Standard fixed-grid
characteristics on each uniform edge using exact integer CFL=1. Pressure is absolute,
Q is signed in the declared edge orientation. Boundary conditions are reservoir
pressure and imposed terminal outflow. This is deliberately NOT a production solver:
no friction/elevation/area taper, valve Cv, pump, nonlinear gas/two-phase/column
separation, structural excitation, distributed load or nonlinear coupling.
"""
from dataclasses import dataclass
from collections import defaultdict
from math import isfinite
from typing import Callable

@dataclass(frozen=True)
class Pipe:
    name: str
    start: str
    end: str
    L: float
    A: float
    rho: float
    a: float
    q0: float
    @property
    def Z(self):
        return self.rho*self.a/self.A

@dataclass(frozen=True)
class Boundary:
    kind: str  # reservoir fixed/specified P-absolute; valve signed terminal outward flow; junction
    value: Callable[[float],float] = lambda _:0.0

def simulate(pipes, boundaries, p0, dt, duration, *, pv, uncertainty=0.0, declared_phase="liquid"):
    if declared_phase != "liquid" or pv is None:
        return {"disposition":"DIAGNOSTIC_ONLY","reason":"Missing single-phase liquid / vapor evidence","samples":[],"load":None}
    assert all(isfinite(x) for x in [p0,dt,duration,pv,uncertainty])
    if min(p0,dt,duration,pv)<=0 or uncertainty<0:
        raise ValueError("Explicit positive absolute p0/Pv/time/grid and nonnegative uncertainty")
    if len({e.name for e in pipes}) != len(pipes):
        raise ValueError("Duplicate reach")
    incidence=defaultdict(list)
    states={}
    count={}
    for e in pipes:
        if e.start==e.end or min(e.L,e.A,e.a,e.rho)<=0 or not all(isfinite(x) for x in [e.L,e.A,e.a,e.rho,e.q0]):
            raise ValueError("Invalid uniform reach")
        n=round(e.L/e.a/dt)
        if n<1 or abs(n-e.L/e.a/dt)>1e-9:
            raise ValueError("Exact integer CFL=1 grid required per edge; choose smaller admissible time step")
        count[e.name]=n
        states[e.name]=[(p0,e.q0)]*(n+1)
        incidence[e.start].append((e,0));incidence[e.end].append((e,-1))
    if set(boundaries)!=set(incidence):
        raise ValueError("All nodes require explicit boundary/continuity role")
    if not pipes:raise ValueError("No pipes")
    seen={pipes[0].start}
    while True:
        s=seen|{e.end for e in pipes if e.start in seen}|{e.start for e in pipes if e.end in seen}
        if s==seen:break
        seen=s
    if seen!=set(incidence):
        raise ValueError("Disconnected network: select independently reviewed connected group")
    for node,bc in boundaries.items():
        if bc.kind not in {"reservoir","valve","junction"}:
            raise ValueError("Unknown boundary role")
        if bc.kind!="junction" and len(incidence[node])!=1:
            raise ValueError("Reservoir/valve boundary must be terminal")
        if bc.kind=="junction":
            q=sum(e.q0*(1 if k==0 else -1) for e,k in incidence[node])
            if abs(q)>1e-12*max(1,sum(abs(e.q0) for e,k in incidence[node])):
                raise ValueError("Initial junction flow is not balanced")
    total=round(duration/dt)
    if total<1 or abs(total-duration/dt)>1e-9:
        raise ValueError("Duration must be exact grid multiple")
    if total*sum(count.values())>2e6:
        raise ValueError("Small independent comparator bound exceeded")
    samples=[];history=[];largest_q_residual=0.;crossing=None
    def note(t, node_data, stage):
        nonlocal largest_q_residual
        # Check every pipe grid station, including exact computed boundaries.
        locations=[(e.name,j,P) for e in pipes for j,(P,Q) in enumerate(states[e.name])]
        if any(not isfinite(P) or not isfinite(Q) for pairs in states.values() for P,Q in pairs):raise ValueError("Nonfinite characteristic state")
        edge,j,pmin=min(locations,key=lambda row:row[2])
        largest_q_residual=max(largest_q_residual,max((abs(x["mass_residual_m3_s"]) for x in node_data.values() if x["mass_residual_m3_s"] is not None),default=0.))
        samples.append({"t_s":t,"stage":stage,"min_abs_pa":pmin,"minimum_edge":edge,"minimum_station_index":j,"nodes":node_data})
        history.append({name:tuple(pairs) for name,pairs in states.items()})
        return pmin
    def solve_boundary(t, incoming):
        # At each node, incoming characteristic c=P-ZQ (edge start) or
        # c=P+ZQ (edge end). Q_out=(P-c)/Z in BOTH cases using node-outward sign.
        node_data={}
        for node,ports in incidence.items():
            b=boundaries[node]
            c=[incoming[e.name,k] for e,k in ports]
            if b.kind=="reservoir":
                P=float(b.value(t));qo=None
            else:
                qo=float(b.value(t)) if b.kind=="valve" else 0.
                P=(sum(ci/e.Z for ci,(e,k) in zip(c,ports))-qo)/sum(1/e.Z for e,k in ports)
            if not isfinite(P):raise ValueError("Nonfinite boundary pressure")
            outflow=[]
            for ci,(e,k) in zip(c,ports):
                qout=(P-ci)/e.Z
                q=qout if k==0 else -qout
                states[e.name][k]=(P,q)
                outflow.append({"edge":e.name,"outward_q_m3_s":qout,"declared_edge_q_m3_s":q})
            qr=None if qo is None else sum(r["outward_q_m3_s"] for r in outflow)+qo
            node_data[node]={"p_abs_pa":P,"ports":outflow,"prescribed_external_outflow_m3_s":qo,"mass_residual_m3_s":qr}
        return node_data
    # Initial fields at t=0^- satisfy declared uniform pressure and flow.
    # Start the event at t=0, using incoming characteristic from those fields;
    # this captures exact head onset instead of introducing a one-step delay.
    incoming={(e.name,k):p0+(-1 if k==0 else 1)*e.Z*e.q0 for e in pipes for k in (0,-1)}
    nodes=solve_boundary(0.,incoming)
    pmin=note(0.,nodes,"event_start")
    if min(p0,pmin)<=pv+uncertainty:
        return {"disposition":"DOMAIN_INVALID" if min(p0,pmin)<pv else "REVIEW_REQUIRED","reason":"Vapor guard at initial/event boundary","samples":samples,"history":history,"first_guard_sample_s":0.,"grid_counts":count,"max_mass_residual_m3_s":largest_q_residual,"load":None}
    for it in range(1,total+1):
        t=it*dt
        old={k:tuple(v) for k,v in states.items()}
        incoming={}
        for e in pipes:
            a=old[e.name];n=count[e.name];Z=e.Z
            # Characteristics are evaluated along exactly one cell per dt.
            # P+ZQ moves downstream, P-ZQ moves upstream.
            cp=[P+Z*Q for P,Q in a];cm=[P-Z*Q for P,Q in a]
            incoming[e.name,0]=cm[1];incoming[e.name,-1]=cp[n-1]
            for j in range(1,n):
                states[e.name][j]=((cp[j-1]+cm[j+1])/2,(cp[j-1]-cm[j+1])/(2*Z))
        nodes=solve_boundary(t,incoming)
        pmin=note(t,nodes,"computed")
        if pmin<=pv+uncertainty:
            # Do not continue an invalid one-phase model. Retain diagnostic
            # crossing sample and linear interpolated bracket, never clip.
            threshold=pv+uncertainty
            crossings=[]
            for e in pipes:
                for j,(after,flow) in enumerate(states[e.name]):
                    before=old[e.name][j][0]
                    if before>threshold>=after:
                        crossings.append(t-dt+dt*(before-threshold)/(before-after))
            crossing=min(crossings,default=t)
            return {"disposition":"DOMAIN_INVALID" if pmin<pv else "REVIEW_REQUIRED","reason":"At or below vapor/uncertainty guard; stop model","samples":samples,"history":history,"first_guard_sample_s":t,"first_guard_bracket_interpolation_s":crossing,"grid_counts":count,"max_mass_residual_m3_s":largest_q_residual,"load":None}
    return {"disposition":"WITHIN_DECLARED_LIQUID_PHASE_BOUND","reason":"Reference model only; not plant surge","samples":samples,"history":history,"grid_counts":count,"max_mass_residual_m3_s":largest_q_residual,"load":None}
