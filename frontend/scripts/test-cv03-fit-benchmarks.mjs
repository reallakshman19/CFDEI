import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {fitModalBenchmarks,fitModalBenchmark,fitModalValidation,fitEdgeScreeningDraft} from "../src/workspace/fitNetworkBenchmarks.ts";
import {makeFitNetworkReceipt,fitNetworkKey,adoptFitNetworkGraph} from "../src/workspace/fitNetworkCandidate.ts";
let records=[];
const sha=s=>createHash("sha256").update(s).digest("hex");
for(const b of fitModalBenchmarks){
 const fixture=fitModalBenchmark(b.id,"CV03-"+b.kind+"-"+b.fluidDensity),d={...fixture.draft,reviewed:true},r=await makeFitNetworkReceipt(d),v=fitModalValidation(d,r,"RUN-TEST");
 assert.equal(v.status,"REFERENCE_MATCH");assert.equal(v.comparison.expected,fixture.expectedHz);assert.equal(v.receipt.inputSha256,sha(r.canonicalInput));assert.equal(v.receipt.resultSha256,sha(JSON.stringify(r.result)));assert.equal(v.comparison.actual,r.result.solution.modeHz);assert.equal(v.receipt.result.engineeringLof,null);
 assert.ok(v.comparison.absoluteError<=v.comparison.absoluteTolerance);assert.equal(v.engineering_qualified,false);
 const layout={...d.graph,nodes:d.graph.nodes.map(n=>({...n,position:{x:n.position.x+40,y:n.position.y+20}}))},moved=adoptFitNetworkGraph(d,layout);assert.equal(fitNetworkKey(moved),fitNetworkKey(d));assert.equal(fitModalValidation(moved,r,"RUN-TEST").status,"REFERENCE_MATCH");
 const d2={...d,properties:{...d.properties,young:{...d.properties.young,value:"190000000000"}}};assert.equal(fitModalValidation(d2,r,null).status,"REFERENCE_INPUT_CHANGED");
 const preview=await fitEdgeScreeningDraft(d,"E1");assert.equal(preview.draft.inputs.span_m,4);assert.equal(preview.draft.inputs.od_m,.1);assert.equal(preview.draft.inputs.wall_m,.005);assert.equal(preview.draft.inputs.density_kg_m3,undefined);assert.equal(preview.draft.inputs.fn_hz,undefined);assert.match(preview.draft.inputOrigin,/SHA256 [a-f0-9]{64}/);
 await assert.rejects(fitEdgeScreeningDraft({...d,coords:d.coords.map(c=>c.id==="N1"?{...c,xyz:["3","0","0"]}:c)},"E1"),/contradicts/);
 records.push(v);
}
console.log(JSON.stringify({cases:records.map(r=>({id:r.benchmark_id,expectedHz:r.comparison.expected,actualHz:r.comparison.actual,signedErrorHz:r.comparison.signedError,relativeError:r.comparison.relativeError,status:r.status})),records},null,2))
