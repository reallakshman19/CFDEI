import assert from "node:assert/strict";
import {writeFileSync,mkdirSync} from "node:fs";
import {run} from "../src/engineering/runner.ts";
import {fipBenchmarkOptions,fipHeldSourceCases,fipBenchmark,fipNetworkValidation} from "../src/workspace/fipNetworkBenchmarks.ts";
import {prepareFip,makeFipReceipt,fipKey} from "../src/workspace/fipNetwork.ts";
import {blankQuickFip,createQuickFip} from "../src/workspace/fipQuickDraft.ts";
import {planFipSweep} from "../src/workspace/fipSweep.ts";
const out=process.env.CFDEI_CV04_EVIDENCE??"/tmp/cv04-numeric";mkdirSync(out,{recursive:true});
const review=d=>({...d,settings:{...d.settings,reviewed:true}});
const rows=[];
for(const option of fipBenchmarkOptions){
 const b=fipBenchmark(option.id,"TEST-"+option.id),d=review(b.draft);
 let receipt=null;
 if(b.incomplete)assert.throws(()=>prepareFip(d,b.method));
 else {const req=prepareFip(d,b.method);receipt=await makeFipReceipt(d,req,run(b.method,req.values))}
 const validation=fipNetworkValidation(d,b.method,receipt,receipt?"NUM-"+option.id:null);assert.equal(validation.engineering_qualified,false);writeFileSync(out+"/"+option.id+".json",JSON.stringify(validation,null,2));rows.push({id:option.id,status:validation.status,metrics:validation.comparisons.length,comparisons:validation.comparisons.map(c=>({quantity:c.quantity,status:c.status,actual:c.actual,expected:c.value,signedError:c.signedError}))});
 if(receipt){
 const layout={...d,graph:{...d.graph,nodes:d.graph.nodes.map(n=>({...n,position:{x:n.position.x+2,y:n.position.y+3}}))}};
 assert.equal(fipNetworkValidation(layout,b.method,receipt,"LAYOUT").status,validation.status);
 const changed={...d,settings:{...d.settings,basis:"altered source"}};
 assert.equal(fipNetworkValidation(changed,b.method,receipt,"CHANGED").status,"REFERENCE_INPUT_OR_METHOD_CHANGED");
 }
}
assert.equal(rows.filter(r=>r.status==="REFERENCE_MATCH").length,15);
assert.equal(rows.filter(r=>r.status==="SOURCE_DISCREPANCY").length,2);
assert.equal(rows.filter(r=>r.status==="SOURCE_INPUT_INCOMPLETE").length,2);
assert.equal(fipHeldSourceCases.length,7);
const base={...blankQuickFip(),method:"FIP",caseName:"Quick independent control",basis:"Independent analytical",phase:"gas",mainId:".154",branchId:".05",length:"1",mainLeft:"1",mainRight:"1",rho:"1.2",sound:"340",mouth:"open",end:"rigid",endCorrection:"0",modes:"3"};
for(const [mouth,end,length,expected] of [["open","rigid","1",85],["open","rigid","2",42.5],["open","open","1",170],["rigid","rigid","1",170]]){
 const q=createQuickFip({...base,mouth,end,length},"Q");assert.throws(()=>prepareFip(q.draft,q.method),/review/);const d=review(q.draft),r=prepareFip(d,q.method);assert.ok(Math.abs(run(q.method,r.values).values.mode_1_hz-expected)<1e-7);
}
const d=review(createQuickFip(base,"Q").draft),key=fipKey(d),s=planFipSweep(d,"FIP","length",".5,1,2"),sweep=s.candidates.map(c=>run("FIP",c.request.values).values.mode_1_hz);
for(let i=0;i<3;i++)assert.ok(Math.abs(sweep[i]-[170,85,42.5][i])<1e-7);assert.equal(fipKey(d),key);
for(const invalid of ["1,1","0,1","1,NaN","1","1,"])assert.throws(()=>planFipSweep(d,"FIP","length",invalid));
assert.throws(()=>planFipSweep(d,"FIP","velocity","1,2"));
const summary={reference_count:rows.length,held:fipHeldSourceCases,rows,sweep,engineeringQualified:false};writeFileSync(out+"/summary.json",JSON.stringify(summary,null,2));console.log(JSON.stringify({referenceCount:rows.length,matches:15,discrepancies:2,incomplete:2,held:7,sweep}));
