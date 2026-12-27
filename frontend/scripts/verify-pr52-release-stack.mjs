// Verify the actual independently built stacked predecessors; this creates no
// worker hashes and cannot authorize a new or unexpected worker.
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {verifyWorkerManifest,anchorName} from './verify-worker-manifest.mjs';
const input=process.argv.slice(2);
assert.equal(input.length,4,'Usage: verify-pr52-release-stack <PR49 assets> <PR50 assets> <PR51 assets> <candidate assets>');
const entries=['worker-sha256-ir04-fix09.json','worker-sha256-pr50.json','worker-sha256-pr51.json','worker-sha256-baseline.json'];
const labels=['PR49','PR50','PR51','candidate'];
const reports=[];
for(let i=0;i<labels.length;i++){
 const r=await verifyWorkerManifest({distAssets:resolve(input[i]),entry:entries[i]});
 assert.equal(r.steps[0].manifest,anchorName);
 assert.equal(r.workers.length,21);
 reports.push({stage:labels[i],entry:entries[i],lineageSteps:r.steps,workers:r.workers,changed:r.baseline.changedWorkers??[]});
}
const byName=r=>Object.fromEntries(r.workers.map(w=>[w.name,w.actual]));
assert.deepEqual(byName(reports[2]),byName(reports[3]),'PR52 must not change inherited worker bytes');
assert.equal(reports[1].changed.length,4,'PR50 declared geometry-only lineage delta');
assert.equal(reports[2].changed.length,2,'PR51 declared direct authoring lineage delta');
assert.equal(reports[3].changed.length,0,'PR52 worker delta must be zero');
const entryBytes=await readFile(new URL('../tests/fixtures/authoring/worker-sha256-ir04-fix09.json',import.meta.url));
const sha=createHash('sha256').update(entryBytes).digest('hex');assert.equal(sha,'316770d98efd09fd93437a7b7fb43a818e6aeff6b8d0ecb7a72412d0cffecf48','Frozen IR04 FIX09 manifest bytes changed');
console.log(JSON.stringify({passed:true,stages:reports,priorIr04ManifestSha256:sha,exactInheritedWorkerParity:21,engineeringQualification:'Not inferred from manifest verification'},null,2));
