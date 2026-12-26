// Execute the immutable R07–R23 suite plus separate IR04 corrective controls.
import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {spawnSync,execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {stageContract,stageSummary} from './ir04-stage-contract.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
const root=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence'),out=join(root,'engineering-stage'),contract=await stageContract();await mkdir(out,{recursive:true});
const git=(...args)=>execFileSync('git',args,{encoding:'utf8'}).trim(),candidate=git('rev-parse','HEAD'),tree=git('rev-parse','HEAD^{tree}'),hostedRunId=process.env.GITHUB_RUN_ID??null;
const results=[];
for(const t of contract.tests){
 const executable=t.runner==='node'?process.execPath:(process.env.PYTHON??'python3');
 const r=spawnSync(executable,t.args,{encoding:'utf8',timeout:240000,maxBuffer:32*1024*1024,env:{...process.env,CFDEI_BROWSER_EVIDENCE:root,CFDEI_FULL_QUALIFICATION:'1',CFDEI_TEST_URL:process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/'}});
 const stdout=r.stdout??'',log=stdout+'\n'+(r.stderr??'')+(r.error?'\n'+String(r.error):'');
 await writeFile(join(out,t.id+'.log'),log);await writeFile(join(out,t.id+'.stdout'),stdout);
 const status=r.status===0&&stdout.length>0?'PASS':'FAIL';
 results.push({id:t.id,phases:t.phases,runner:t.runner,args:t.args,status,exitCode:r.status,signal:r.signal??null,logSha256:sha(log),stdoutSha256:sha(stdout)});
 console.log(t.id,status);if(status==='FAIL')console.error(log.slice(-6000));
}
const report={schema:'CFDEI-engineering-stage-receipt/2',candidate,tree,hostedRunId,through:contract.through,originalCount:contract.originalCount,manifestSha256:contract.manifestSha256,correctiveManifestSha256:contract.correctiveManifestSha256,scope:contract.scope,results,status:results.some(r=>r.status==='FAIL')?'FAIL':'PASS',engineeringRelease:'WITHHELD',evidenceAuthority:'SELF_ATTESTED_DEVELOPMENT'};
const bytes=JSON.stringify(report,null,2);await writeFile(join(out,'qualification.json'),bytes);console.log(JSON.stringify(stageSummary(report,sha(bytes))));if(report.status==='FAIL')process.exitCode=1;
