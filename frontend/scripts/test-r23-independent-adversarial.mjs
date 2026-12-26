import assert from 'node:assert/strict';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {solveExactPlanarTreeFiles} from '../src/engineering/diagnostics/sourcePlanarTreeBatch.ts';
const path=join(await mkdtemp(join(tmpdir(),'cfdei-r23-adversarial-')));
try{
 const env={...process.env,CFDEI_BROWSER_EVIDENCE:path,CFDEI_SOURCE_TIERS:'small',CFDEI_FULL_QUALIFICATION:'0'};
 delete env.CFDEI_BATCH_PARSER;
 const run=env=>spawnSync(process.execPath,['--experimental-strip-types','scripts/test-r23-actual-source-tree.mjs'],{env,encoding:'utf8',timeout:60000});
 const result=run(env);assert.equal(result.status,0,result.stderr);
 const review=JSON.parse(await readFile(join(path,'r23-actual-source/review-small.json'),'utf8'));
 const source=new File([await readFile('tests/fixtures/r23-source-linked/small-nonuniform.uxml')],'small.uxml');
 const solve=r=>solveExactPlanarTreeFiles(source,new File([JSON.stringify(r)],'review.json'),true);
 const nominal=await solve({...review,modeCount:0});assert.ok(Number.isFinite(nominal.staticCompliance)&&nominal.staticCompliance>0&&nominal.staticResidual<1e-8);
 for(const load of [1e160,1e300])await assert.rejects(solve({...review,modeCount:0,nodes:review.nodes.map(n=>({...n,loads:n.fixed.map(f=>f?0:load)}))}),/Non-finite/);
 for(const selector of ['typo','small,small','']){const r=run({...env,CFDEI_SOURCE_TIERS:selector});assert.notEqual(r.status,0);assert.match(r.stderr,/Invalid\/duplicate structural tier selector/)}
 const subset=run({...env,CFDEI_FULL_QUALIFICATION:'1'});assert.notEqual(subset.status,0);assert.match(subset.stderr,/requires every frozen source tier/);
 console.log(JSON.stringify({passed:7,checks:['Exact nominal source static result finite','Two finite extreme load cases refused prior to receipt','Three invalid tier selectors refused','Partial tier run refused in cumulative mode'],engineeringQualified:false}));
}finally{await rm(path,{recursive:true,force:true})}
