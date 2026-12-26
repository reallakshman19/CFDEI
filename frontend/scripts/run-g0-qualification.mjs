// Public developer qualification and full G0 gate are distinct. No deploy or pilot seal.
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {numericalSuites,browserSuites,digest,verifyQualificationReceipt,requireOpenHolds} from './g0-qualification-evidence.mjs';
import {verifyHostedArtifact} from './ir04-hosted-provenance.mjs';
import {verifyWorkerManifest} from './verify-worker-manifest.mjs';
const root=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence'),out=join(root,'g0'),reportPath=join(out,'qualification.json');
await mkdir(out,{recursive:true});
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const candidate=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),tree=execFileSync('git',['rev-parse','HEAD^{tree}'],{encoding:'utf8'}).trim();
if(process.argv.some(x=>['--require-complete','--require-public','--require-candidate'].includes(x))){
 const r=await read(reportPath),pub=process.argv.includes('--require-public'),arg=process.argv.indexOf('--hosted-run'),runId=pub&&arg>=0?process.argv[arg+1]:process.env.GITHUB_RUN_ID??null;
 if(pub)assert.ok(arg>=0&&/^\d+$/.test(runId??''),'--require-public requires an authenticated completed push run: --hosted-run <id>; local receipts are NOT_ATTESTED');
 await verifyQualificationReceipt(r,{candidate,tree,root,verified:await verifyWorkerManifest(),hostedRunId:runId});
 if(process.argv.includes('--require-complete'))assert.equal(r.status,'PASS','G0 incomplete: inspect independent and external fixture evidence');
 if(pub){
  const remote=execFileSync('git',['remote','get-url','origin'],{encoding:'utf8'}).trim(),match=remote.match(/(?:https:\/\/github\.com\/|git@github\.com:)([^\s]+?)(?:\.git)?$/);
  assert.ok(match,'An explicit GitHub origin is required for independent hosted verification');
  const attestation=await verifyHostedArtifact({runId,repo:match[1],candidate,tree,root,receipt:r});
  await writeFile(join(out,'hosted-attestation.json'),JSON.stringify(attestation,null,2));console.log(JSON.stringify(attestation,null,2));
 }else{
  console.log(JSON.stringify({candidate,candidateGateStatus:r.candidateGateStatus,publicStatus:'NOT_ATTESTED',status:r.status,held:r.held,failed:r.failed,engineeringRelease:r.engineeringRelease},null,2));
  if(process.env.GITHUB_STEP_SUMMARY)await writeFile(process.env.GITHUB_STEP_SUMMARY,'## G0 self-attested candidate development gate: PASS\n\nPublic hosted attestation: NOT_ATTESTED until completed artifact verified independently. Engineering release: WITHHELD.\n',{flag:'a'});
 }
 process.exit(0);
}
const suites=[],held=[];
const run=(name,args=['--experimental-strip-types','scripts/'+name+'.mjs'],executable=process.execPath,timeoutMs=180000)=>{
 const r=spawnSync(executable,args,{encoding:'utf8',timeout:timeoutMs,maxBuffer:32*1024*1024,env:{...process.env,CFDEI_BROWSER_EVIDENCE:root}});
 const log=(r.stdout??'')+'\n'+(r.stderr??'')+(r.error?'\n'+String(r.error):'');
 suites.push({id:name,status:r.status===0?'PASS':'FAIL',exitCode:r.status,signal:r.signal??null,log:name+'.log',logSha256:digest(log),stdoutSha256:digest(r.stdout??'')});
 console.log(name,suites.at(-1).status);if(suites.at(-1).status==='FAIL')console.error(log.slice(-6000));
 return Promise.all([writeFile(join(out,name+'.log'),log),writeFile(join(out,name+'.stdout'),r.stdout??'')]);
};
for(const name of numericalSuites)await run(name);
await run('verify-r04-taper-independent',['scripts/verify-r04-taper-independent.py'],process.env.PYTHON??'python3');
await run('verify-g0-scale-independent',['scripts/verify-g0-scale-independent.py',join(root,'integrated-authoring','industrial-1000-expected.uxml')],process.env.PYTHON??'python3');
for(const name of browserSuites){if(name==="verify-offline-desktop")await run(name,["scripts/verify-offline-desktop.mjs","--repeat=5"],process.execPath,300000);else await run(name);}
await run('test-worker-manifest-lineage',['scripts/test-worker-manifest-lineage.mjs']);
await run('run-engineering-stage',['scripts/run-engineering-stage.mjs'],process.execPath,1200000);
let workers=[],workerManifestLineage=[];try{const verified=await verifyWorkerManifest();workers=verified.workers;workerManifestLineage=verified.steps}catch(e){workers.push({name:'exact-worker-lineage-and-inventory',status:'FAIL',reason:String(e)})}
let independent=null;try{independent=await read(join(out,'independent.json'));assert.equal(independent.candidate,candidate);held.push(...independent.held)}catch(e){suites.push({id:'independent-receipt',status:'FAIL',reason:String(e)})}
for(const [name,path] of [['SKETCH_NUMERICS',join(out,'test-audit-remediation-numerics.stdout')],['SKETCH_BROWSER',join(root,'audit-remediation','report.json')]]){
 try{const o=await read(path);assert.ok(o.fixtures?.length,'Fixture ledger missing');for(const f of o.fixtures)if(f.status!=='PASS')held.push({...f,id:name});}catch(e){suites.push({id:name,status:'FAIL',reason:String(e)})}
}
// Physical line-blank/valve state, actual nozzle impedance/stiffness, full independent
// topology/mass comparison and source-row mapping cannot be inferred from UI success.
held.push({id:'G0-05-OPERATING-STATE',status:'HELD',reason:'Independent reviewed line-blank/valve state and nozzle boundary qualification outstanding'});
const crosswalk=await read(join(out,'test-v5-fip-numerics.stdout')).catch(()=>null);
if(crosswalk?.source?.domainHolds?.length===1&&crosswalk.source.domainHolds[0].id==='VERIDIAN_LINE_4'){
 held.push({...crosswalk.source.domainHolds[0],id:'R01-FIP-SOURCE-LINE4'});
}else suites.push({id:'R01-FIP-SOURCE-HOLD',status:'FAIL',reason:'Expected explicit source domain reconciliation hold missing'});
const cavSource=await read(join(out,'test-v9-cav-numerics.stdout')).catch(()=>null);
if(cavSource?.source?.held?.length===3&&cavSource.source.aggregate==='B1_CONTROLLED_FAMILY_MISSING'){held.push({id:'R02-CAV-SOURCE',status:'HELD',reason:'Three independent Pv oracle checks and controlled B1 aggregate source unavailable'});}else suites.push({id:'R02-CAV-SOURCE-HOLD',status:'FAIL',reason:'Cavitation source holds absent'});
// G0-07 now has a separate mandatory Python source-geometry and nominal dry-mass oracle. Installed/operating/support mass is explicitly outside this synthetic authoring fixture.
try{requireOpenHolds(held)}catch(e){suites.push({id:'IR04-REQUIRED-REAL-SOURCE-HOLDS',status:'FAIL',reason:String(e)})}
let stageReceiptSha256=null;try{stageReceiptSha256=digest(await readFile(join(root,'engineering-stage','qualification.json')))}catch(e){suites.push({id:'IR04-NESTED-STAGE-LEDGER',status:'FAIL',reason:String(e)})}
const failed=[...suites,...workers].filter(s=>s.status==='FAIL');
const result={schema:'CFDEI-G0-qualification/3',candidate,tree,hostedRunId:process.env.GITHUB_RUN_ID??null,stageReceiptSha256,evidenceAuthority:'SELF_ATTESTED_DEVELOPMENT',publicStatus:'NOT_ATTESTED',candidateGateStatus:failed.length?'FAIL':'PASS',status:failed.length?'FAIL':'HELD',engineeringRelease:'WITHHELD',audit:independent?.audit??[],suites,workers,workerManifestLineage,failed,held};
await writeFile(reportPath,JSON.stringify(result,null,2));console.log(JSON.stringify({candidate,status:result.status,publicStatus:result.publicStatus,candidateGateStatus:result.candidateGateStatus,failed,held},null,2));
if(failed.length)process.exitCode=1;
