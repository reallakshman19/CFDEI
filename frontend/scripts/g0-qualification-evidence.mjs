// Shared exact inventory and fail-closed qualification receipt verifier.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyStageLedger} from './ir04-stage-contract.mjs';
export const REQUIRED_REAL_SOURCE_HOLDS=['G0-01-SOURCE-HASHES','G0-01-SOURCE-RECONCILIATION','SKETCH_NUMERICS','SKETCH_BROWSER','G0-05-OPERATING-STATE','R01-FIP-SOURCE-LINE4','R02-CAV-SOURCE'];
export function requireOpenHolds(held){assert.deepEqual(held.map(h=>h.id),REQUIRED_REAL_SOURCE_HOLDS,'Mandatory seven source holds missing, duplicated or reordered');assert.ok(held.every(h=>h.status==='HELD'&&typeof h.reason==='string'&&h.reason.trim()),'Each mandated source hold must remain HELD pending an independently verified real-source closure campaign');}
export const digest=b=>createHash('sha256').update(b).digest('hex');
export const numericalSuites=['test-g0-independent','test-r01-fip-independent','test-r02-cav-independent','test-r05-fiv-binding-numerics','test-r04-tw-independent','test-r03-transient-independent','test-v9-cav-numerics','test-v5-fip-numerics','test-author-catalogue-numerics','test-specialty-palette-numerics','test-cad-authoring-numerics','test-wt01-2x-authoring-numerics','test-spatial-operating-review-numerics','test-fit-spatial-numerics','test-shared-aiv-network-numerics','test-shared-fip-fiv-numerics','test-v15-fit-network-numerics','test-integrated-authoring-scale','test-audit-remediation-numerics','test-uxg-desktop-presentation'];
export const browserSuites=['test-audit-remediation-browser','test-author-catalogue-browser','test-specialty-palette-browser','test-cad-authoring-browser','test-spatial-operating-review-browser','test-wt01-2x-authoring-browser','test-fit-nonplanar-reference-browser','test-shared-aiv-network-browser','test-shared-fip-fiv-browser','test-integrated-authoring-scale-browser','test-uxg-desktop-browser','test-author-support-catalogue-browser','test-author-operating-data-browser','test-author-topofix-browser','test-fit-source-span-browser','test-fit-spatial-browser','test-r01-fip-browser','test-r02-cav-browser','test-r05-fiv-binding-browser','test-r04-tw-browser','test-r03-transient-browser','test-v1-fit-restraint-browser','test-v2-flare-browser','test-v15-fit-network-browser','verify-integrated-cross-module','verify-offline-desktop'];
export const requiredSuiteIds=[...numericalSuites,'verify-r04-taper-independent','verify-g0-scale-independent',...browserSuites,'test-worker-manifest-lineage','run-engineering-stage'];
const auditExpected={'CAV-01':'FIX_VERIFIED','CAV-02':'FIX_VERIFIED','FIP-01':'FIX_VERIFIED','FIP-02':'FIX_VERIFIED','TW-01':'FIX_VERIFIED','TW-02':'FIX_VERIFIED','TRANS-01':'FIX_VERIFIED','FIV-01':'FIX_VERIFIED','SBC-01':'CONTROL','FIT-01':'CONTROL','AIV-01':'SENSITIVITY'};
export async function verifyQualificationReceipt(r,{candidate,tree,root,verified,hostedRunId=null}){
 assert.equal(r.schema,'CFDEI-G0-qualification/3','Qualification receipt schema mismatch');
 assert.equal(r.candidate,candidate,'Receipt must match checked-out revision');assert.equal(r.tree,tree,'Receipt tree mismatch');
 assert.equal(r.hostedRunId,hostedRunId,'Receipt hosted run mismatch');
 assert.equal(r.evidenceAuthority,'SELF_ATTESTED_DEVELOPMENT');assert.equal(r.publicStatus,'NOT_ATTESTED');assert.equal(r.candidateGateStatus,'PASS');assert.deepEqual(r.failed,[]);assert.equal(r.engineeringRelease,'WITHHELD');
 assert.deepEqual(r.suites.map(s=>s.id),requiredSuiteIds,'Missing, extra, reordered or duplicate mandatory suite');
 const out=join(root,'g0'),read=async p=>JSON.parse(await readFile(p,'utf8'));
 for(const s of r.suites){
  assert.equal(s.status,'PASS');assert.equal(s.exitCode,0);assert.equal(s.signal,null);
  assert.equal(s.log,s.id+'.log');const log=await readFile(join(out,s.log)),stdout=await readFile(join(out,s.id+'.stdout'));assert.ok(stdout.length>0,'Empty suite stdout: '+s.id);assert.equal(digest(log),s.logSha256,'Suite log hash mismatch: '+s.id);
  assert.equal(digest(stdout),s.stdoutSha256,'Suite stdout hash mismatch: '+s.id);assert.ok(log.subarray(0,stdout.length).equals(stdout),'Suite stdout is not raw log prefix: '+s.id);
 }
 assert.match(r.stageReceiptSha256,/^[a-f0-9]{64}$/);
 await verifyStageLedger({candidate,tree,root,hostedRunId,expectedReceiptSha256:r.stageReceiptSha256});
 assert.ok(verified.workers.length>=8,'Worker verification missing');
 assert.deepEqual(r.workers,verified.workers,'Worker inventory or hash mismatch');assert.deepEqual(r.workerManifestLineage,verified.steps,'Worker lineage mismatch');
 const independent=await read(join(out,'independent.json'));assert.deepEqual(independent,await read(join(out,'test-g0-independent.stdout')));assert.equal(independent.candidate,candidate);assert.equal(independent.engineeringRelease,'WITHHELD');
 assert.equal(r.audit.length,Object.keys(auditExpected).length);assert.deepEqual(Object.fromEntries(r.audit.map(a=>[a.id,a.status])),auditExpected);assert.deepEqual(r.audit,independent.audit);
 const held=[...independent.held];
 for(const [id,p] of [['SKETCH_NUMERICS',join(out,'test-audit-remediation-numerics.stdout')],['SKETCH_BROWSER',join(root,'audit-remediation','report.json')]]){
  const a=await read(p);assert.ok(a.fixtures?.length,'Fixture ledger missing');for(const f of a.fixtures)if(f.status!=='PASS')held.push({...f,id});
 }
 held.push({id:'G0-05-OPERATING-STATE',status:'HELD',reason:'Independent reviewed line-blank/valve state and nozzle boundary qualification outstanding'});
 const fip=await read(join(out,'test-v5-fip-numerics.stdout'));assert.equal(fip.source?.domainHolds?.length,1);assert.equal(fip.source.domainHolds[0].id,'VERIDIAN_LINE_4');held.push({...fip.source.domainHolds[0],id:'R01-FIP-SOURCE-LINE4'});
 const cav=await read(join(out,'test-v9-cav-numerics.stdout'));assert.equal(cav.source?.held?.length,3);assert.equal(cav.source.aggregate,'B1_CONTROLLED_FAMILY_MISSING');held.push({id:'R02-CAV-SOURCE',status:'HELD',reason:'Three independent Pv oracle checks and controlled B1 aggregate source unavailable'});
 requireOpenHolds(held);requireOpenHolds(r.held);
 assert.deepEqual(r.held,held,'Source hold ledger mismatch');assert.equal(r.status,'HELD');
 return r;
}
