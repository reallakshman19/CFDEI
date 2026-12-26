import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {verifyWorkerManifest} from './verify-worker-manifest.mjs';
import {verifyQualificationReceipt,requiredSuiteIds,REQUIRED_REAL_SOURCE_HOLDS,digest} from './g0-qualification-evidence.mjs';
import {stageContract,stageSummary} from './ir04-stage-contract.mjs';
import {validateHostedMetadata} from './ir04-hosted-provenance.mjs';
const root=await mkdtemp(join(tmpdir(),'cfdei-g0-adverse-')),out=join(root,'g0'),candidate='a'.repeat(40),tree='b'.repeat(40),hostedRunId='123456';
let checks=0;
try{
 await mkdir(out);await mkdir(join(root,'audit-remediation'));await mkdir(join(root,'engineering-stage'));
 const write=(p,o)=>writeFile(join(root,p),JSON.stringify(o));
 const held=[{id:'G0-01-SOURCE-HASHES',status:'HELD',reason:'not supplied'},{id:'G0-01-SOURCE-RECONCILIATION',status:'HELD',reason:'not reconciled'}];
 const audit=Object.entries({'CAV-01':'FIX_VERIFIED','CAV-02':'FIX_VERIFIED','FIP-01':'FIX_VERIFIED','FIP-02':'FIX_VERIFIED','TW-01':'FIX_VERIFIED','TW-02':'FIX_VERIFIED','TRANS-01':'FIX_VERIFIED','FIV-01':'FIX_VERIFIED','SBC-01':'CONTROL','FIT-01':'CONTROL','AIV-01':'SENSITIVITY'}).map(([id,status])=>({id,status}));
 const independent={candidate,held:[...held],audit,engineeringRelease:'WITHHELD'};
 const fip={id:'VERIDIAN_LINE_4',status:'HELD',reason:'not supplied'};
 const fixtures={fixtures:[{status:'HELD',reason:'not supplied'}]};
 await write('g0/independent.json',independent);await write('audit-remediation/report.json',fixtures);
 held.push({...fixtures.fixtures[0],id:'SKETCH_NUMERICS'},{...fixtures.fixtures[0],id:'SKETCH_BROWSER'},{id:'G0-05-OPERATING-STATE',status:'HELD',reason:'Independent reviewed line-blank/valve state and nozzle boundary qualification outstanding'},{...fip,id:'R01-FIP-SOURCE-LINE4'},{id:'R02-CAV-SOURCE',status:'HELD',reason:'Three independent Pv oracle checks and controlled B1 aggregate source unavailable'});
 const c=await stageContract(),nested=[];
 for(const t of c.tests){const stdout=JSON.stringify({TEST_FIXTURE_ONLY:true,id:t.id}),log=stdout+'\n';await writeFile(join(root,'engineering-stage',t.id+'.stdout'),stdout);await writeFile(join(root,'engineering-stage',t.id+'.log'),log);nested.push({id:t.id,phases:t.phases,runner:t.runner,args:t.args,status:'PASS',exitCode:0,signal:null,stdoutSha256:digest(stdout),logSha256:digest(log)})}
 const stage={schema:'CFDEI-engineering-stage-receipt/2',candidate,tree,hostedRunId,through:c.through,originalCount:c.originalCount,manifestSha256:c.manifestSha256,correctiveManifestSha256:c.correctiveManifestSha256,scope:c.scope,results:nested,status:'PASS',engineeringRelease:'WITHHELD',evidenceAuthority:'SELF_ATTESTED_DEVELOPMENT'},stageBytes=JSON.stringify(stage);await writeFile(join(root,'engineering-stage','qualification.json'),stageBytes);
 const stageSha=digest(stageBytes),summary=[...c.tests.map(t=>t.id+' PASS'),JSON.stringify(stageSummary(stage,stageSha))].join('\n');
 const stdout={'test-g0-independent':JSON.stringify(independent),'test-audit-remediation-numerics':JSON.stringify(fixtures),'test-v5-fip-numerics':JSON.stringify({source:{domainHolds:[fip]}}),'test-v9-cav-numerics':JSON.stringify({source:{held:[1,2,3],aggregate:'B1_CONTROLLED_FAMILY_MISSING'}}),'run-engineering-stage':summary};
 const suites=[];for(const id of requiredSuiteIds){const value=stdout[id]??JSON.stringify({TEST_FIXTURE_ONLY:true,id}),log=value+'\n';await writeFile(join(out,id+'.log'),log);await writeFile(join(out,id+'.stdout'),value);suites.push({id,status:'PASS',exitCode:0,signal:null,log:id+'.log',logSha256:digest(log),stdoutSha256:digest(value)})}
 const verified=await verifyWorkerManifest(),r={schema:'CFDEI-G0-qualification/3',candidate,tree,hostedRunId,stageReceiptSha256:stageSha,evidenceAuthority:'SELF_ATTESTED_DEVELOPMENT',candidateGateStatus:'PASS',publicStatus:'NOT_ATTESTED',status:'HELD',failed:[],engineeringRelease:'WITHHELD',suites,workers:verified.workers,workerManifestLineage:verified.steps,audit,held};
 const validate=x=>verifyQualificationReceipt(x,{candidate,tree,root,verified,hostedRunId});
 await validate(r);checks++;
 // Pure semantic fixture must never assert externally attested public PASS.
 const rejects=[x=>{x.suites=[]},x=>{x.suites.pop()},x=>{x.suites[1]=x.suites[0]},x=>{x.suites[0].exitCode=1},x=>{x.workers.pop()},x=>{x.workers[0].actual='0'.repeat(64)},x=>{x.held=[];x.status='PASS'},x=>{x.tree='0'.repeat(40)},x=>{x.hostedRunId='stale'},x=>{x.suites[0].stdoutSha256='0'.repeat(64)},x=>{x.publicStatus='PASS'},x=>{x.evidenceAuthority='HOSTED_VERIFIED'},x=>{x.stageReceiptSha256='0'.repeat(64)}];
 for(const change of rejects){const x=structuredClone(r);change(x);await assert.rejects(validate(x));checks++}
 for(const hold of REQUIRED_REAL_SOURCE_HOLDS){const x=structuredClone(r);x.held=x.held.filter(h=>h.id!==hold);await assert.rejects(validate(x));checks++}
 const duplicate=structuredClone(r);duplicate.held.push(duplicate.held[0]);await assert.rejects(validate(duplicate));checks++;
 const changed=structuredClone(r);changed.held[0].status='PASS';await assert.rejects(validate(changed));checks++;
 async function rewrite(id,value,record){const log=value+'\n';await writeFile(join(out,id+'.stdout'),value);await writeFile(join(out,id+'.log'),log);const s=record.suites.find(q=>q.id===id);s.stdoutSha256=digest(value);s.logSha256=digest(log)}
 // Original IR04 falsifier: a coherent substituted nested output, not
 // merely a checksum mismatch. No successful nested completion summary.
 const fake=structuredClone(r);await rewrite('run-engineering-stage','{"test":"NOT EXECUTED - deliberately adversarial"}',fake);
 await assert.rejects(validate(fake),/summary/);checks++;
 await rewrite('run-engineering-stage',summary,r);
 // Coherent stage ledger with one omitted nested group and correctly
 // recomputed top-level SHA and summary must still be refused.
 const short=structuredClone(stage);short.results.pop();const shortRaw=JSON.stringify(short);await writeFile(join(root,'engineering-stage','qualification.json'),shortRaw);const x=structuredClone(r);x.stageReceiptSha256=digest(shortRaw);await rewrite('run-engineering-stage',[...short.results.map(t=>t.id+' PASS'),JSON.stringify(stageSummary(short,x.stageReceiptSha256))].join('\n'),x);await assert.rejects(validate(x),/inventory/);checks++;
 await writeFile(join(root,'engineering-stage','qualification.json'),stageBytes);await rewrite('run-engineering-stage',summary,r);
 // Original IR04 real-source hold omission, coherently removed from both
 // independent receipt and outer hold list with updated log hash.
 const removed=structuredClone(r),ind=structuredClone(independent);ind.held=ind.held.filter(q=>q.id!=='G0-01-SOURCE-HASHES');removed.held=removed.held.filter(q=>q.id!=='G0-01-SOURCE-HASHES');await write('g0/independent.json',ind);await rewrite('test-g0-independent',JSON.stringify(ind),removed);await assert.rejects(validate(removed),/Mandatory seven/);checks++;
 await write('g0/independent.json',independent);await rewrite('test-g0-independent',JSON.stringify(independent),r);
 await writeFile(join(out,suites[0].log),'tampered');await assert.rejects(validate(r),/log hash mismatch/);checks++;
 // Unit metadata validation. This input is not an authenticated API reply
 // and cannot produce a public attestation: production independently calls gh.
 const repo='owner/repo',run={id:Number(hostedRunId),event:'push',status:'completed',conclusion:'success',head_sha:candidate,head_repository:{full_name:repo},path:'.github/workflows/cfdei-g0.yml'},artifact={id:12,name:'cfdei-g0-qualification-evidence',expired:false,digest:'sha256:'+'d'.repeat(64),workflow_run:{id:Number(hostedRunId),head_sha:candidate}};
 const args={run,artifact,repo,candidate,runId:hostedRunId};
 assert.equal(validateHostedMetadata(args),'d'.repeat(64));checks++;
 for(const mutate of [z=>z.run.event='pull_request',z=>z.run.conclusion='failure',z=>z.run.status='in_progress',z=>z.run.head_sha='z'.repeat(40),z=>z.run.head_repository.full_name='different/repo',z=>z.run.path='.github/workflows/deploy.yml',z=>z.run.id=999,z=>z.artifact.expired=true,z=>z.artifact.digest='bad',z=>z.artifact.workflow_run.id=888,z=>z.artifact.workflow_run.head_sha='c'.repeat(40),z=>z.artifact.name='other']){const z=structuredClone(args);mutate(z);assert.throws(()=>validateHostedMetadata(z));checks++}
 console.log(JSON.stringify({passed:checks,scope:'Semantic self-attested test fixture and adversarial metadata controls only; no public attestation or engineering release'}));
}finally{await rm(root,{recursive:true,force:true})}
