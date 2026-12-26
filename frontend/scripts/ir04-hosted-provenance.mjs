// Post-run verification of an immutable GitHub Actions artifact. A locally
// coherent receipt is never a public attestation. The repository service is
// the trust boundary; this command deliberately does not mint a signature.
// Verify push runs only (PR synthetic merge jobs are separate evidence).
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
export function validateHostedMetadata({run,artifact,repo,candidate,runId}){
 assert.equal(String(run.id),String(runId),'Hosted run ID mismatch');
 assert.equal(run.event,'push','Only an exact source-head push may confer hosted evidence');
 assert.equal(run.status,'completed');assert.equal(run.conclusion,'success');assert.equal(run.head_sha,candidate);
 assert.equal(run.head_repository?.full_name,repo);assert.equal((run.path??'').split('@')[0],'.github/workflows/cfdei-g0.yml');
 assert.equal(artifact.name,'cfdei-g0-qualification-evidence');assert.equal(artifact.expired,false);
 assert.ok(Number.isSafeInteger(artifact.id)&&artifact.id>0);assert.match(artifact.digest,/^sha256:[a-f0-9]{64}$/);
 assert.equal(String(artifact.workflow_run?.id),String(runId));assert.equal(artifact.workflow_run?.head_sha,candidate);
 return artifact.digest.slice(7);
}
const zipReader="import io,zipfile,hashlib,json,sys\nz=zipfile.ZipFile(io.BytesIO(sys.stdin.buffer.read()))\nns=z.namelist()\nwant=['g0/qualification.json','engineering-stage/qualification.json','r06-p0/integration-receipt.json']\nassert all(ns.count(p)==1 for p in want)\nprint(json.dumps({p:hashlib.sha256(z.read(p)).hexdigest() for p in want}))";
export async function verifyHostedArtifact({runId,repo,candidate,tree,root,receipt}){
 assert.match(String(runId),/^\d+$/,'Authenticated completed GitHub run ID required');
 assert.equal(String(receipt.hostedRunId),String(runId),'Receipt must originate in selected hosted run');
 assert.match(repo,/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/);assert.match(candidate,/^[a-f0-9]{40}$/);assert.match(tree,/^[a-f0-9]{40}$/);
 // This is an authenticated service read, not metadata from a supplied file.
 const api=path=>execFileSync('gh',['api',path],{encoding:'utf8',maxBuffer:8*1024*1024,timeout:60000});
 const run=JSON.parse(api('repos/'+repo+'/actions/runs/'+runId));
 const list=JSON.parse(api('repos/'+repo+'/actions/runs/'+runId+'/artifacts?per_page=100'));
 const eligible=list.artifacts.filter(a=>a.name==='cfdei-g0-qualification-evidence'&&!a.expired);
 assert.equal(eligible.length,1,'Exactly one live named artifact required');
 const artifact=eligible[0],expectedDigest=validateHostedMetadata({run,artifact,repo,candidate,runId});
 const bytes=execFileSync('gh',['api','repos/'+repo+'/actions/artifacts/'+artifact.id+'/zip'],{maxBuffer:128*1024*1024,timeout:120000});
 assert.equal(sha(bytes),expectedDigest,'GitHub artifact byte SHA mismatch');
 const observed=JSON.parse(execFileSync(process.env.PYTHON??'python3',['-c',zipReader],{input:bytes,encoding:'utf8',maxBuffer:1024*1024,timeout:60000}));
 for(const [relative,digest] of Object.entries(observed))assert.equal(sha(await readFile(join(root,relative))),digest,'Verified hosted artifact member differs: '+relative);
 const integrated=JSON.parse(await readFile(join(root,'r06-p0/integration-receipt.json'),'utf8'));assert.equal(integrated.candidate,candidate);assert.equal(integrated.tree,tree);assert.equal(integrated.candidateDevelopmentGate,'PASS');assert.equal(integrated.engineeringRelease,'WITHHELD');
 return {schema:'CFDEI-hosted-development-attestation/1',provider:'GitHub authenticated completed push run and artifact digest',repository:repo,candidate,tree,runId:String(runId),artifactId:artifact.id,artifactSha256:expectedDigest,authenticatedHostedMembers:observed,publicDevelopmentGate:'PASS',engineeringRelease:'WITHHELD'};
}
