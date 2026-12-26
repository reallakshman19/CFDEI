import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const sha=b=>createHash('sha256').update(b).digest('hex');
// The audited R07–R23 inventory is immutable in this corrective campaign.
// New IR04 controls supplement, never substitute or reduce that inventory.
export const R23_MANIFEST_SHA='963eb863cd6508d3eb16e495ff0aaaae19fb540a98aafa776eb873c7209b5a34';
export async function stageContract(){
 const raw=await readFile(new URL('../qualification/engineering/cumulative-stages.json',import.meta.url));
 assert.equal(sha(raw),R23_MANIFEST_SHA,'Audited R07–R23 suite manifest changed');
 const m=JSON.parse(raw),extraBytes=await readFile(new URL('../qualification/ir04-fix/corrective-tests.json',import.meta.url)),extra=JSON.parse(extraBytes);
 assert.equal(m.schema,'CFDEI-cumulative-engineering-stage-qualification/1');assert.equal(m.through,23);
 assert.deepEqual(m.stages.flatMap(s=>s.phaseIds),Array.from({length:17},(_,i)=>'R'+String(i+7).padStart(2,'0')));
 const original=m.stages.flatMap(s=>s.tests.map(t=>({...t,phases:s.phaseIds})));assert.equal(original.length,53);
 assert.equal(extra.schema,'CFDEI-IR04-corrective-tests/1');assert.deepEqual(extra.tests.map(x=>x.id),['ir04-fix-numerics','ir04-fix-browser','ir04-mode-shapes-browser','ir04-mode-shapes-independent']);
 const tests=[...original,...extra.tests.map(t=>({...t,phases:['IR04-FIX']}))];assert.equal(new Set(tests.map(t=>t.id)).size,tests.length);
 for(const t of tests){assert.match(t.id,/^[a-zA-Z0-9_-]+$/);assert.ok(['node','python'].includes(t.runner)&&Array.isArray(t.args)&&t.args.length&&t.args.every(x=>typeof x==='string'));}
 return {through:23,originalCount:original.length,tests,manifestSha256:sha(raw),correctiveManifestSha256:sha(extraBytes),scope:[...m.stages.map(s=>({phaseIds:s.phaseIds,scope:s.scope})),{phaseIds:['IR04-FIX'],scope:'Independent IR04 corrective numerical and actual desktop controls'}]};
}
export function stageSummary(r,receiptSha256){
 return {schema:'CFDEI-engineering-stage-summary/2',candidate:r.candidate,tree:r.tree,hostedRunId:r.hostedRunId,through:r.through,tests:r.results.length,originalTests:r.originalCount,status:r.status,engineeringRelease:r.engineeringRelease,receiptSha256};
}
export async function verifyStageLedger({candidate,tree,root,hostedRunId,expectedReceiptSha256}){
 const c=await stageContract(),out=join(root,'engineering-stage'),raw=await readFile(join(out,'qualification.json')),r=JSON.parse(raw);
 assert.equal(sha(raw),expectedReceiptSha256,'Nested stage ledger SHA mismatch');
 assert.equal(r.schema,'CFDEI-engineering-stage-receipt/2');assert.equal(r.candidate,candidate);assert.equal(r.tree,tree);assert.equal(r.hostedRunId,hostedRunId);
 assert.equal(r.through,c.through);assert.equal(r.originalCount,c.originalCount);assert.equal(r.manifestSha256,c.manifestSha256);assert.equal(r.correctiveManifestSha256,c.correctiveManifestSha256);assert.deepEqual(r.scope,c.scope);
 assert.equal(r.status,'PASS');assert.equal(r.engineeringRelease,'WITHHELD');assert.equal(r.evidenceAuthority,'SELF_ATTESTED_DEVELOPMENT');
 assert.deepEqual(r.results.map(x=>x.id),c.tests.map(t=>t.id),'Nested mandatory suite inventory mismatch');
 for(const [i,t] of c.tests.entries()){
  const x=r.results[i];assert.deepEqual(x.phases,t.phases);assert.equal(x.runner,t.runner);assert.deepEqual(x.args,t.args);assert.equal(x.status,'PASS');assert.equal(x.exitCode,0);assert.equal(x.signal,null);
  const log=await readFile(join(out,t.id+'.log')),stdout=await readFile(join(out,t.id+'.stdout'));
  assert.ok(stdout.length>0,'Empty nested stdout: '+t.id);assert.equal(sha(log),x.logSha256,'Nested log hash mismatch: '+t.id);assert.equal(sha(stdout),x.stdoutSha256,'Nested stdout hash mismatch: '+t.id);
  assert.ok(log.subarray(0,stdout.length).equals(stdout),'Nested stdout is not the raw log prefix: '+t.id);
 }
 const stdout=(await readFile(join(root,'g0','run-engineering-stage.stdout'),'utf8')).trim().split(/\r?\n/);
 const expectedLines=[...c.tests.map(t=>t.id+' PASS'),JSON.stringify(stageSummary(r,sha(raw)))];
 assert.deepEqual(stdout,expectedLines,'Nested suite execution summary is missing, forged or incomplete');
 return r;
}
