// Public developer qualification and full G0 gate are distinct. No deploy or pilot seal.
import assert from 'node:assert/strict';
import {spawnSync,execFileSync} from 'node:child_process';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {verifyWorkerManifest} from './verify-worker-manifest.mjs';
const root=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence'),out=join(root,'g0'),reportPath=join(out,'qualification.json');
await mkdir(out,{recursive:true});
const read=async p=>JSON.parse(await readFile(p,'utf8'));
const candidate=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(process.argv.includes('--require-complete')||process.argv.includes('--require-public')){
 const r=await read(reportPath);assert.equal(r.candidate,candidate,'Receipt must match checked-out revision');
 console.log(JSON.stringify({candidate,status:r.status,held:r.held,failed:r.failed,engineeringRelease:r.engineeringRelease},null,2));
 if(process.argv.includes('--require-complete')){
  assert.equal(r.status,'PASS','G0 incomplete: inspect independent and external fixture evidence');
 }else{
  assert.equal(r.publicStatus,'PASS','Public qualification failed');
  assert.deepEqual(r.failed,[],'Public suites or worker verification failed');
  assert.equal(r.engineeringRelease,'WITHHELD');
  const authorized=new Set(['G0-01-SOURCE-HASHES','G0-01-SOURCE-RECONCILIATION','SKETCH_NUMERICS','SKETCH_BROWSER','G0-05-OPERATING-STATE','R01-FIP-SOURCE-LINE4','R02-CAV-SOURCE']);
  assert.ok(r.held.every(h=>authorized.has(h.id)&&h.status==='HELD'),'Unexpected hold is not authorized');
  assert.equal(r.status,r.held.length?'HELD':'PASS');
  if(process.env.GITHUB_STEP_SUMMARY)await writeFile(process.env.GITHUB_STEP_SUMMARY,
   '## G0 public development gate: PASS\n\nFull evidence: **'+r.status+'**. Engineering release: **WITHHELD**.\n\n'+
   r.held.map(h=>'- '+h.id+': '+(h.reason??'Independent evidence outstanding')).join('\n')+'\n',{flag:'a'});
 }
 process.exit(0);
}
const suites=[],held=[];
const run=(name,args=['--experimental-strip-types','scripts/'+name+'.mjs'],executable=process.execPath,timeoutMs=180000)=>{
 const r=spawnSync(executable,args,{encoding:'utf8',timeout:timeoutMs,maxBuffer:32*1024*1024,env:{...process.env,CFDEI_BROWSER_EVIDENCE:root}});
 const log=(r.stdout??'')+'\n'+(r.stderr??'')+(r.error?'\n'+String(r.error):'');
 suites.push({id:name,status:r.status===0?'PASS':'FAIL',exitCode:r.status,signal:r.signal??null,log:name+'.log'});
 console.log(name,suites.at(-1).status);if(suites.at(-1).status==='FAIL')console.error(log.slice(-6000));
 return Promise.all([writeFile(join(out,name+'.log'),log),writeFile(join(out,name+'.stdout'),r.stdout??'')]);
};
for(const name of ['test-g0-independent','test-r01-fip-independent','test-r02-cav-independent','test-r05-fiv-binding-numerics','test-r04-tw-independent','test-r03-transient-independent','test-v9-cav-numerics','test-v5-fip-numerics','test-author-catalogue-numerics','test-specialty-palette-numerics','test-cad-authoring-numerics','test-wt01-2x-authoring-numerics','test-spatial-operating-review-numerics','test-fit-spatial-numerics','test-shared-aiv-network-numerics','test-shared-fip-fiv-numerics','test-v15-fit-network-numerics','test-integrated-authoring-scale','test-audit-remediation-numerics','test-uxg-desktop-presentation'])await run(name);
await run('verify-r04-taper-independent',['scripts/verify-r04-taper-independent.py'],process.env.PYTHON??'python3');
await run('verify-g0-scale-independent',['scripts/verify-g0-scale-independent.py',join(root,'integrated-authoring','industrial-1000-expected.uxml')],process.env.PYTHON??'python3');
for(const name of ['test-audit-remediation-browser','test-author-catalogue-browser','test-specialty-palette-browser','test-cad-authoring-browser','test-spatial-operating-review-browser','test-wt01-2x-authoring-browser','test-fit-nonplanar-reference-browser','test-shared-aiv-network-browser','test-shared-fip-fiv-browser','test-integrated-authoring-scale-browser','test-uxg-desktop-browser','test-author-support-catalogue-browser','test-author-operating-data-browser','test-author-topofix-browser','test-fit-source-span-browser','test-fit-spatial-browser','test-r01-fip-browser','test-r02-cav-browser','test-r05-fiv-binding-browser','test-r04-tw-browser','test-r03-transient-browser','test-v1-fit-restraint-browser','test-v2-flare-browser','test-v15-fit-network-browser','verify-integrated-cross-module','verify-offline-desktop'])await run(name);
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
const failed=[...suites,...workers].filter(s=>s.status==='FAIL');
const result={schema:'CFDEI-G0-qualification/1',candidate,hostedRunId:process.env.GITHUB_RUN_ID??null,publicStatus:failed.length?'FAIL':'PASS',status:failed.length?'FAIL':held.length?'HELD':'PASS',engineeringRelease:'WITHHELD',audit:independent?.audit??[],suites,workers,workerManifestLineage,failed,held};
await writeFile(reportPath,JSON.stringify(result,null,2));console.log(JSON.stringify({candidate,status:result.status,publicStatus:result.publicStatus,failed,held},null,2));
if(failed.length)process.exitCode=1;
