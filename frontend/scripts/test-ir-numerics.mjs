import fs from "node:fs";
import assert from "node:assert/strict";
import {run} from "../src/engineering/runner.ts";
import {supportSpan,fv} from "../src/engineering/fit.ts";
import {acousticModes} from "../src/engineering/acoustic.ts";
import {forcedAcoustic} from "../src/engineering/impedance.ts";
import {project,readProject,resultCsv,meshCsv,withDigest} from "../src/engineering/project.ts";
import {profiles} from "../src/engineering/profiles.ts";
const rows=[], benchmark=JSON.parse(fs.readFileSync(new URL("../tests/ir-reference-fixtures.json",import.meta.url))).fixtures;
const near=(a,b,tol=1e-7)=>assert.ok(typeof a==="number"&&Math.abs(a-b)<=tol*Math.max(Math.abs(b),1e-12),`${a} != ${b} (relative tol ${tol})`);
async function check(id,scope,fn) {const start=performance.now();try{rows.push({id,scope,status:"PASS",actual:await fn(),elapsed_ms:performance.now()-start});}catch(e){rows.push({id,scope,status:"FAIL",error:String(e),elapsed_ms:performance.now()-start});}}
const test=(m,v)=>run(m,{...profiles[m].reference,...v});
for(const c of benchmark)await check(c.id,"retained IR reference",()=>{
 if(c.method==="SUPPORT"){return c.expected.classificationChecks.map(x=>{const actual=supportSpan(c.input.diameterMm,x.spanM);assert.equal(actual,x.expectedStiffness.toLowerCase());return {span_m:x.spanM,actual,expected:x.expectedStiffness};});}
 const actual=run(c.method,c.input).values;
 for(const [k,b] of Object.entries(c.expected)){if(typeof b==="number")near(actual[k],b,1e-6);else assert.equal(actual[k],b);}
 return {expected:c.expected,actual};
});
await check("N1-C1","24 independently calculated source sweep",()=>{
 const out=[];for(const d of [60,120,219,219.1,273,762])for(const ratio of [10,25,40,80]){
  const expected=d<=219.1?Math.exp((12.22-0.00442*d+0.0000132*d*d)*Math.exp((-0.164+0.000284*d-0.000000462*d*d)*Math.log(ratio))):(49397+41.21*d)*Math.exp((.0815*Math.log(d)-1.3842)*Math.log(ratio));
  const actual=fv(d,ratio,"flexible");near(actual,expected,1e-12);out.push({d,ratio,actual,expected});
 }return out;
});
await check("N1-C2","advanced threshold",()=>{
 const out=[];for(const [lof,fn,eligible] of [[.95,2,false],[1,1,false],[1.05,2,true],[1.05,3,true],[1.05,4,false]]){
  const x=test("FIT",{velocity_m_s:Math.sqrt(lof*2621.0322382329437/1000),fn_hz:fn}).values;near(x.standard_lof,lof);assert.equal(x.advanced_lof!==null,eligible);out.push({lof,fn,actual:x});}
 return out;
});
await check("N1-C3","span and OD boundaries",()=>{
 const checks=[];for(const d of [168.3,323.9]){
  const limits=[-1.2346e-5*d*d+.020000*d+2.0563,-1.1886e-5*d*d+.025262*d+3.3601,-1.5968e-5*d*d+.033583*d+4.4290];
  for(let i=0;i<3;i++)for(const [offset,j] of [[-.001,i],[.001,i+1]]){const actual=supportSpan(d,limits[i]+offset);assert.equal(actual,["stiff","medium_stiff","medium","flexible"][j]);checks.push({d,limit:limits[i],offset,actual});}
 }assert.throws(()=>fv(250,25,"flexible"));assert.ok(fv(219.1,25,"medium")>0&&fv(273,25,"flexible")>0);return checks;
});
await check("N1-C4","actual SI/US reference and invalid dimensions",()=>{
 const b=benchmark.find(x=>x.id.includes("UNIT-INVARIANCE"));const r=run(b.method,b.input).values;
 near(r.rho_v2_pa,4800,1e-9);const rpm=test("FIT",{fn_hz:"",fn_rpm:120}).values;near(rpm.advanced_lof,.5672315785176236,1e-7);assert.throws(()=>test("FIT",{wall_m:1}));return r;
});
await check("N1-G1","no viscosity for liquid; optional provenance",()=>{const r=test("FIT",{source:"",viscosity_pa_s:"",velocity_m_s:0});assert.equal(r.values.standard_lof,0);assert.ok(r.warnings.some(w=>w.includes("provenance")));return r;});
await check("N1-G2","explicit conflict and stable export",async()=>{
 const a=test("FIT",{mass_flow_kg_s:1,flow_basis:"velocity"});near(a.values.velocity_m_s,profiles.FIT.reference.velocity_m_s);
 assert.throws(()=>test("FIT",{mass_flow_kg_s:1}));const p=await withDigest(project("FIT",profiles.FIT.reference,a,"Calculated"));
 assert.equal(p.input_sha256.length,64);assert.deepEqual(readProject(JSON.stringify(p)).inputs,profiles.FIT.reference);return p.input_sha256;
});
await check("N2-C1","three controlled EI FIP cases and branch perturbation",()=>{const a=benchmark.filter(x=>x.method==="FIP_EI").map(x=>run(x.method,x.input).values.lof);assert.deepEqual(a,[1,.29,1]);const b=test("FIP_EI",{diameter_m:.01}).values;assert.equal(b.lof,.2);return {a,b};});
await check("N2-C2","ideal acoustic modes and dimensional invariance",()=>{
 const a=test("FIP",{}).values,b=test("FIP",{left:"rigid",right:"rigid"}).values,c=test("FIP",{length_m:2}).values,d=test("FIP",{sound_m_s:680}).values;
 near(a.fundamental_hz,85);near(a.mode_2_hz,255);near(a.mode_3_hz,425);near(b.fundamental_hz,170);near(c.fundamental_hz,42.5);near(d.fundamental_hz,170);assert.throws(()=>test("FIP",{diameter_m:0}));return {a,b,c,d};
});
await check("N2-C3-local","forced nominal tone is not physical lock-in",()=>{
 const x=test("FIP",{forcing_hz:85,source_pressure_pa:2,attenuation_np_m:0,forced_termination:"rigid"});assert.equal(x.values.forced_pole,"true");assert.equal(x.values.forced_end_pressure_pa,null);assert.match(x.warnings.join(" "),/pole/);return x;
});
await check("N2-C4-local","serial network, identical segments equivalence; area validation",()=>{
 const one=[{length_m:1,area_m2:.01,density_kg_m3:1.2,sound_m_s:340}];const two=[{...one[0],length_m:.4},{...one[0],length_m:.6}];
 const modes=acousticModes(two,"open","rigid",3);near(modes[0],85);near(modes[1],255);assert.throws(()=>acousticModes([{...one[0],area_m2:0}],"open","rigid",2));return modes;
});
await check("N2-C5-local","finite damped impedance; reject active resistance and keep singular response null",()=>{
 const s=[{length_m:1,area_m2:.01,density_kg_m3:1.2,sound_m_s:340}];const x=forcedAcoustic(s,85,2,.05,"rigid");
 assert.equal(x.pole,false);assert.ok(x.end_pressure_pa>0&&x.input_impedance_real>=0);
 assert.throws(()=>forcedAcoustic(s,85,2,.05,"impedance",[-1,0]));return x;
});
await check("N2-9-sensitivity","three physical control lengths × three velocity inputs",()=>{
 const out=[];for(const L of [.5,1,2])for(const U of [10,20,40]){
  const r=test("FIP",{length_m:L,velocity_m_s:U,strouhal:.25,throat_m:.1}).values;
  near(r.fundamental_hz,340/(4*L));near(r.excitation_hz,.25*U/.1);out.push({L,U,r});
 }return out;
});
await check("N3-C1-local","historical EI source vs distinct FEM method",()=>{const a=test("TW_EI",{}).values;near(a.dry_structural_hz,497.9262841098971);near(a.mounted_frequency_hz,209.12903932615677);assert.equal(a.lof,.29);return a;});
await check("N3-C2","uniform beam independent dry/wet/static at 8/16/32 elements",()=>{
 const d=.02,b=.006,L=.2,E=2e11,rho=7800,A=Math.PI*(d*d-b*b)/4,I=Math.PI*(d**4-b**4)/64;
 const fn=1.875104068711961**2/(2*Math.PI*L*L)*Math.sqrt(E*I/(rho*A)),out=[];
 for(const elements of [8,16,32]){const a=test("TW",{elements}).values,wet=test("TW",{elements,added_mass_kg_m:.25*rho*A}).values;near(a.fundamental_hz,fn,.001);near(wet.fundamental_hz,fn/Math.sqrt(1.25),.001);near(a.tip_deflection_m,10*L**3/(3*E*I),1e-7);near(a.nominal_root_bending_pa,10*L*d/(2*I),1e-7);out.push({elements,a,wet});}return out;
});
await check("N3-C3-local","invalid hollow geometry and absent material",()=>{assert.throws(()=>test("TW",{bore_m:.021}));assert.throws(()=>test("TW",{young_pa:""}));return "invalid inputs rejected";});
await check("N3-step-and-mount","actual stepped, support springs and point mass perturbations",()=>{
 const a=test("TW",{}).values,stepped=test("TW",{geometry:"stepped",root_od_m:.026,tip_od_m:.016,reduced_length_m:.1}).values;
 const spring=test("TW",{mounting:"springs",root_translation_n_m:1e6,root_rotation_nm_rad:1e3}).values;
 const sensor=test("TW",{sensor_point_mass_kg:.1,sensor_point_location_m:.2}).values;
 assert.ok(stepped.fundamental_hz>0);assert.ok(spring.fundamental_hz<a.fundamental_hz&&spring.tip_deflection_m>a.tip_deflection_m);
 assert.ok(sensor.fundamental_hz<a.fundamental_hz);near(sensor.tip_deflection_m,a.tip_deflection_m);return {a,stepped,spring,sensor};
});
await check("N3-C4-local","static load sign, zero load, no cyclic stress fabricated",()=>{
 const a=test("TW",{tip_force_n:0}).values,b=test("TW",{tip_force_n:-10}).values;assert.equal(a.nominal_root_bending_pa,0);assert.ok(b.nominal_root_bending_pa<0);assert.ok(!("fatigue_clearance" in a));return {a,b};
});
await check("N3-C5-local","added mass lowers mode without changing static stiffness",()=>{
 const dry=test("TW",{}).values,wet=test("TW",{added_mass_kg_m:1}).values;assert.ok(wet.fundamental_hz<dry.fundamental_hz);near(wet.tip_deflection_m,dry.tip_deflection_m);return {dry,wet};
});
await check("N4-C1-local","generated mesh invalid cylinder and resolution",()=>{
 assert.throws(()=>test("FLOW2D",{geometry:"cylinder",radius_m:.1,center_x_m:.5,center_y_m:.05}));
 assert.throws(()=>test("FLOW2D",{geometry:"cylinder",radius_m:1e-5,center_x_m:.5,center_y_m:.05}));return "invalid mesh geometry rejected";
});
await check("N4-C2","Poiseuille 8/16/32 cross cells, reverse and zero",()=>{
 const expected=100*.1**2/(12*1),out=[];
 for(const ny of [8,16,32]){const dt=.002,steps=6000;const r=test("FLOW2D",{nx:8,ny,dt_s:dt,steps}).values;
  out.push({ny,expected,actual:r.mean_axial_velocity_m_s,relative_error:Math.abs(r.mean_axial_velocity_m_s-expected)/expected,div:r.max_divergence_s_inv});assert.ok(r.max_divergence_s_inv<1e-10);}
 near(out[2].actual,expected,.01);assert.ok(out[2].relative_error<out[0].relative_error);
 const r=test("FLOW2D",{pressure_gradient_pa_m:-100}).values,z=test("FLOW2D",{pressure_gradient_pa_m:0,steps:10}).values;
 assert.ok(r.mean_axial_velocity_m_s<0);assert.equal(z.mean_axial_velocity_m_s,0);return {out,reverse:r.mean_axial_velocity_m_s,zero:z.mean_axial_velocity_m_s};
});
await check("N4-C3-local","actual 2D periodic cylinder projection, not DFG",()=>{
 const r=test("FLOW2D",{nx:24,ny:24,lx_m:.24,ly_m:.24,geometry:"cylinder",radius_m:.04,center_x_m:.12,center_y_m:.12,dt_s:.001,steps:150,pressure_iterations:1000});
 assert.ok(r.values.solid_cells>0);assert.ok(r.values.max_divergence_s_inv<1e-5);assert.ok(r.values.max_pressure_relative_residual<=1e-7);return r.values;
});
await check("N4-C4","actual triangular acoustic FEM three-level refinement",()=>{
 const a=[4,8,16].map(nx=>({nx,...test("ACOUSTIC2D",{nx,ny:4}).values}));
 assert.ok(a[2].fundamental_hz-85<a[0].fundamental_hz-85);near(a[2].fundamental_hz,85,.002);return a;
});
await check("N4-C5-local","diffusion CFL rejection; no 3D force claim",()=>{assert.throws(()=>test("FLOW2D",{dt_s:100}));const r=test("FLOW2D",{steps:2});assert.match(r.warnings.join(" "),/no 3D/);return r.values;});
await check("N4-G2-local","three repeats at actual supported 2D sizes, not 50k DOF",()=>{
 const a=[];for(const [nx,ny] of [[8,12],[24,24],[48,48]])for(let j=0;j<3;j++){
  const t=performance.now(),r=test("FLOW2D",{nx,ny,steps:20,dt_s:.0005}).values;a.push({nx,ny,repeat:j+1,elapsed_ms:performance.now()-t,result:r});}return a;
});
await check("N5-C1-local","input digest changes on edited source and imported result cannot become solver output",async()=>{
 const a=await withDigest(project("FIT",profiles.FIT.reference,null,"edited"));
 const b=await withDigest(project("FIT",{...profiles.FIT.reference,source:"revised"},null,"edited"));
 assert.notEqual(a.input_sha256,b.input_sha256);const c=readProject(JSON.stringify({...a,result:{values:{standard_lof:0}}}));assert.equal(c.result,undefined);return [a.input_sha256,b.input_sha256];
});
await check("N5-C3-local","mesh CSV counts and coordinates; explicit input/output keys",()=>{
 const r=test("ACOUSTIC2D",{});const csv=meshCsv(r).trim().split("\n");assert.equal(csv.length,49);
 assert.equal(csv[0],"i,j,x_m,y_m,active,field");const p=project("ACOUSTIC2D",profiles.ACOUSTIC2D.reference,r,"Calculated");assert.match(resultCsv(p),/fundamental_hz/);return {rows:csv.length-1,first:csv[1],last:csv.at(-1)};
});
await check("N5-C4-local","malformed case and prototype keys rejected",()=>{
 assert.throws(()=>readProject('{"schema":"bad","method":"FIT","inputs":{}}'));
 assert.throws(()=>readProject('{"schema":"CFDEI-local-case/1","method":"FIT","inputs":{"__proto__":"bad"}}'));return "invalid inputs rejected";
});
await check("N5-C5-local","perturbed source physical dimension changes mode; no cached result",()=>{
 const a=test("FIP",{}).values,b=test("FIP",{length_m:1.1}).values;near(b.fundamental_hz,a.fundamental_hz/1.1);return {a:a.fundamental_hz,b:b.fundamental_hz};
});
const report={total:rows.length,passed:rows.filter(r=>r.status==="PASS").length,failed:rows.filter(r=>r.status==="FAIL").length,result:rows};
console.log(JSON.stringify(report,null,2));if(report.failed)process.exitCode=1;
