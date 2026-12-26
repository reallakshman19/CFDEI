import json,math
from pathlib import Path
from slug_reference import *
pack=json.loads(Path(__file__).with_name("frozen_reference_expectations.json").read_text())
seeds={x["id"]:x for x in pack["benchmarks"]}
results=[]
def near(a,b,tol=1e-9):assert abs(a-b)<=tol*max(1,abs(b)),(a,b)
def vector(a,b):
    assert len(a)==len(b)
    for x,y in zip(a,b):near(x,y)
x=seeds["R17-SLUG-01"];f=x["closed_form"];ei=x["ein"];eo=x["eout"]
r=momentum_reaction(x["rho"],x["area"],x["speed"],ei,eo)
vector(r,f["reaction_N"]);near(norm(r),f["magnitude_N"]);near(delay(x["spacing"],x["speed"]),f["delay_s"])
rot=lambda xyz:(-xyz[1],xyz[0],xyz[2]);neg=lambda xyz:tuple(-a for a in xyz)
rotated=momentum_reaction(x["rho"],x["area"],x["speed"],rot(ei),rot(eo));reverse=momentum_reaction(x["rho"],x["area"],x["speed"],neg(eo),neg(ei))
vector(rotated,f["rotated_z90_N"]);vector(reverse,f["reverse_route_N"]);vector(momentum_reaction(x["rho"],x["area"],x["speed"],ei,ei),f["straight_N"])
# Net fluid wall force opposite to pipe reaction for the isolated momentum control.
vector(tuple(-v for v in r),[-128,128,0])
results.append({"id":x["id"],"momentum_only_reaction_N":r,"magnitude_N":norm(r),"delay_s":delay(x["spacing"],x["speed"]),"global_z90_N":rotated,"reverse_route_N":reverse,"status":"PASS"})
x=seeds["R17-SLUG-02"];f=x["closed_form"]
m=momentum_reaction(x["rho"],x["area"],x["speed"],x["ein"],x["eout"])
p=pressure_thrust(x["pu_gauge_Pa"],x["pd_gauge_Pa"],x["area"],x["area"],x["ein"],x["eout"],True)
vector(p,f["pressure_thrust_N"]);vector(m,f["momentum_N"])
total=tuple(a+b for a,b in zip(m,p));vector(total,f["combined_CV_wall_reaction_N"])
try:pressure_thrust(10000,5000,.01,.01,[1,0,0],[0,1,0],False)
except ValueError:pass
else:raise AssertionError("Unjustified pressure datum accepted")
results.append({"id":x["id"],"momentum_N":m,"pressure_N":p,"prescribed_CV_wall_reaction_N":total,"status":"PASS","engineering_load_adoption":None})
x=seeds["R17-SLUG-03"];f=x["closed_form"]
s0=shifted_intervals(x["starts_s"],x["duration_each_s"],0.,x["speed"]);s1=shifted_intervals(x["starts_s"],x["duration_each_s"],x["spacing"],x["speed"])
vector([a[0] for a in s0["intervals_s"]],f["arrival_starts_at_first_s"]);vector([a[0] for a in s1["intervals_s"]],f["arrival_starts_at_second_s"]);assert s1["disposition"]==f["overlap_disposition"] and s1["force_history"] is None
assert shifted_intervals([0,1],.5,0,4)["disposition"]=="PRESCRIBED_INTERVALS_ONLY"
# Binary occupancy is an input indicator, not a count-to-force formula.
a,b=s0["intervals_s"][0];vector([int(a<=-.1<b),int(a<=0.<b)],f["initial_occupancy"])
try:momentum_reaction(800,.01,4,[1,1,0],[0,1,0])
except ValueError:pass
else:raise AssertionError("Unreviewed nonunit direction accepted")
results.append({"id":x["id"],"first_location":s0,"second_location":s1,"status":"PASS"})
print(json.dumps({"schema":"CFDEI-R17-independent-seed-results/1","status":"SYNTHETIC_PRESCRIBED_CONTROL_ONLY","passed":len(results),"results":results,"engineeringQualified":False},indent=2))
