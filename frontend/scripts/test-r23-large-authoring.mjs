import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {runLargeAuthoring,decodeExactLargeBatchXml} from '../src/engineering/diagnostics/largeAuthoring.ts';
import {buildLargeAuthorDraft,LARGE_AUTHOR_TIERS} from '../src/engineering/uxml/largeAuthoringRecipe.ts';
import {assertAuthoringEnvelope,authorRawGraphLargeBatch,AUTHORING_LIMITS} from '../src/engineering/uxml/pipingAuthoring.ts';
import {importUxml,maxFileBytes} from '../src/engineering/uxml/parse.ts';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r23-large-authoring');await mkdir(out,{recursive:true});
const recipe=targetJoints=>({schema:'CFDEI-large-authoring-recipe/1',targetJoints,reviewed:true,basis:'Independent frozen synthetic authoring geometry'});
const sha=s=>createHash('sha256').update(s).digest('hex'),reports=[];
assert.deepEqual(AUTHORING_LIMITS,{joints:1000,components:1500});assert.equal(maxFileBytes,10*1024*1024);
await assert.rejects(()=>runLargeAuthoring({...recipe(1000),reviewed:false}));await assert.rejects(()=>runLargeAuthoring(recipe(9999)));assert.throws(()=>decodeExactLargeBatchXml('<!DOCTYPE UXML>'));
for(const n of LARGE_AUTHOR_TIERS){
 const result=await runLargeAuthoring(recipe(n)),r=result.receipt;
 assert.equal(r.authorJoints,n);assert.equal(r.workingNodes,n+r.supportRows);assert.equal(r.workingEdges,r.workingNodes-1);assert.equal(r.connectedGroups,1);assert.equal(r.freePhysicalEnds,r.teeComponents+2);assert.equal(r.sourceSha256,sha(result.xml));assert.equal(r.draftSha256,sha(result.draftJson));assert.equal(r.sourceBytes,Buffer.byteLength(result.xml));assert.equal(r.solverAdoption,'NOT_AUTHORIZED');assert.ok(r.roundTripExact&&!r.engineeringQualified);
 const save=async(ext,data)=>writeFile(join(out,'authored-'+n+ext),data);
 await save('.uxml',result.xml);await save('-draft.json',result.draftJson);await save('-recipe.json',JSON.stringify(recipe(n),null,2));await save('-receipt.json',JSON.stringify(r,null,2));reports.push(r);
 if(n>1000){assert.throws(()=>assertAuthoringEnvelope(JSON.parse(result.draftJson)),/1,000 exact joints/);assert.ok(r.sourceBytes>maxFileBytes);await assert.rejects(()=>importUxml(new File([result.xml],'ordinary.uxml')),/10 MiB/);}
 if(n===1000){let changed=buildLargeAuthorDraft(recipe(n));changed.nodes[0].x=1;assert.throws(()=>authorRawGraphLargeBatch(changed,recipe(n)),/differs from exact/);await assert.rejects(()=>runLargeAuthoring(recipe(n),result.xml.replace('MAIN1','wrong')),/differs|invalid/i).catch(e=>{throw e});}
 console.log(JSON.stringify({tier:n,sourceBytes:r.sourceBytes,authorJoints:r.authorJoints,components:r.pipeComponents+r.teeComponents,supports:r.supportRows,workingNodes:r.workingNodes,totalMassKg:r.nominalDryPipePlusDeclaredTeeMassKg,sourceSha256:r.sourceSha256,elapsedMs:r.elapsedMs}));
}
const report={passed:3,scope:'Exact synthetic authored geometry and restricted byte roundtrip; no full analysis',receipts:reports,engineeringQualified:false};
await writeFile(join(out,'numerics.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({passed:3,scope:report.scope}));
