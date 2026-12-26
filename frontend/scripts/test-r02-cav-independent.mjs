import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {cavFlash} from '../src/engineering/localEiScreening.ts';
import {exampleCav,evaluateT29,prepareCav,makeCavReceipt,currentCav,cavCsv,readCav} from '../src/workspace/cavitationNetwork.ts';
import {cavRows} from '../src/workspace/graphResultAdapters.ts';
import {assessmentPresentation} from '../src/engineering/casePresentation.ts';
import {receipt} from '../src/engineering/plantBatch.ts';
import {previewGraphEdit} from '../src/workspace/networkDocument.ts';
const bytes=await readFile(new URL('../tests/fixtures/r02/independent-physical-gates.json',import.meta.url));
assert.equal(createHash('sha256').update(bytes).digest('hex'),'d4136e22baf82647726abfc98e1be459421a0d3bac2b8e617f263bf0cfcbd8b6');
const fixture=JSON.parse(bytes),checks=[];
const make=(x)=>({kind:'valve',datum:'absolute',valveType:'OTHER',fluid:'explicit liquid',pvBasis:'entered',p1:x.p1,p2:x.p2,pv:x.pv,...(x.local===undefined?{}:{local:x.local}),...(x.fl===undefined?{}:{fl:x.fl}),...(x.uncertainty===undefined?{}:{uncertainty:x.uncertainty})});
const fields=x=>({p_up_abs_pa:x.p1,p_down_abs_pa:x.p2,p_vapor_pa:x.pv,p_local_abs_pa:x.local,valve_fl:x.fl,pressure_uncertainty_pa:x.uncertainty,pressure_basis:'absolute',phase:'liquid'});
for(const seed of fixture.cases){
 const v=cavFlash(fields(seed)),c=evaluateT29(make(seed)),p=v.values;assert.equal(p.physical_regime,seed.expected,seed.id);assert.equal(c.physicalRegime,seed.expected,seed.id);assert.equal(p.disposition,seed.id==='ABOVE'?'DIAGNOSTIC_ONLY':'REVIEW_REQUIRED');assert.equal(p.disposition,c.disposition);assert.equal(p.lof,null);assert.equal(c.engineeringLof,null);assert.equal(p.engineering_safety,'NOT_ASSESSED');assert.equal(c.engineeringSafe,false);assert.equal(c.sbcReviewIndicated,seed.id!=='ABOVE');if('historical'in seed){assert.equal(p.historical_candidate_lof,seed.historical);assert.equal(c.candidateLof,seed.historical)}assert.equal(assessmentPresentation('CAV_FLASH',v).lof_status,'NOT_ASSESSED');assert.equal(receipt({id:seed.id,method:'CAV_FLASH'},v).status,'PARTIAL');checks.push({id:seed.id,regime:p.physical_regime,disposition:p.disposition,historical:p.historical_candidate_lof,governing:p.lof});
}
const base=fixture.cases[0];
for(const [id,change] of [['GAUGE',{pressure_basis:'gauge'}],['MIXED_PHASE',{phase:'multiphase'}],['CONTRADICTORY_MINIMUM',{p_local_abs_pa:995000}],['NEGATIVE_PRESSURE',{p_down_abs_pa:-1}],['UPSTREAM_BELOW_PV',{p_up_abs_pa:99000}],['NO_PV',{p_vapor_pa:undefined}],['INVALID_FL',{valve_fl:1.1}],['NEGATIVE_UNCERTAINTY',{pressure_uncertainty_pa:-1}]]){
 assert.throws(()=>cavFlash({...fields(base),...change}),undefined,id);checks.push({id,disposition:'REFUSED'});
}
const b5=evaluateT29({kind:'valve',datum:'absolute',pvBasis:'B5',fluid:'oil'});assert.equal(b5.physicalRegime,'VAPOR_PRESSURE_UNKNOWN');assert.equal(b5.disposition,'REVIEW_REQUIRED');assert.equal(b5.engineeringLof,null);assert.equal(b5.candidateLof,1);checks.push({id:'B5',disposition:b5.disposition,governing:null});
let d=exampleCav('R02-frozen');d.nodes=d.nodes.map(n=>n.id==='V'?{...n,p1:String(base.p1),p2:String(base.p2),pv:String(base.pv),local:String(base.local),fl:String(base.fl),confirmed:true}:n);
const request=prepareCav(d,'V'),w=cavFlash(request.workerValues),r=await makeCavReceipt(d,request,w);assert.equal(r.candidate.disposition,'REVIEW_REQUIRED');assert.equal(r.worker.values.lof,null);assert.equal(r.candidate.candidateLof,0);assert.ok(cavCsv(r).includes('Historical candidate only (non-governing)'));assert.ok(cavCsv(r).includes('POSSIBLE_RECOVERY_CAVITATION'));const bundle=cavRows(d,{V:r},{V:r},'V',false,true,'');assert.match(bundle.rows.find(n=>n.objectId==='V').reason,/REVIEW_REQUIRED/);
await assert.rejects(makeCavReceipt(d,request,{...w,values:{...w.values,lof:0}}),/mismatch/);await assert.rejects(makeCavReceipt(d,request,{...w,values:{...w.values,disposition:'DIAGNOSTIC_ONLY'}}),/mismatch/);
assert.ok(currentCav(d,r,null));const moved={...d,graph:previewGraphEdit(d.graph,{kind:'move-node',id:'V',position:{x:444,y:222}}).next};assert.ok(currentCav(moved,r,null));const edited={...d,nodes:d.nodes.map(n=>n.id==='V'?{...n,uncertainty:'1'}:n)};assert.ok(!currentCav(edited,r,null));const legacy=structuredClone(d);legacy.nodes.forEach(n=>delete n.uncertainty);assert.ok(readCav(legacy,true).nodes.every(n=>n.uncertainty===''&&!n.confirmed));checks.push({id:'CUSTODY',disposition:'REVIEW_REQUIRED',staleCleared:true,governing:null});
const report={schema:'CFDEI-R02-independent/1',passed:checks.length,checks,seedSha256:createHash('sha256').update(bytes).digest('hex'),engineeringQualified:false};const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r02-cav');await mkdir(out,{recursive:true});await writeFile(join(out,'independent.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
