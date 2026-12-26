import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {canonicalBinding} from '../../src/workspace/sourceBindingDigest.ts';
const digest=x=>createHash('sha256').update(canonicalBinding(x)).digest('hex');
import {runSourceLinkedAcoustic} from '../../src/engineering/diagnostics/sourceLinkedAcoustic.ts';
import {reviewedAcousticTree} from '../../src/engineering/r23AcousticTree.ts';
const sourceDir=resolve(process.argv[2]),out=resolve(process.argv[3]);await mkdir(out,{recursive:true});
const freeze=JSON.parse(await readFile(new URL('./FROZEN.json',import.meta.url),'utf8')),rows=[];
for(const [tier,scope] of [[1000,'FIRST_TEE_CONTROL'],[1000,'FULL_EXACT_BATCH'],[5000,'FULL_EXACT_BATCH'],[10000,'FULL_EXACT_BATCH']]){
 const source=await readFile(join(sourceDir,'authored-'+tier+'.uxml'),'utf8'),recipe=JSON.parse(await readFile(join(sourceDir,'authored-'+tier+'-recipe.json'),'utf8')),expectedSourceSha256=freeze.sources.find(x=>x.nodes===tier).sha256,review=freeze.review,request={recipe,expectedSourceSha256,scope,review};
 const r=await runSourceLinkedAcoustic(request,source);assert.equal(r.result.status,'COMPUTED',r.result.reason);assert.equal(r.sourceSha256,expectedSourceSha256);assert.equal(createHash("sha256").update(source).digest("hex"),expectedSourceSha256);assert.equal(r.requestSha256,digest(request));assert.equal(r.treeInputSha256,digest(r.treeInput));assert.equal(r.resultSha256,digest(r.result));assert.equal(r.sourceMappingSha256,digest({sourceNodeMapping:r.sourceNodeMapping,sourceSupportCondensations:r.sourceSupportCondensations,explicitPassiveLeafIds:r.explicitPassiveLeafIds,rootId:r.rootId}));assert.ok(!r.engineeringQualified);assert.equal(r.sourceWorkingSupportStationsCondensed,r.sourceSupportRows);assert.equal(r.authorWorkingNodes-r.sourceWorkingSupportStationsCondensed,r.authorJoints);
 assert.equal(r.result.engineering_result.node_count,scope==='FIRST_TEE_CONTROL'?7:tier);assert.equal(r.treeInput.nodes.length,r.result.engineering_result.node_count);assert.equal(r.explicitPassiveLeafIds.length,r.treeInput.nodes.filter(x=>x.kind==='impedance').length);assert.equal(r.selectedSupportStationsCondensed,scope==='FIRST_TEE_CONTROL'?2:r.sourceSupportRows);
 await writeFile(join(out,tier+'-'+scope+'.json'),JSON.stringify(r));
 rows.push({tier,scope,sourceSha256:r.sourceSha256,authorNodes:r.authorJoints,workingNodes:r.authorWorkingNodes,condensed:r.sourceWorkingSupportStationsCondensed,acousticNodes:r.treeInput.nodes.length,acousticEdges:r.treeInput.edges.length,passiveLeaves:r.explicitPassiveLeafIds.length,branchCount:r.result.engineering_result.branch_count,elapsedMs:r.elapsedMs});console.log(JSON.stringify(rows.at(-1)));
 if(scope==='FIRST_TEE_CONTROL'){
  await assert.rejects(()=>runSourceLinkedAcoustic({...request,review:{...review,geometryReviewed:false}},source),/review/);
  await assert.rejects(()=>runSourceLinkedAcoustic({...request,review:{...review,teeModel:'unverified'}},source),/explicit|Explicit/);
  await assert.rejects(()=>runSourceLinkedAcoustic({...request,review:{...review,phase:'liquid'}},source),/gas/);
  await assert.rejects(()=>runSourceLinkedAcoustic({...request,expectedSourceSha256:'0'.repeat(64)},source),/hash/);
  await assert.rejects(()=>runSourceLinkedAcoustic(request,source.replace('MAIN1','wrong')),/differs/);
 }
 if(tier===10000){const i=structuredClone(r.treeInput);i.nodes.push({id:'over',kind:'rigid'});const rejected=reviewedAcousticTree(i);assert.equal(rejected.status,'DOMAIN_INVALID');assert.equal(rejected.engineering_result,null);}
}
await writeFile(join(out,'direct-summary.json'),JSON.stringify({passed:rows.length,adverse:6,rows,engineeringQualified:false},null,2));
