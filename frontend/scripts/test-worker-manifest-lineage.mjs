import assert from 'node:assert/strict';
import {readFile,writeFile,copyFile,mkdtemp,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {verifyWorkerManifest,validateWorkerLineage,anchorName} from './verify-worker-manifest.mjs';
const dir=fileURLToPath(new URL('../tests/fixtures/authoring/',import.meta.url)),dist=fileURLToPath(new URL('../dist/assets/',import.meta.url)),entry='worker-sha256-baseline.json';
const read=n=>readFile(join(dir,n)),original=JSON.parse(await read(entry)),checks=[];
const verify=await verifyWorkerManifest({manifestDir:dir,distAssets:dist});assert.ok(verify.workers.length>=8);assert.equal(verify.steps[0].manifest,anchorName);checks.push('Exact current built asset list, SHA256 and recursive G0 ancestry');
const reject=async(fn,rx)=>{const m=structuredClone(original);fn(m);await assert.rejects(()=>validateWorkerLineage(n=>n===entry?Buffer.from(JSON.stringify(m)):read(n)),rx);};
// A campaign can intentionally replace every compiled Worker. Still challenge
// the frozen unrelated-inventory invariant on the first lineage stage with
// an unchanged worker, never weaken or skip that adverse check.
let unrelatedName=entry,unrelated=original;
while(!Object.keys(unrelated.workers).some(n=>!unrelated.changedWorkers?.some(c=>c.new===n))){
 unrelatedName=unrelated.previousManifest;assert.ok(unrelatedName);unrelated=JSON.parse(await read(unrelatedName));
}
const unrelatedWorker=Object.keys(unrelated.workers).find(n=>!unrelated.changedWorkers?.some(c=>c.new===n));assert.ok(unrelatedWorker);
const unrelatedReject=async(fn,rx)=>{const m=structuredClone(unrelated);fn(m);await assert.rejects(()=>validateWorkerLineage(n=>n===unrelatedName?Buffer.from(JSON.stringify(m)):read(n)),rx)};
await unrelatedReject(m=>{m.workers[unrelatedWorker]='0'.repeat(64)},/Unrelated worker changed/);
await reject(m=>{m.workers['unmanifestedWorker-TEST.js']='1'.repeat(64)},/Undeclared worker/);
await unrelatedReject(m=>{delete m.workers[unrelatedWorker]},/Undeclared worker/);
await reject(m=>{m.previousManifest=entry},/must reach frozen/);
await reject(m=>{m.previousManifest='../worker-sha256-g0.json'},/Unsafe/);
await reject(m=>{m.changedWorkers=[...(m.changedWorkers??[]),{old:null,new:Object.keys(m.workers)[0],reason:'duplicate existing worker'}]},/must introduce one new name/);
await assert.rejects(()=>validateWorkerLineage(async n=>n===anchorName?Buffer.concat([await read(n),Buffer.from(' ')]):read(n)),/Frozen G0 worker manifest changed/);
checks.push('Adverse undeclared mutation/add/remove, duplicate, cyclic/path traversal and changed anchor fail closed');
const temp=await mkdtemp(join(tmpdir(),'cfdei-worker-verify-'));try{
 for(const w of verify.workers)await copyFile(join(dist,w.name),join(temp,w.name));
 await writeFile(join(temp,'unmanifestedWorker-TEST.js'),'bad');await assert.rejects(()=>verifyWorkerManifest({manifestDir:dir,distAssets:temp}),/Exact built worker inventory/);
 await rm(join(temp,'unmanifestedWorker-TEST.js'));const known=verify.workers[0].name;await writeFile(join(temp,known),'altered');await assert.rejects(()=>verifyWorkerManifest({manifestDir:dir,distAssets:temp}),new RegExp(known.split('.')[0]));
 await rm(join(temp,known));await assert.rejects(()=>verifyWorkerManifest({manifestDir:dir,distAssets:temp}),/Exact built worker inventory/);
}finally{await rm(temp,{recursive:true,force:true})}
checks.push('Extra, missing and tampered compiled worker asset refused');
console.log(JSON.stringify({passed:checks.length,checks,workers:verify.workers.length,lineageSteps:verify.steps.length}));
