import assert from 'node:assert/strict';
import {makePack,syntheticRows} from './r14-synthetic-pack.mjs';
import {validateCatalog} from '../src/workspace/catalog.ts';
import {readCatalogEvidence} from '../src/workspace/catalogEvidence.ts';
import {previewTwParent,applyTwParent} from '../src/workspace/twParentCatalog.ts';
import {sectionContext} from '../src/workspace/twSection.ts';
import {profiles} from '../src/engineering/profiles.ts';
import {run} from '../src/engineering/runner.ts';
import {project,withDigest,readProject,resultCsv} from '../src/engineering/project.ts';
import {newCaseContext} from '../src/engineering/casePresentation.ts';
import {newProject,appendRevision,portableProject,validateProject,readRevision} from '../src/workspace/projectVault.ts';
const pack=await validateCatalog((await makePack()).zip.buffer),row="SYNTH-SCH",checks=[],test=async(name,fn)=>{await fn();checks.push(name)};
for(const method of ["TW","TW_EI"]){
 const base={...profiles[method].reference,tw_parent_mount_detail:"TEST explicit attachment only",tw_operating_basis:"TEST operating case"};
 await test(method+" explicit nominal context, no changed physical profile/mount/mass/category; unchanged solver result",()=>{
  const p=previewTwParent(pack,method,base,row),a=applyTwParent(pack,method,base,p);
  assert.equal(a.next.tw_parent_od_m,.1);assert.equal(a.next.tw_parent_wall_m,.005);assert.ok(Math.abs(sectionContext(a.next).id-.09)<1e-12);assert.match(a.next.tw_parent_basis,/Nominal catalog parent context \(not plant geometry\)/);assert.equal(a.next.tw_parent_mount_detail,base.tw_parent_mount_detail);assert.equal(a.next.tw_operating_basis,base.tw_operating_basis);
  const changed=Object.keys(a.next).filter(k=>a.next[k]!==base[k]);assert.deepEqual(changed.sort(),["tw_parent_basis","tw_parent_od_m","tw_parent_wall_m"]);assert.deepEqual(run(method,a.next),run(method,base));assert.equal(a.evidence.length,2);assert.ok(a.evidence.every(e=>e.fieldUnit==="SI"&&e.state==="APPLIED"&&e.sources.length&&e.packSha256===pack.sha256));
 });
 await test(method+" source override and parent basis mismatch, fixed SI despite unrelated units",()=>{
  const a=previewTwParent(pack,method,base,row);assert.ok(readCatalogEvidence(a.evidence,{...a.next,units:"US"},method).every(e=>e.state==="APPLIED"&&e.fieldUnit==="SI"));
  const changed=readCatalogEvidence(a.evidence,{...a.next,tw_parent_wall_m:.007},method);assert.equal(changed.find(e=>e.field==="tw_parent_wall_m").state,"OVERRIDDEN");assert.equal(changed.find(e=>e.field==="tw_parent_od_m").state,"APPLIED");
  assert.ok(readCatalogEvidence(a.evidence,{...a.next,tw_parent_basis:"TEST different source"},method).every(e=>e.state==="OVERRIDDEN"));
  assert.throws(()=>readCatalogEvidence(a.evidence,a.next,"FIT"),/Invalid catalog field evidence/);
 });
 await test(method+" genuine context digest changes, provenance preserved in native case and named project replay (historical result not adopted)",async()=>{
  const a=previewTwParent(pack,method,base,row),before=await withDigest(project(method,base,run(method,base),"Calculated")),after=await withDigest({...project(method,a.next,run(method,a.next),"Calculated"),case_context:newCaseContext("TEST"),catalog_provenance:a.evidence});assert.notEqual(before.input_sha256,after.input_sha256);assert.deepEqual(before.result,after.result);
  const restored=readProject(JSON.stringify(after));assert.deepEqual(restored.catalogProvenance,a.evidence);assert.deepEqual(restored.inputs,a.next);assert.equal(restored.result,undefined);assert.match(resultCsv(after),/catalog_provenance/);
  const n=await appendRevision(newProject("TEST"),after,"TEST");const v=await validateProject(await portableProject(n));const rr=await readRevision(v.cases[0].revisions[0],after.case_context.id);assert.deepEqual(rr.draft.catalogProvenance,a.evidence);assert.equal(rr.draft.result,undefined);
 });
}
await test("Ineligible, private, conflicting, missing and tampered rows refused; stale preview blocked",async()=>{
 const base=profiles.TW.reference,p=previewTwParent(pack,"TW",base,row);
 assert.throws(()=>previewTwParent(pack,"TW",base,"NONE"),/eligible/);assert.throws(()=>previewTwParent({...pack,mode:"private"},"TW",base,row),/eligible/);
 assert.throws(()=>applyTwParent(pack,"TW",{...base,length_m:99},p),/stale/);assert.throws(()=>applyTwParent(pack,"TW",base,{...p,next:{...p.next,length_m:999}}),/mismatch/);
 const x=syntheticRows();x.rows.conflicts.push({conflict_id:'C',table_name:'pipe_schedules',record_key:row,field_name:'wall_m',source_id_1:'SYNTH-SOURCE',source_id_2:'SYNTH-SOURCE',disposition:'unresolved'});const conflict=await validateCatalog((await makePack(x)).zip.buffer);assert.throws(()=>previewTwParent(conflict,"TW",base,row),/eligible/);
});
console.log(JSON.stringify({passed:checks.length,checks,solverChanged:false,engineeringQualified:false,fixture:"synthetic only"},null,2));
