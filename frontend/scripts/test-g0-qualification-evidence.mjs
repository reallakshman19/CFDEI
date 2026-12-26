import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {verifyWorkerManifest} from './verify-worker-manifest.mjs';
import {verifyQualificationReceipt,requiredSuiteIds,digest} from './g0-qualification-evidence.mjs';
const root=await mkdtemp(join(tmpdir(),'cfdei-g0-adverse-')),out=join(root,'g0'),candidate='a'.repeat(40),tree='b'.repeat(40);
try{
 await mkdir(out);await mkdir(join(root,'audit-remediation'));
 const write=(p,o)=>writeFile(join(root,p),JSON.stringify(o));
 const held=[{id:'G0-01-SOURCE-HASHES',status:'HELD',reason:'not supplied'},{id:'G0-01-SOURCE-RECONCILIATION',status:'HELD',reason:'not reconciled'}];
 const audit=Object.entries({'CAV-01':'FIX_VERIFIED','CAV-02':'FIX_VERIFIED','FIP-01':'FIX_VERIFIED','FIP-02':'FIX_VERIFIED','TW-01':'FIX_VERIFIED','TW-02':'FIX_VERIFIED','TRANS-01':'FIX_VERIFIED','FIV-01':'FIX_VERIFIED','SBC-01':'CONTROL','FIT-01':'CONTROL','AIV-01':'SENSITIVITY'}).map(([id,status])=>({id,status}));
 const independent={candidate,held:[...held],audit,engineeringRelease:'WITHHELD'};
 const fip={id:'VERIDIAN_LINE_4',status:'HELD',reason:'not supplied'};
 const fixtures={fixtures:[{status:'HELD',reason:'not supplied'}]};
 const stdout={'test-g0-independent':independent,'test-audit-remediation-numerics':fixtures,'test-v5-fip-numerics':{source:{domainHolds:[fip]}},'test-v9-cav-numerics':{source:{held:[1,2,3],aggregate:'B1_CONTROLLED_FAMILY_MISSING'}}};
 await write('g0/independent.json',independent);await write('audit-remediation/report.json',fixtures);
 held.push({...fixtures.fixtures[0],id:'SKETCH_NUMERICS'},{...fixtures.fixtures[0],id:'SKETCH_BROWSER'},{id:'G0-05-OPERATING-STATE',status:'HELD',reason:'Independent reviewed line-blank/valve state and nozzle boundary qualification outstanding'},{...fip,id:'R01-FIP-SOURCE-LINE4'},{id:'R02-CAV-SOURCE',status:'HELD',reason:'Three independent Pv oracle checks and controlled B1 aggregate source unavailable'});
 const suites=[];for(const id of requiredSuiteIds){const value=JSON.stringify(stdout[id]??{}),log=value+'\n';await writeFile(join(out,id+'.log'),log);await writeFile(join(out,id+'.stdout'),value);suites.push({id,status:'PASS',exitCode:0,signal:null,log:id+'.log',logSha256:digest(log),stdoutSha256:digest(value)})}
 const verified=await verifyWorkerManifest(),r={schema:'CFDEI-G0-qualification/2',candidate,tree,hostedRunId:'test-run',publicStatus:'PASS',status:'HELD',failed:[],engineeringRelease:'WITHHELD',suites,workers:verified.workers,workerManifestLineage:verified.steps,audit,held};
 const validate=x=>verifyQualificationReceipt(x,{candidate,tree,root,verified,hostedRunId:'test-run'});
 await validate(r);
 const rejects=[x=>{x.suites=[]},x=>{x.suites.pop()},x=>{x.suites[1]=x.suites[0]},x=>{x.suites[0].exitCode=1},x=>{x.workers.pop()},x=>{x.workers[0].actual='0'.repeat(64)},x=>{x.held=[];x.status='PASS'},x=>{x.tree='0'.repeat(40)},x=>{x.hostedRunId='stale'},x=>{x.suites[0].stdoutSha256='0'.repeat(64)}];
 for(const change of rejects){const x=structuredClone(r);change(x);await assert.rejects(validate(x))}
 await writeFile(join(out,suites[0].log),'tampered');await assert.rejects(validate(r),/log hash mismatch/);
 console.log(JSON.stringify({passed:rejects.length+2,scope:'Receipt evidence consistency, no external attestation; synthetic receipt fixture only'}));
}finally{await rm(root,{recursive:true,force:true})}
