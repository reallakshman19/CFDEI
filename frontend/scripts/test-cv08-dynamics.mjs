import assert from "node:assert/strict";import {benchmarks,benchmarkInputs,comparison} from "../src/engineering/benchmarks.ts";import {run} from "../src/engineering/runner.ts";import {profiles} from "../src/engineering/profiles.ts";import {project,withDigest} from "../src/engineering/project.ts";
const cases=benchmarks.filter(b=>["MECH","REC","RS"].includes(b.method)),results=[];
assert.equal(cases.length,13);
for(const b of cases){const a=run(b.method,benchmarkInputs(b)),r=await withDigest({...project(b.method,b.inputs,a,"Calculated",undefined,undefined,b),run_id:"NUM-"+b.id,run_state:"CURRENT",case_context:{id:"CASE-TEST0000",name:b.id,reference:{kind:"benchmark",id:b.id}}});const metrics=Object.entries(b.expected).map(([k,v])=>({k,expected:v,actual:a.values[k],...comparison(v,a.values[k],b.defaultTolerance)}));assert.ok(metrics.every(x=>x.verdict==="Pass"),JSON.stringify({id:b.id,metrics}));assert.equal(r.validation_record.status,"REFERENCE_REPRODUCED_WITHIN_DECLARED_SCOPE");assert.equal(r.revision,b.method==="RS"?"CV08-diagnostic-r1":"IR03-B-mechanics-r1");assert.equal(a.values.lof,null);results.push({id:b.id,metrics});}
const m=profiles.MECH.reference;
for(const v of [{mass_kg:0},{stiffness_n_m:0},{damping_ratio:-.1},{force_n:undefined},{base_displacement_m:.1}])assert.throws(()=>run("MECH",{...m,...v}));
const rec=profiles.REC.reference;
for(const v of [{pressure_samples_pa:"1,2,3"},{pressure_samples_pa:"0,1,0,NaN,0,1,0,-1"},{period_s:0},{shaft_rpm:0},{waveform_basis:"absolute"},{acoustic_boundary:"not_assessed"}])assert.throws(()=>run("REC",{...rec,...v}));
const rs=profiles.RS.reference;
for(const v of [{shaft_rpm:undefined},{measured_order:undefined},{measured_hz:20},{modal_hz_csv:"20,20"},{user_band_percent:-1}])assert.throws(()=>run("RS",{...rs,...v}));
const q=run("RS",{measurement_basis:"measured_frequency",measured_hz:10,modal_hz_csv:"10,20"});assert.equal(q.values.coincidence_status,"UNASSESSED");console.log(JSON.stringify({results,falsifiers:16,engineeringQualified:false}));
