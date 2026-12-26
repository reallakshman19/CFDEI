import assert from "node:assert/strict";
import {readFileSync,mkdirSync,writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {join,resolve} from "node:path";
import {fixtureGraph,qualifyRoutes,runAivScale,traceRoute} from "../src/engineering/diagnostics/aivRouteScale.ts";
const bytes=readFileSync(new URL("../tests/fixtures/r23-aiv/independent-route-reference.json",import.meta.url)),f=JSON.parse(bytes);
assert.equal(createHash("sha256").update(bytes).digest("hex"),"51533c5fc225c1b83d698601f201bd75776e83b264d8b8fa49cd3e32a68447f5");
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","r23-aiv-route-scale");mkdirSync(out,{recursive:true});const checks=[],tiers=[];
for(const t of f.tiers){
 const r=await runAivScale({fixture:"R23-synthetic-branched-AIV-route",nodes:t.nodes,reviewed:true});
 assert.deepEqual(r.counts,{nodes:t.nodes,edges:t.edges,sources:t.sources,points:2});assert.equal(r.graph.sources.filter(s=>s.state==="active").length,t.active);assert.equal(r.graph.sources.filter(s=>s.state==="inactive").length,t.inactive);
 assert.equal(r.graphSha256,createHash("sha256").update(JSON.stringify(r.graph)).digest("hex"));assert.ok(r.points.every(p=>p.state===t.expectedRouteState&&p.activeUniqueRoutes===t.active&&p.blocked===0&&p.pointPwlDb===null&&p.lof===null));
 for(const c of t.controls){const q=r.points.find(p=>p.pointId===c.pointId).routes.find(x=>x.sourceId===c.sourceId);assert.equal(q.distanceM,c.routeLengthM);assert.deepEqual(q.signedDeltaM,c.signedDeltaM);if(c.active){const path=traceRoute(r,c.sourceId,c.pointId);assert.equal(path.distanceM,c.routeLengthM);assert.deepEqual(path.signedDeltaM,c.signedDeltaM);assert.ok(path.edgeIds.length>0);}}
 assert.ok(r.edgeVisits<=t.edges*3);assert.ok(r.typedBytes<f.gates.maxTypedArrayBytes);assert.ok(r.elapsedMs<f.gates.maxTierWallTimeMs);
 writeFileSync(join(out,"route-"+t.nodes+".json"),JSON.stringify(r));tiers.push({counts:r.counts,active:t.active,inactive:t.inactive,typedBytes:r.typedBytes,edgeVisits:r.edgeVisits,elapsedMs:r.elapsedMs,pointBounds:r.points.map(p=>({pointId:p.pointId,distanceBoundsM:p.distanceBoundsM})),graphSha256:r.graphSha256});
}
checks.push("Frozen 1k/5k/10k branched explicit geometry, full source inventory and exact independent signed route lengths/trace");
checks.push("Bounded sparse traversal edge visits, explicit typed-array allocations and elapsed time; no point PWL/LOF");
async function adverse(mod,reason){const g=fixtureGraph(1000);mod(g);const r=await qualifyRoutes(g);assert.ok(r.points.every(p=>p.state==="UNASSESSED"&&p.distanceBoundsM===null&&p.routes.some(x=>x.reason.includes(reason))));assert.ok(r.points.every(p=>p.pointPwlDb===null&&p.lof===null));}
await adverse(g=>{g.sources[1].reviewed=false},"unreviewed");await adverse(g=>{g.sources[1].state="unknown"},"Unknown");await adverse(g=>{g.sources[1].caseId="OTHER"},"case/group");await adverse(g=>{g.sources[1].pwlDb=null},"PWL");await adverse(g=>{g.edges=g.edges.filter(e=>e.id!=="B1")},"No directed");await adverse(g=>{g.edges.push({id:"BYP",from:"L1",to:"T2",lengthM:Math.sqrt(13),directionReviewed:true,basis:"adverse"})},"Multiple directed");
checks.push("Unknown/unreviewed source/case/PWL and disconnected/ambiguous alternative refuse complete point distance bounds");
for(const mod of [g=>{g.edges[0].directionReviewed=false},g=>{g.edges[0].directionReviewed="false"},g=>{g.edges[0].lengthM=4},g=>{g.edges.push({id:"CYCLE",from:"T499",to:"T0",lengthM:998,directionReviewed:true,basis:"adverse"})},g=>{g.sources.pop()}]){const g=fixtureGraph(1000);mod(g);await assert.rejects(()=>qualifyRoutes(g));}
await assert.rejects(()=>runAivScale({fixture:"R23-synthetic-branched-AIV-route",nodes:5000,reviewed:false}));assert.throws(()=>fixtureGraph(10001));
checks.push("Unreviewed direction, inconsistent length, cycle, inventory omission, unreviewed fixture and oversize tier refused");
const report={checks,passed:checks.length,tiers,processPeakRssBytes:process.resourceUsage().maxRSS*1024,engineeringQualified:false};writeFileSync(join(out,"numerics.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
