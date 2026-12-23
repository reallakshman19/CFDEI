import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {run,methods} from "../src/engineering/runner.ts";
import {benchmarks,supportBenchmarks,additionalEiBenchmarks} from "../src/engineering/benchmarks.ts";
import {evidenceCategory} from "../src/engineering/guidedCase.ts";
import {project,withDigest,resultCsv,readProject} from "../src/engineering/project.ts";
import {localProjectRows,reconcile,compareRows,makeReport} from "../src/workspace/resultInventory.ts";
const all=[...benchmarks,...supportBenchmarks,...additionalEiBenchmarks],checks=[];
const sha=s=>createHash("sha256").update(s).digest("hex");
for(const m of methods){assert.ok(evidenceCategory[m]);assert.ok(all.some(b=>b.method===m),"missing loadable reference: "+m)}
const ids=["EI-D2-FIT-RECYCLE-SUCTION-6IN","FIP-record-4","TW-TT-001","EI08-AIV-D2-RELIEF","EI08-TRANS-D4","EI08-CAV-FLASH-1","EI08-SBC-D5"];
for(const id of ids){
 const b=all.find(x=>x.id===id);assert.ok(b);const r=run(b.method,b.inputs);
 const p={...project(b.method,b.inputs,r,"Calculated",undefined,undefined,b),case_context:{id:"CASE-12345678",name:"Control"},run_id:"RUN-CONTROL1",run_state:"CURRENT"};
 const j=await withDigest(p),csv=resultCsv(j),v=j.validation_record;
 assert.equal(j.input_sha256,sha(j.canonical_input));assert.equal(v.input_sha256,j.input_sha256);
 assert.equal(v.method_class,evidenceCategory[b.method]);assert.deepEqual(v.actual,r.values);assert.equal(v.reference.id,id);assert.equal(v.engineering_qualified,false);
 assert.match(csv,/"case","run_id","RUN-CONTROL1"/);assert.match(csv,new RegExp(j.input_sha256));
 assert.deepEqual(readProject(JSON.stringify(j)).inputs,b.inputs);assert.equal(readProject(JSON.stringify(j)).method,b.method);
 checks.push({id,method:b.method,methodClass:v.method_class,validationStatus:v.status,referenceMetrics:v.reference.comparisons.length});
}
const b=all.find(x=>x.id===ids[0]);
const a={...project("FIT",b.inputs,run("FIT",b.inputs),"Calculated",undefined,undefined,b),case_context:{id:"CASE-11111111",name:"A"},run_id:"RUN-1111",run_state:"CURRENT"};
const z={...a,case_context:{id:"CASE-22222222",name:"B"},run_id:"RUN-2222"};
const [ja,jz]=await Promise.all([withDigest(a),withDigest(z)]);assert.equal(ja.input_sha256,jz.input_sha256);assert.notEqual(resultCsv(ja),resultCsv(jz));
const old=(await localProjectRows(a,true))[0],newP={...a,result:null,run_id:undefined,run_state:"NOT_RUN",inputs:{...a.inputs,velocity_m_s:35,source:"Edited uncalculated source B"},status:"Inputs edited"};
const draft=(await localProjectRows(newP,true))[0],bundle={owner:"TEST",documentId:old.documentId,graph:null,rows:[old]},next=reconcile(bundle,{...bundle,rows:[draft]}),stale=next.rows[0];
assert.equal(stale.status,"STALE");assert.deepEqual(stale.inputs,old.inputs);assert.deepEqual(stale.draftInputs,draft.inputs);assert.equal(stale.inputSha256,old.inputSha256);assert.equal(stale.draftInputSha256,draft.inputSha256);
assert.deepEqual(stale.sourceHashes,old.sourceHashes);assert.deepEqual(stale.draftSourceHashes,draft.sourceHashes);assert.ok(compareRows(stale,old).changes.every(v=>v.delta===null));
const report=await makeReport([next],[stale],"SELECTED",[]);assert.equal(report.payload.rows[0].raw.run_id,a.run_id);
assert.equal(report.payload.rows[0].raw.input_sha256,old.inputSha256);
checks.push({id:"CV01-SAME-INPUT-DIFFERENT-IDENTITIES",pass:true},{id:"CV01-STALE-RECEIPT-SEPARATE",pass:true});
console.log(JSON.stringify({verifiedMethods:methods.length,checks,engineeringQualified:false},null,2));
