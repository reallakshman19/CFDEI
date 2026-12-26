import assert from 'node:assert/strict';
import {readdir,readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';

export const anchorName='worker-sha256-g0.json';
const anchorSha256='14f2556c95f5edecaddbd6df292bbd9a94d5f99773d6cb5f7b86c2710b650c0c';
const defaultManifestDir=fileURLToPath(new URL('../tests/fixtures/authoring/',import.meta.url));
const defaultDistAssets=fileURLToPath(new URL('../dist/assets/',import.meta.url));
const digest=data=>createHash('sha256').update(data).digest('hex');
const manifestName=/^worker-sha256-[a-z0-9-]{1,40}\.json$/;
const workerName=/^[A-Za-z0-9_.]*[Ww]orker-[A-Za-z0-9_-]+\.js$/;
const nonblank=s=>typeof s==='string'&&s.trim().length>0;
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const sortedKeys=x=>Object.keys(x).sort();

// Replay every explicit addition/replacement from the frozen G0 baseline.
// Unknown/removal/relabelled workers, cycles and undeclared altered hashes fail.
export async function validateWorkerLineage(readManifest,entry='worker-sha256-baseline.json'){
 const seen=new Set(),steps=[];
 async function replay(name){
  assert.match(name,manifestName,'Unsafe or unknown worker lineage manifest name');
  assert.ok(!seen.has(name)&&seen.size<40,'Cyclic/excessive worker lineage');seen.add(name);
  const raw=await readManifest(name),m=JSON.parse(raw);
  assert.ok(record(m)&&record(m.workers)&&nonblank(m.sourceBase),'Invalid worker manifest '+name);
  const names=sortedKeys(m.workers);assert.ok(names.length>0);
  for(const n of names){assert.match(n,workerName,'Invalid worker filename');assert.match(m.workers[n],/^[a-f0-9]{64}$/,'Invalid worker hash');}
  if(name===anchorName){
   assert.equal(digest(raw),anchorSha256,'Frozen G0 worker manifest changed');
   assert.ok(!m.previousManifest&&!m.changedWorkers,'Unexpected mutation in frozen worker anchor');
   steps.push({manifest:name,manifestSha256:digest(raw),workers:names.length,changedWorkers:[]});
   return m;
  }
  assert.ok(nonblank(m.previousManifest)&&m.previousManifest!==entry,'Worker lineage must reach frozen G0');
  const previous=await replay(m.previousManifest);
  assert.ok(Array.isArray(m.changedWorkers),'Worker additions/replacements must be explicitly declared');
  const expected={...previous.workers},oldNames=new Set(),newNames=new Set();
  for(const c of m.changedWorkers){
   assert.ok(record(c)&&nonblank(c.reason),'Each worker change requires an explicit reason');
   assert.match(c.new,workerName,'Explicit new worker filename required');
   assert.ok(!newNames.has(c.new)&&!Object.hasOwn(previous.workers,c.new)&&Object.hasOwn(m.workers,c.new),'Worker addition/replacement must introduce one new name');
   newNames.add(c.new);
   if(c.old!==null){
    assert.match(c.old,workerName,'Use null old name only for an explicit addition');
    assert.ok(!oldNames.has(c.old)&&Object.hasOwn(previous.workers,c.old)&&!Object.hasOwn(m.workers,c.old),'Worker replacement must remove exactly one previous worker');
    oldNames.add(c.old);delete expected[c.old];
   }
   expected[c.new]=m.workers[c.new];
  }
  assert.deepEqual(sortedKeys(m.workers),sortedKeys(expected),'Undeclared worker addition/removal');
  for(const n of sortedKeys(expected))assert.equal(m.workers[n],expected[n],'Unrelated worker changed '+n);
  steps.push({manifest:name,manifestSha256:digest(raw),workers:names.length,changedWorkers:m.changedWorkers});
  return m;
 }
 const baseline=await replay(entry);
 return {baseline,steps};
}

export async function verifyWorkerManifest({manifestDir=defaultManifestDir,distAssets=defaultDistAssets,entry='worker-sha256-baseline.json'}={}){
 const {baseline,steps}=await validateWorkerLineage(n=>readFile(join(manifestDir,n)),entry);
 // Inspect all JS workers, not merely the expected list: no unmanifested worker
 // may be silently packed into the release artifact.
 const listing=(await readdir(distAssets,{withFileTypes:true})).filter(d=>/[Ww]orker[^/]*\.js$/.test(d.name));
 assert.ok(listing.every(d=>d.isFile()),'Worker asset must be a regular file');
 const names=listing.map(d=>d.name).sort(),expected=sortedKeys(baseline.workers);
 assert.deepEqual(names,expected,'Exact built worker inventory differs from manifest');
 const workers=[];for(const name of expected){const actual=digest(await readFile(join(distAssets,name)));assert.equal(actual,baseline.workers[name],name);workers.push({name,expected:baseline.workers[name],actual,status:'PASS'});}
 return {baseline,steps,workers,matched:workers.map(w=>w.name),unchanged:workers.filter(w=>!baseline.changedWorkers?.some(c=>c.new===w.name)).map(w=>w.name)};
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const result=await verifyWorkerManifest();
 console.log(JSON.stringify({passed:result.workers.length,steps:result.steps,workers:result.workers},null,2));
}
