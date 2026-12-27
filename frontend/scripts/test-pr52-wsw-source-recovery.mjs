// Run with the owner's locally decoded UXML graph and original UXML paths.
// The private source and derived graph are deliberately not included in the repository.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {normalizeGraph} from '../src/engineering/uxml/model.ts';
import {buildSourceSpatialTopology,scopeTopologyToGroup} from '../src/workspace/sourceSpatialTopology.ts';
import {recoverCiiRigidTopology} from '../src/workspace/sourceTopologyRepairReview.ts';

const [graphPath,uxmlPath]=process.argv.slice(2);
if(!graphPath||!uxmlPath)throw Error('Usage: node --experimental-strip-types test-pr52-wsw-source-recovery.mjs <decoded-graph.json> <original.uxml>');
const digest=b=>createHash('sha256').update(b).digest('hex');
const original=await readFile(uxmlPath),fixture=JSON.parse(await readFile(graphPath,'utf8'));
const source=fixture._audit_source;delete fixture._audit_source;
assert.equal(digest(original),'50d85b731c912ab94b0acc2548c6d942123509719c91d1e2974aac00d6c1c14b');
assert.equal(source.sha256,digest(original));
const g=normalizeGraph(fixture,source,'wsw-source-falsifiers'),before=JSON.stringify(g);
const base=buildSourceSpatialTopology(g),t=recoverCiiRigidTopology(g);
const rigid=g.segments.filter(s=>s.kind==='RIGID_AXIS');
assert.equal(rigid.length,59);assert.equal(t.edges.filter(e=>e.kind==='RIGID_AXIS').length,59);
assert.equal(t.edges.length,104);assert.equal(base.edges.length,45);
assert.equal(t.nodes.length,107);assert.equal(t.groups.length,3);
for(const e of t.edges.filter(e=>e.kind==='RIGID_AXIS')){
 const s=rigid.find(s=>s.id===e.segmentId),c=g.components.find(c=>c.id===e.componentId);
 assert.equal(s.componentId,c.id);assert.equal(c.raw.rawAttributes['CII-ELEMENT-TYPE'],'RIGID');
 assert.equal(e.structural,'fitting-review');assert.ok(!Object.hasOwn(e,'massKg'));
 const a=g.anchors.find(a=>a.id===s.startAnchorId),b=g.anchors.find(a=>a.id===s.endAnchorId);
 assert.deepEqual(t.nodes.find(n=>n.id===e.from).pointMm,a.pointMm);
 assert.deepEqual(t.nodes.find(n=>n.id===e.to).pointMm,b.pointMm);
}
console.log('PASS 1: 59 explicit rigid records preserve endpoint XYZ and remain geometry-only');
const warnings=t.issues.filter(x=>x.startsWith('Unresolved support '));
assert.equal(warnings.length,2);assert.ok(warnings.some(x=>x.includes('CII-10:SUPPORT')));assert.ok(warnings.some(x=>x.includes('CII-859:SUPPORT')));
const unqualified=t.nodes.flatMap(n=>n.sourceSupports.filter(s=>!s.host));
assert.equal(unqualified.length,2);assert.ok(unqualified.every(s=>!s.host));
console.log('PASS 2: two rigid endpoint associations stay unqualified and warned');
for(let i=0;i<t.groups.length;i++){
 const scoped=scopeTopologyToGroup(t,i);
 for(const warning of warnings)assert.ok(scoped.issues.includes(warning));
 for(const owner of scoped.issueOwners??[])assert.ok(scoped.issues.includes(owner.message));
}
console.log('PASS: every scoped group retains both globally unqualified support warnings');
const parents=new Map(g.anchors.map(a=>[a.id,a.id])),find=id=>{while(parents.get(id)!==id)id=parents.get(id);return id};
const anchors=new Map(g.anchors.map(a=>[a.id,a])),ports=new Map(g.ports.map(p=>[p.id,p]));
for(const p of g.ports){const q=ports.get(p.connectsTo),a=anchors.get(p.anchorId),b=q&&anchors.get(q.anchorId);if(q?.connectsTo===p.id&&a&&b&&Math.hypot(a.pointMm.x-b.pointMm.x,a.pointMm.y-b.pointMm.y,a.pointMm.z-b.pointMm.z)<=1e-5)parents.set(find(a.id),find(b.id));}
for(const n of t.nodes)assert.ok(new Set(n.anchors.map(find)).size<=1);
assert.equal(t.repairs.length,0);
console.log('PASS 3: node unions require reciprocal source links and no automatic repair');
const first=rigid[0],negative=(name,mutate)=>{const q=structuredClone(g),s=q.segments.find(s=>s.id===first.id),c=q.components.find(c=>c.id===s.componentId);mutate(q,s,c);const out=recoverCiiRigidTopology(q);assert.ok(!out.edges.some(e=>e.segmentId===s.id),name);assert.ok(out.issues.some(x=>x==='Unsupported source component UNKNOWN '+c.id),name+' warning');console.log('PASS '+name)};
negative('4: wrong declared component anchor membership is warned',(q,s,c)=>{c.anchorIds=c.anchorIds.filter(id=>id!==s.startAnchorId)});
negative('5: mismatched segment and anchor coordinates are warned',(q,s)=>{s.startMm={...s.startMm,x:s.startMm.x+1}});
negative('6: non-exact anchor provenance is warned',(q,s)=>{q.anchors.find(a=>a.id===s.startAnchorId).raw.confidence='INFERRED'});
negative('7: non-rigid source element is warned',(q,s,c)=>{c.raw.rawAttributes['CII-ELEMENT-TYPE']='PIPE'});
negative('8: duplicate rigid axes for one source component are warned',(q,s,c)=>{q.segments.push({...structuredClone(s),id:s.id+':duplicate'});c.segmentIds.push(s.id+':duplicate')});
negative('9: zero-length source endpoints are warned',(q,s)=>{const a=q.anchors.find(a=>a.id===s.startAnchorId),b=q.anchors.find(a=>a.id===s.endAnchorId);b.pointMm={...a.pointMm};s.endMm={...a.pointMm}});
const ambiguous=structuredClone(g),support=ambiguous.supports.find(s=>s.id==='CII-10:SUPPORT');
support.hostCandidates.push({...structuredClone(support.hostCandidates[0]),segmentId:'competing-source-segment'});
const ambiguousTopology=recoverCiiRigidTopology(ambiguous);
assert.ok(ambiguousTopology.issues.some(x=>x.includes('Unresolved support CII-10:SUPPORT')));
assert.ok(!ambiguousTopology.nodes.some(n=>n.sourceSupports.some(s=>s.supportId===support.id)));
console.log('PASS 10: competing explicit support hosts remain unresolved');
const displaced=structuredClone(g),displacedSupport=displaced.supports.find(s=>s.id==='CII-10:SUPPORT');
displacedSupport.pointMm={...displacedSupport.pointMm,x:displacedSupport.pointMm.x+1};
const displacedTopology=recoverCiiRigidTopology(displaced);
assert.ok(displacedTopology.issues.some(x=>x.includes('Unresolved support CII-10:SUPPORT')));
assert.ok(!displacedTopology.nodes.some(n=>n.sourceSupports.some(s=>s.supportId===displacedSupport.id)));
console.log('PASS 11: mismatched support endpoint coordinates are not attached');
assert.equal(JSON.stringify(g),before);assert.equal(digest(await readFile(uxmlPath)),digest(original));
console.log('PASS general 1: source graph and original UXML bytes remain unchanged');
const ids=new Set(t.nodes.map(n=>n.id));assert.equal(ids.size,t.nodes.length);
for(const e of t.edges)assert.ok(ids.has(e.from)&&ids.has(e.to)&&e.from!==e.to);
console.log('PASS general 2: node identifiers are unique and all edges resolve');
