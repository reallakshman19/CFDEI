import assert from "node:assert/strict";
import fs from "node:fs";
import {benchmarks,benchmarkInputs,referenceDifference,benchmarkComparisons} from "../src/engineering/benchmarks.ts";
import {nativeBenchmarks} from "../src/engineering/nativeBenchmarks.ts";
import {run} from "../src/engineering/runner.ts";
const frozen=JSON.parse(fs.readFileSync(new URL("../tests/ir-reference-fixtures.json",import.meta.url))).fixtures;
const records=[];
function check(id,fn){try{records.push({id,status:"PASS",actual:fn()});}catch(e){records.push({id,status:"FAIL",error:String(e)});}}
function near(actual,expected,tol=1e-6){assert.ok(typeof actual==="number"&&Math.abs(actual-expected)<=tol*Math.max(Math.abs(expected),1e-12),actual+" vs "+expected);}
check("C1-corpus-identity",()=>{
 const entries=frozen.filter(x=>x.method!=="SUPPORT");
 assert.equal(entries.length,26);assert.equal(benchmarks.length,114);assert.equal(new Set(benchmarks.map(b=>b.id)).size,114);for(const id of ["IR03-MECH-SIGNED","IR03-REC-ALIAS-UNRESOLVED","IR03-SBC-DRY-FIXED"]){const b=benchmarks.find(x=>x.id===id);assert.ok(b);const result=run(b.method,benchmarkInputs(b)).values;for(const [key,value] of Object.entries(b.expected)){if(typeof value==="number")assert.ok(Math.abs(result[key]-value)<=Math.max(1e-9,1e-6*Math.abs(value)));else assert.equal(result[key],value);}}
 for(const x of entries){const b=benchmarks.find(c=>c.id===x.id);assert.ok(b);assert.deepEqual(b.inputs,{...(x.method==="FIT"?{units:"SI"}:{}),...x.input});assert.deepEqual(b.expected,x.expected);}
 return {loadable:entries.length,diagnostic:frozen.find(x=>x.method==="SUPPORT").id};
});
for(const x of frozen.filter(x=>x.method!=="SUPPORT"))check("C2-"+x.id,()=>{
 const b=benchmarks.find(c=>c.id===x.id);const actual=run(b.method,benchmarkInputs(b)).values;
 for(const [k,v] of Object.entries(x.expected)){if(typeof v==="number")near(actual[k],v);else assert.equal(actual[k],v);}
 return {expected:x.expected,actual};
});
for(const b of benchmarks.filter(b=>b.id.startsWith("IR03-E2-")&&!b.id.startsWith("IR03-E2-REFINE-")))check("E2-"+b.id,()=>{
 const values=run(b.method,benchmarkInputs(b)).values,metrics=benchmarkComparisons(b,values);assert.ok(metrics.every(x=>x.verdict==="Pass"),JSON.stringify(metrics));return {method:b.method,metrics};
});
check("C3-DFG-prefill",()=>{
 const entries=benchmarks.filter(x=>x.method==="DFG2D"&&!x.id.startsWith("IR03-E1-"));assert.equal(entries.length,18);
 for(const re of [20,100])for(const n of [10,20,30])for(const u of [.04,.06,.08]){
  const e=entries.find(x=>x.id===`DFG-${re}-N${n}-U${u}`);assert.ok(e);assert.deepEqual(e.inputs,{reynolds:re,diameter_m:.1,density_kg_m3:1,kinematic_viscosity_m2_s:.001,cells_per_diameter:n,lattice_mean_velocity:u,trt_magic:3/16,duration_s:re===20?25:12,sample_start_s:re===20?20:8,sample_interval_s:re===20?.05:.01});
 }return {inputConfigurations:entries.length,executedInThisTest:0};
});
check("E2-refinement-catalogue",()=>{const b=benchmarks.filter(b=>b.id.startsWith("IR03-E2-REFINE-"));assert.equal(b.length,23);const coarse=b.find(x=>x.id==="IR03-E2-REFINE-FVM-N8-DT0.00002");const r=run(coarse.method,benchmarkInputs(coarse));assert.equal(benchmarkComparisons(coarse,r.values).find(x=>x.key==="mean_axial_velocity_m_s").verdict,"Outside tolerance");return {cases:b.length,coarseDiscrepancyPreserved:true};});
check("E1-matched-audit-catalogue",()=>{const a=benchmarks.filter(b=>b.id.startsWith("IR03-E1-"));assert.equal(a.length,18);for(const b of a){assert.equal(b.inputs.mass_audit,"storage_aware");assert.equal(b.expected.audit_reference_readiness,"READY_FOR_COMPARISON");assert.deepEqual(b.expected.audit_mean_abs_storage_corrected_residual,[0,.005]);}return {cases:a.length,evidence:"inputs only; not executed in catalogue test"};});
for(const id of ["FIP-QUARTER-WAVE","TW-UNIFORM-BEAM","FLOW-POISEUILLE","ACOUSTIC-RECTANGLE","BRANCH-STAR"])check("C4-"+id,()=>{
 const b=benchmarks.find(x=>x.id===id);const actual=run(b.method,benchmarkInputs(b)).values;
 for(const [k,v] of Object.entries(b.expected))near(actual[k],v,.02);
 return {expected:b.expected,actual};
});
check("C5-native-prefill",()=>{
 assert.equal(nativeBenchmarks.length,39);assert.equal(new Set(nativeBenchmarks.map(x=>x.id)).size,39);
 for(const x of nativeBenchmarks){assert.ok(x.duration>x.burn&&x.cutoff<x.fs/2&&x.pipeId>0&&x.density>0&&x.viscosity>0);}
 const sweep=nativeBenchmarks.filter(x=>x.group==="Configured circular sweep inputs");assert.equal(sweep.length,27);
 for(const x of sweep){assert.equal(x.kind,"deadleg_fip_les");assert.equal(x.geometry,"circular_saddle");near(x.duration,18*4*x.length/347.2);near(x.burn,6*4*x.length/347.2);assert.equal(x.probes,"0.15, 0.5, 0.85");}
 const tw=nativeBenchmarks.find(x=>x.id==="TW-fine");assert.equal(tw.sectors,24);assert.equal(tw.axial,16);
 return {archivedInputs:12,configuredSweepInputs:27,executedInThisTest:0};
});
check("G1-mutation-isolation",()=>{const b=benchmarks.find(x=>x.id==="FIP-QUARTER-WAVE");const v=benchmarkInputs(b);v.length_m=99;assert.equal(benchmarkInputs(b).length_m,1);return {catalogueLength:1};});
check("G2-comparison-semantics",()=>{assert.equal(referenceDifference(100,110),"10.000%");assert.equal(referenceDifference([3.22,3.24],3.23),"Within range");assert.equal(referenceDifference([3.22,3.24],3.25),"Outside range");assert.equal(referenceDifference(100,undefined),"—");assert.equal(referenceDifference(null,null),"Match");return {rangeAndMissingValues:"verified"};});
const out={total:records.length,passed:records.filter(x=>x.status==="PASS").length,failed:records.filter(x=>x.status==="FAIL").length,records};
console.log(JSON.stringify(out,null,2));if(out.failed)process.exitCode=1;
