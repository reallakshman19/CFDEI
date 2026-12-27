import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {blankSourceCase,reviewSourceCase,sourceCaseChecks,coherenceGroupWarnings} from '../src/workspace/excitationSources.ts';
import {newSourceDraft,editableMechExample,sourceDraftForReview,encodeSourceDraft,decodeSourceWorkspace,encodeSourceWorkspace,parseSourceImport,duplicateSourceMetadata,addHistoricalReceipt} from '../src/workspace/excitationSourceDraft.ts';
import {canonicalBinding} from '../src/workspace/sourceBindingDigest.ts';
import {exampleDynamicMatrix,makeDynamicReceipt} from '../src/workspace/dynamicMatrixCase.ts';
import {validateDynamicArchive} from '../src/workspace/referenceDiagnosticArchive.ts';
import {solveDynamic} from '../src/engineering/dynamicResponse.ts';
const checks=[],pass=(name,fn)=>{fn();checks.push(name)},draft=editableMechExample(),c={...draft,reviewed:true,coherenceReviewed:true},r=reviewSourceCase(c);
pass('Independent 500 N + 500 N at 60 degrees yields 500 sqrt(3), phase 30 degrees, 25 Hz/1500 RPM crossing',()=>{
 assert.ok(Math.abs(r.coherentSums[0].amplitude-500*Math.sqrt(3))<1e-9);assert.ok(Math.abs(r.coherentSums[0].phaseDeg-30)<1e-10);
 assert.equal(r.orders[0].frequencyHz,25);assert.equal(r.crossings[0].crossingRpm,1500);assert.equal(r.status,'REVIEW_ONLY');
});
pass('Axis mismatch does not sum; distinct reasons include direction, location, order and quantity',()=>{
 for(const [key,v,reason] of [['axis','global +Z','direction'],['order','2','order'],['location','N2','location'],['quantity','base_displacement_m','quantity']]){
  const q={...c,phasors:[c.phasors[0],{...c.phasors[1],[key]:v}]};const x=reviewSourceCase(q);
  assert.equal(x.coherentSums.length,0);assert.equal(x.coherenceWarnings.length,1);assert.match(x.coherenceWarnings[0],new RegExp(reason));assert.deepEqual(coherenceGroupWarnings(q),x.coherenceWarnings);
 }
});
pass('Three-row group partitions only matching subset; warning does not imply all summation refused',()=>{
 const q={...c,phasors:[...c.phasors,{...c.phasors[1],id:'F3',axis:'global +Z'}]};const x=reviewSourceCase(q);
 assert.equal(x.coherentSums.length,1);assert.deepEqual(x.coherentSums[0].rowIds,['F1','F2']);assert.match(x.coherenceWarnings[0],/matching subsets/);
});
pass('Readiness returns multiple required fields, explicit review, missing phase, inverted RPM exact reason',()=>{
 const q=blankSourceCase('MECH');const issues=sourceCaseChecks(q);assert.ok(issues.length>=15);assert.ok(issues.some(x=>/Phase is unknown/.test(x)));assert.ok(issues.some(x=>/Review the source case/.test(x)));
 const bad={...c,minRpm:'1800',maxRpm:'1200'};assert.match(sourceCaseChecks(bad).join('\n'),/Minimum RPM \(1800\) exceeds Maximum RPM \(1200\)/);assert.throws(()=>reviewSourceCase(bad),/Minimum RPM \(1800\) exceeds Maximum RPM \(1200\)/);
 assert.deepEqual(sourceCaseChecks(c),[]);
});
pass('Auto ID does not supply engineering values; duplicate metadata keeps uniqueness and clears amplitude/phase',()=>{
 const n=newSourceDraft('MECH');assert.match(n.caseId,/^MECH-SRC-/);assert.notEqual(newSourceDraft('MECH').caseId,n.caseId);assert.equal(n.rpm,'');assert.equal(n.equipment,'');
 const q={...c,phasors:[...c.phasors,{...c.phasors[0],id:'F1-2'}]},d=duplicateSourceMetadata(q,0);assert.equal(d.id,'F1-3');assert.equal(d.amplitude,'');assert.equal(d.phaseDeg,'');for(const k of ['quantity','order','location','axis','coherence','evidence'])assert.equal(d[k],c.phasors[0][k]);
});
pass('Saved draft roundtrip clears all active reviews, keeps exact receipt snapshots and source digest',()=>{
 const serialized=encodeSourceWorkspace(c,[r]),out=decodeSourceWorkspace(serialized,'MECH');assert.deepEqual(out.draft,sourceDraftForReview(c));assert.deepEqual(out.inventory,[r]);assert.equal(r.sourceDigest,createHash('sha256').update(canonicalBinding(r.source)).digest('hex'));
 assert.equal(out.draft.reviewed,false);assert.equal(out.draft.coherenceReviewed,false);assert.equal(out.inventory[0].source.reviewed,true);
});
pass('Historical same-case revisions retained by exact digest; identical digest not duplicated',()=>{
 const changed=reviewSourceCase({...c,phasors:[{...c.phasors[0],amplitude:'600'},c.phasors[1]]});const inventory=addHistoricalReceipt([r],changed);assert.equal(inventory.length,2);assert.equal(addHistoricalReceipt(inventory,r).length,2);assert.notEqual(r.sourceDigest,changed.sourceDigest);assert.equal(r.source.caseId,changed.source.caseId);
});
pass('Imported receipt accepts exact source identity only and always reopens unreviewed; no claimed output adoption',()=>{
 const p=parseSourceImport({...r,coherentSums:[{amplitude:999}]},'MECH');assert.deepEqual(p.source,sourceDraftForReview(c));assert.ok(!Object.hasOwn(p,'coherentSums'));assert.throws(()=>parseSourceImport({...r,sourceDigest:'0'.repeat(64)},'MECH'),/digest/);
 assert.throws(()=>parseSourceImport(r,'REC'),/different mechanism/);assert.deepEqual(parseSourceImport(encodeSourceDraft(c),'MECH').source,sourceDraftForReview(c));
});
pass('Malformed persisted receipt with altered result or digest is rejected; workspace and rows bounded',()=>{
 const x=JSON.parse(encodeSourceWorkspace(c,[r]));x.inventory[0].coherentSums[0].amplitude=999;assert.throws(()=>decodeSourceWorkspace(JSON.stringify(x),'MECH'),/historical/);
 assert.throws(()=>decodeSourceWorkspace(encodeSourceWorkspace(c,[r,r]),'MECH'),/duplicate/);
 assert.throws(()=>parseSourceImport({...encodeSourceDraft(c),source:{...c,phasors:Array(101).fill(c.phasors[0])}},'MECH'),/oversized/);
});
const q=exampleDynamicMatrix('static'),dr=await makeDynamicReceipt(q,solveDynamic(q));const archived=await validateDynamicArchive(JSON.stringify([dr]));assert.equal(JSON.stringify(archived),JSON.stringify([dr]));await assert.rejects(()=>validateDynamicArchive(JSON.stringify([{...dr,outputSha256:'0'.repeat(64)}])),/checksum/);assert.equal(dr.engineeringQualified,false);checks.push('R09 live diagnostic receipt archive verifies exact input/output digests and refuses changed checksum; no engineering transfer');
console.log(JSON.stringify({passed:checks.length,checks,engineeringQualified:false},null,2));
