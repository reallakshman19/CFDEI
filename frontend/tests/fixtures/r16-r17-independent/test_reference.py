"""Validate the independent MOC oracle against immutable closed-form expectations."""
import json
from math import pi,sqrt,isclose
from pathlib import Path
from moc_reference import Pipe,Boundary,simulate

PACK=json.loads(Path(__file__).with_name('frozen_reference_expectations.json').read_text())
seeds={x['id']:x for x in PACK['benchmarks']}
results=[]
def near(a,b,rtol=1e-9,atol=1e-9):
    if abs(a-b)>max(atol,abs(b)*rtol):raise AssertionError(f"{a} vs {b}")
def node_at(r,t,n):
    i=next(i for i,x in enumerate(r["samples"]) if isclose(x["t_s"],t,rel_tol=0,abs_tol=1e-10))
    return r["samples"][i]["nodes"][n]
def first_arrival(r,selector,p0,scale):
    """Physical station reaches nonzero response; exact no interpolation beyond input evidence."""
    for i,s in enumerate(r["samples"]):
        if abs(selector(i)-p0)>1e-9*scale:return s["t_s"]
    return None
def check_junction_independent(r,pipes,node="J"):
    # Independently reconstruct node pressures and signed flow from exported
    # edge station arrays (not the solver's own residual field).
    p_error=0.;q_error=0.
    for h,s in zip(r["history"],r["samples"]):
        ports=[]
        for e in pipes:
            if e.start==node:
                P,Q=h[e.name][0];ports.append((P,Q))
            elif e.end==node:
                P,Q=h[e.name][-1];ports.append((P,-Q))
        if ports:
            p_error=max(p_error,max(abs(P-s["nodes"][node]["p_abs_pa"]) for P,Q in ports))
            q_error=max(q_error,abs(sum(Q for P,Q in ports)))
    near(p_error,0.,atol=1e-8);near(q_error,0.,atol=1e-12)
    return p_error,q_error
def single(id,dt):
    ref=seeds[id]
    p=Pipe("U","R","V",ref["length"],ref["area"],ref["rho"],ref["a"],ref["q0"])
    ramp=ref.get("ramp",0)
    q=lambda t:ref["q_final"] if not ramp else ref["q0"]+(ref["q_final"]-ref["q0"])*min(1.,max(0.,t/ramp))
    return simulate([p],{"R":Boundary("reservoir",lambda _:ref["p0"]),"V":Boundary("valve",q)},ref["p0"],dt,ref["duration"],pv=ref.get("pv",20000),uncertainty=ref.get("uncertainty",0))
x=seeds["R16-MOC-01"];f=x["closed_form"]
r=single(x["id"],x["dt"])
near(node_at(r,0.0,"V")["p_abs_pa"],f["valve_before_return_abs"])
near(node_at(r,0.199,"V")["p_abs_pa"],f["valve_before_return_abs"])
near(node_at(r,0.2,"V")["p_abs_pa"],f["valve_after_return_abs"])
q0=f["initial_q"]
reserve_change=next(s["t_s"] for s in r["samples"] if abs(s["nodes"]["R"]["ports"][0]["declared_edge_q_m3_s"]-q0)>1e-12)
near(reserve_change,f["arrival_reservoir_s"])
near(r["max_mass_residual_m3_s"],0.0,atol=1e-12)
assert all(abs(s["nodes"]["V"]["ports"][0]["declared_edge_q_m3_s"])<1e-12 for s in r["samples"])
fine=single(x["id"],x["dt"]/2)
near(node_at(fine,0.2,"V")["p_abs_pa"],f["valve_after_return_abs"])
results.append({"id":x["id"],"disposition":r["disposition"],"reservoir_arrival_s":reserve_change,"return_s":.2,"pre_return_abs_pa":node_at(r,.199,"V")["p_abs_pa"],"return_abs_pa":node_at(r,.2,"V")["p_abs_pa"],"max_mass_residual_m3_s":r["max_mass_residual_m3_s"],"refined_dt":x["dt"]/2,"status":"PASS"})
x=seeds["R16-MOC-02"];f=x["closed_form"];cases=[]
for dt in (x["dt"],x["dt"]/2,x["dt"]/4):
    r=single(x["id"],dt);assert r["disposition"]=="DOMAIN_INVALID" and r["load"] is None
    near(r["first_guard_bracket_interpolation_s"],f["first_valve_crossing_s"],atol=dt)
    assert r["first_guard_sample_s"]>=f["first_valve_crossing_s"]-1e-12
    assert r["first_guard_sample_s"]<=f["first_valve_crossing_s"]+dt+1e-12
    assert all(s["min_abs_pa"]>x["pv"] for s in r["samples"][:-1]) and r["samples"][-1]["min_abs_pa"]<x["pv"]
    # The post-crossing mathematical 10kPa extremum is analytical seed only; no continued physical solution.
    cases.append({"dt":dt,"first_guard_sample_s":r["first_guard_sample_s"],"first_guard_interpolation_s":r["first_guard_bracket_interpolation_s"],"terminal_diagnostic_min_abs_pa":r["samples"][-1]["min_abs_pa"],"disposition":r["disposition"]})
results.append({"id":x["id"],"analytic_linear_min_abs_pa":f["linear_min_abs"],"analytic_first_crossing_s":f["first_valve_crossing_s"],"refinements":cases,"governing_load":None,"status":"PASS"})
def linked(x,dt,branch=False):
    p0=x["p0"];dp=x["step"]
    def e(key,name,start,end):
        e=x[key];return Pipe(name,start,end,e["L"],e["area"],x["rho"],e["a"],0.)
    pipes=[e("edge_in","IN","R","J")];bc={"R":Boundary("reservoir",lambda _:p0+dp),"J":Boundary("junction")}
    for key,n in ([("edge_b","B"),("edge_c","C")] if branch else [("edge_out","B")]):
        pipes.append(e(key,n,"J","END"+n));bc["END"+n]=Boundary("reservoir",lambda _:p0)
    r=simulate(pipes,bc,p0,dt,x["duration"],pv=20000)
    return r,pipes
for id in ("R16-MOC-03","R16-MOC-04"):
    x=seeds[id];f=x["closed_form"];branch=id.endswith("04")
    r,pipes=linked(x,x["dt"],branch);assert r["disposition"]=="WITHIN_DECLARED_LIQUID_PHASE_BOUND"
    p0=x["p0"];dp=x["step"];tarrival=f["junction_arrival_s"]
    arrival=first_arrival(r,lambda i:r["samples"][i]["nodes"]["J"]["p_abs_pa"],p0,dp)
    near(arrival,tarrival)
    J=node_at(r,tarrival,"J")
    trans=(J["p_abs_pa"]-p0)/dp;refl=trans-1
    near(trans,f["T"]);near(refl,f["R"]);near(J["p_abs_pa"]-p0,f["junction_dp"])
    actual={x["edge"]:x["declared_edge_q_m3_s"] for x in J["ports"]}
    if branch:
        near(actual["B"],f["edge_b_q"]);near(actual["C"],f["edge_c_q"]);near(actual["IN"],f["in_q"])
    else:near(actual["IN"],f["junction_q"]);near(actual["B"],f["junction_q"])
    near(r["max_mass_residual_m3_s"],0,atol=1e-12)
    p_cont,q_cont=check_junction_independent(r,pipes)
    # Power flux uses perturbation pressure^2 / impedance; no coherent-source summation.
    power=refl**2+sum(trans**2*pipes[0].Z/e.Z for e in pipes[1:]);near(power,f["power_balance"])
    arr=[]
    for e in pipes[1:]:
        k=r["grid_counts"][e.name]//2
        xarr=first_arrival(r,lambda i:r["history"][i][e.name][k][0],p0,dp)
        near(xarr,f.get("branch_half_arrival_s",f.get("downstream_half_arrival_s")));arr.append(xarr)
    fine,_=linked(x,x["dt"]/2,branch);near(node_at(fine,tarrival,"J")["p_abs_pa"],J["p_abs_pa"])
    # Reversing the edge coordinate flips signed Q only. Pressure and branch
    # flow at the same physical joint must be invariant. Reverse row order too.
    rev=[Pipe(e.name,e.end,e.start,e.L,e.A,e.rho,e.a,-e.q0) if e.name=="IN" else e for e in reversed(pipes)]
    bc={"R":Boundary("reservoir",lambda _:p0+dp),"J":Boundary("junction")}
    for e in pipes[1:]:bc[e.end]=Boundary("reservoir",lambda _:p0)
    rev_r=simulate(rev,bc,p0,x["dt"],x["duration"],pv=20000)
    rev_j=node_at(rev_r,tarrival,"J")
    near(rev_j["p_abs_pa"],J["p_abs_pa"])
    rev_q={x["edge"]:x["declared_edge_q_m3_s"] for x in rev_j["ports"]}
    near(rev_q["IN"],-actual["IN"])
    for e in pipes[1:]:near(rev_q[e.name],actual[e.name])
    check_junction_independent(rev_r,rev)
    # Verify actual reflected pressure sign in trunk at a physical halfway probe,
    # not merely algebraically deriving R from the junction pressure.
    probe=r["grid_counts"]["IN"]//2
    val=r["history"][round(.15/x["dt"])]["IN"][probe][0]-p0
    near(val,dp*(1+f["R"]))
    results.append({"id":id,"status":"PASS","R":refl,"T":trans,"junction_dp_pa":J["p_abs_pa"]-p0,"junction_flow_m3_s":actual,"junction_arrival_s":arrival,"downstream_probe_arrival_s":arr,"upstream_probe_reflected_dp_pa":val-dp,"power_balance":power,"max_mass_residual_m3_s":r["max_mass_residual_m3_s"],"independently_reconstructed_pressure_continuity_pa":p_cont,"independently_reconstructed_mass_balance_m3_s":q_cont,"refined_dt":x["dt"]/2,"reversed_edge_and_row_order_invariant":True})
# Guard/invalid input: no heuristic phase selection or fractional CFL.
p=Pipe("P","A","B",100,.01,1000,1000,0)
b={"A":Boundary("reservoir",lambda _:1e6),"B":Boundary("valve",lambda _:0)}
for phase,pv in [("gas",20000),("multiphase",20000),("liquid",None)]:
    r=simulate([p],b,1e6,.001,.2,pv=pv,declared_phase=phase);assert r["disposition"]=="DIAGNOSTIC_ONLY" and not r["samples"] and r["load"] is None
r=simulate([p],b,20000,.001,.2,pv=20000);assert r["first_guard_sample_s"]==0 and r["disposition"]=="REVIEW_REQUIRED"
try:simulate([p],b,1e6,.003,.2,pv=20000)
except ValueError as e:assert "CFL=1" in str(e)
else:raise AssertionError("Implicit numerical grid resampling accepted")
r=simulate([p],{"A":Boundary("reservoir",lambda _:1e6),"B":Boundary("valve",lambda _:0)},1e6,.001,.2,pv=20000)
assert r["disposition"]=="WITHIN_DECLARED_LIQUID_PHASE_BOUND"
results.append({"id":"R16-NEGATIVE-CONTROLS","status":"PASS","checks":["missing Pv","gas/multiphase","initial saturation","CFL=1 explicit grid"]})
print(json.dumps({"schema":"CFDEI-R16-independent-oracle-results/1","status":"SYNTHETIC_ORACLE_VERIFICATION_ONLY","passed":len(results),"results":results,"engineeringQualified":False},indent=2))
