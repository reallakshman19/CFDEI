import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {nativePreflight} from "../src/engineering/nativePreflight.ts";
import {dfgCellCounts,dfgPlan,dfgSolve,readDfgInputs} from "../src/engineering/dfgFlow.ts";
import {profiles} from "../src/engineering/profiles.ts";
const common={pipe_id_m:.3048,bend_radius_d:1.5,dry_run:false,density_kg_m3:48.5,viscosity_pa_s:1.45e-5,
  inlet_velocity_m_s:22,target_fs_hz:400,sim_duration_s:1,burn_in_s:.02};
const makeFip=(geometry,edge="sharp")=>({case_type:"deadleg_fip_les",dead_leg_spec:{
  geometry,junction_edge:edge,branch_id_m:.102,branch_length_m:.22,circular_cells_per_diameter:9,chamfer_radius_m:.015,
  pressure_probe_fractions:[.8,.15,.5],sound_speed_m_s:347.2,operating_pressure_pa:101325,operating_temp_k:300,molar_mass_kg_kmol:28.97,
}});
const fw={case_type:"thermowell_viv_fsi",thermowell_spec:{insertion_length_m:.20,root_od_m:.024,tip_od_m:.018,bore_id_m:.0066,
  tip_thickness_m:.003,solid_circumferential_sectors:null,solid_axial_cells:null}};
const specs=[];
for(const mesh_profile of [null,"coarse","medium","fine"]){
  for(const part of [{case_type:"elbow_fit_des"},makeFip("circular_saddle"),makeFip("square_surrogate"),makeFip("square_surrogate","chamfered"),fw])
    specs.push({...common,...part,mesh_profile});
}
specs.push({...common,...fw,mesh_profile:"fine",thermowell_spec:{...fw.thermowell_spec,solid_circumferential_sectors:32,solid_axial_cells:24}});
const repoPython=process.env.CFDEI_PYTHON??"python";
const native=JSON.parse(execFileSync(repoPython,[fileURLToPath(new URL("native-preflight-deck-probe.py",import.meta.url))],{input:JSON.stringify(specs),encoding:"utf8"}));
for(const [i,spec] of specs.entries()){
  const p=nativePreflight(spec);
  assert.deepEqual(p.issues,[],JSON.stringify(spec));
  for(const [key,n] of Object.entries(native[i])){
    if(key==="probes"){
      assert.equal(p.geometry.kind,"fip");
      assert.deepEqual(p.geometry.probes.map(x=>x.name),["Cap probe","Extra 1","Extra 2","Extra 3"]);
      assert.deepEqual(p.geometry.probes.slice(1).map(x=>x.fraction),[.8,.15,.5]);
      p.geometry.probes.forEach((probe,j)=>assert.ok(Math.abs(probe.axisYM-n[j])<1e-12));
    }else{
      const value=p.entries.find(x=>x.key===key)?.value;
      assert.ok(Math.abs(value-n)<1e-10,JSON.stringify({i,key,expected:n,actual:value}));
    }
  }
}
const circular={...common,...makeFip("circular_saddle"),mesh_profile:null};
const tw={...common,...fw,mesh_profile:"fine"};
const invalid=[
  {...common,case_type:"elbow_fit_des",mesh_profile:null,bend_radius_d:.5},
  {...circular,dead_leg_spec:{...circular.dead_leg_spec,pressure_probe_fractions:[.5,.5]}},
  {...circular,dead_leg_spec:{...circular.dead_leg_spec,pressure_probe_fractions:[.98]}},
  {...circular,dead_leg_spec:{...circular.dead_leg_spec,pressure_probe_fractions:[0]}},
  {...circular,dead_leg_spec:{...circular.dead_leg_spec,pressure_probe_fractions:[NaN]}},
  {...circular,dead_leg_spec:{...circular.dead_leg_spec,branch_id_m:.4}},
  {...circular,dead_leg_spec:{...circular.dead_leg_spec,junction_edge:"chamfered"}},
  {...circular,dead_leg_spec:{...circular.dead_leg_spec,circular_cells_per_diameter:0}},
  {...circular,dead_leg_spec:{...circular.dead_leg_spec,operating_pressure_pa:0}},
  {...tw,thermowell_spec:{...tw.thermowell_spec,insertion_length_m:.4}},
  {...tw,thermowell_spec:{...tw.thermowell_spec,bore_id_m:.02}},
  {...tw,thermowell_spec:{...tw.thermowell_spec,solid_circumferential_sectors:9}},
  {...tw,thermowell_spec:{...tw.thermowell_spec,solid_axial_cells:1}},
];
for(const req of invalid)assert.ok(nativePreflight(req).issues.length,JSON.stringify(req));
assert.equal(nativePreflight({...common,mesh_profile:null,case_type:"stl_spool_des"}),null);
const dfg=readDfgInputs({...profiles.DFG2D.reference,duration_s:.03,sample_start_s:0});
const plan=dfgPlan(dfg),counts=dfgCellCounts(plan.nx,plan.ny,plan.dx,dfg.diameter),result=dfgSolve(dfg);
assert.equal(counts.active,result.values.fluid_cells);
assert.equal(counts.solid,result.mesh.active.filter(x=>!x).length);
console.log(JSON.stringify({nativeDecks:specs.length,invalidCases:invalid.length,dfgCells:counts}));
