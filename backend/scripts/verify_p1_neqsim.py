"""Real NeqSim process-isolation campaign. No mocked property provider."""
import json
import multiprocessing as mp
import os
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app.schemas import LineScreeningInput
from app.services.fluid_properties import resolve_fluid


def evaluate(case):
    name,phase,composition,pressure,temp,expected_mw=case
    item=LineScreeningInput(line_id=name,fluid_type=phase,composition=composition,eos="srk",
        temp_c=temp,press_bara=pressure,mass_flow_kg_s=1,pipe_id_m=.1,wall_thickness_m=.005,support_class="medium_stiff")
    p=resolve_fluid(item)
    return dict(id=name,pid=os.getpid(),phase=phase,density=p.density,viscosity=p.viscosity,
                sound_speed=p.sound_speed,molar_mass=p.molar_mass,expected_mw=expected_mw,
                passed=abs(p.molar_mass-expected_mw)<.02 and min(p.density,p.viscosity,p.sound_speed)>0)


if __name__=="__main__":
    cases=[("methane","gas",{"methane":1},20,40,16.043),
           ("decane","liquid",{"n-decane":1},20,40,142.285),
           ("nitrogen","gas",{"nitrogen":1},10,20,28.0134),
           ("propane","gas",{"propane":1},1,20,44.097)]
    ctx=mp.get_context("spawn")
    with ctx.Pool(4,maxtasksperchild=1) as pool:
        results=pool.map(evaluate,cases,chunksize=1)
    success=len(set(x["pid"] for x in results))==4 and all(x["passed"] for x in results)
    print(json.dumps(dict(runtime="neqsim actual JVM, 4 spawned processes; not Celery integration",passed=success,results=results),indent=2))
    sys.exit(0 if success else 1)
