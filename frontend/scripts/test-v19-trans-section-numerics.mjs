import assert from 'node:assert/strict';
import {makePack} from './r14-synthetic-pack.mjs';
import {validateCatalog} from '../src/workspace/catalog.ts';
import {exampleTransient,readTransient,prepareReach,makeReachReceipt,currentReceipt,transKey,adoptTransientGraph,candidateInput} from '../src/workspace/transientReach.ts';
import {previewGraphEdit} from '../src/workspace/networkDocument.ts';
import {parseTransientSectionBasis,editTransientSectionBasis} from '../src/workspace/transientSectionBasis.ts';
import {previewTransientSection,applyTransientSection} from '../src/workspace/transientSectionCatalog.ts';
import {run} from '../src/engineering/runner.ts';
const pack=await validateCatalog((await makePack()).zip.buffer),row='SYNTH-SCH',ids=['U1','U2'],checks=[];
const test=async(n,f)=>{await f();checks.push(n)},near=(a,b,t=1e-9)=>assert.ok(Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' != '+b);
const fixture=(op='LIQUID_CLOSURE')=>{const a=exampleTransient('SYNTH-'+op,op);a.settings.confirmed=true;return a};
const review=d=>({...d,settings:{...d.settings,confirmed:true}}),apply=(d,g=ids)=>applyTransientSection(d,pack,previewTransientSection(d,pack,g,row)),calc=(d,m)=>{const request=prepareReach(d,m);return {request,result:run('TRANS',request.values)}};
await test('Selected nominal section group preserves direction/length/event/support/Sch40 and exact source',()=>{
 const a=fixture(),key=transKey(a),pr=previewTransientSection(a,pack,ids,row),b=applyTransientSection(a,pack,pr);
 assert.equal(transKey(a),key);assert.equal(b.settings.confirmed,false);assert.deepEqual(b.graph,a.graph);assert.deepEqual(b.supports,a.supports);assert.deepEqual(b.nodes,a.nodes);assert.deepEqual(b.settings,{...a.settings,confirmed:false});
 for(const e of b.edges){const old=a.edges.find(x=>x.id===e.id);if(!ids.includes(e.id)){assert.deepEqual(e,old);continue}assert.deepEqual([e.idM,e.odM,e.wallM,e.sch40M],['0.09','0.1','0.005',old.sch40M]);const {section,evidence}=parseTransientSectionBasis(e);assert.equal(section,old.basis);assert.equal(evidence.pack.sha256,pack.sha256);assert.equal(evidence.sources.length,1);assert.equal(evidence.fields.idM.refs[0][4],'OD minus twice wall');assert.ok(e.basis.length<=1000)}
 assert.deepEqual(readTransient(b),b);
});
await test('Manual equal section exact Worker parity, signed wave and arrival independent',()=>{
 for(const op of ['LIQUID_CLOSURE','LIQUID_OPENING']){const a=fixture(op),b=review(apply(a)),manual={...a,edges:a.edges.map(e=>ids.includes(e.id)?{...e,idM:'0.09',odM:'0.1',wallM:'0.005'}:e)};
 for(const m of ['fast_bound','reservoir_ramp'])assert.deepEqual(calc(b,m),calc(manual,m));
 const fast=calc(b,'fast_bound'),ramp=calc(b,'reservoir_ramp');near(fast.result.values.joukowsky_dp_pa,op.endsWith('CLOSURE')?1e6:-1e6);near(ramp.result.values.round_trip_s,.1);near(Math.abs(fast.result.values.fast_force_n),Math.PI*.09**2/4*1e6);assert.equal(fast.result.values.adjusted_lof,null);
 }
});
await test('Partial group, unknown reach, duplicate, private and missing source refused',()=>{
 const a=fixture();assert.throws(()=>prepareReach(review(apply(a,['U1'])),'fast_bound'),/unequal IDs/);
 for(const x of [[],['UNKNOWN'],['U1','U1']])assert.throws(()=>previewTransientSection(a,pack,x,row),/reach IDs/);
 assert.throws(()=>previewTransientSection(a,{...pack,mode:'private'},ids,row),/eligible/);
 assert.throws(()=>previewTransientSection(a,{...pack,tables:{...pack.tables,sources:[]}},ids,row),/Missing eligible/);
});
await test('Stale and tampered preview rejected, layout-only retained',()=>{
 const a=fixture(),p=previewTransientSection(a,pack,ids,row);assert.throws(()=>applyTransientSection({...a,revision:a.revision+1},pack,p),/stale/);
 assert.throws(()=>applyTransientSection(a,pack,{...p,next:{...p.next,settings:{...p.next.settings,rho:'1100'}}}),/mismatch/);
 const moved=adoptTransientGraph(a,previewGraphEdit(a.graph,{kind:'move-node',id:'V',position:{x:410,y:190}}).next);assert.equal(transKey(a),transKey(moved));assert.deepEqual(applyTransientSection(moved,pack,p).graph,moved.graph);
});
await test('Individual override preserves other source and requires physical consistency',()=>{
 const a=review(apply(fixture())),e=a.edges[0],q=parseTransientSectionBasis(e);
 assert.throws(()=>editTransientSectionBasis(e,{...e,wallM:'0.006',basis:q.section},''),/source text/);
 const changed=editTransientSectionBasis(e,{...e,wallM:'0.006',basis:q.section},'Measured manual wall');const source=parseTransientSectionBasis(changed).evidence;assert.equal(source.fields.wallM.kind,'manual');assert.deepEqual(source.fields.idM,q.evidence.fields.idM);assert.deepEqual(source.fields.odM,q.evidence.fields.odM);
 const b={...a,edges:a.edges.map(x=>x.id===e.id?changed:x)};assert.throws(()=>prepareReach(b,'fast_bound'),/inconsistent/);
 const coherent=editTransientSectionBasis(changed,{...changed,odM:'0.102',basis:q.section},'Measured manual OD');const c={...b,edges:b.edges.map(x=>x.id===e.id?coherent:x)};assert.equal(calc(c,'fast_bound').result.values.joukowsky_dp_pa,1e6);assert.equal(parseTransientSectionBasis(coherent).evidence.fields.idM.kind,'catalog');
 assert.throws(()=>readTransient({...c,edges:c.edges.map(x=>x.id===e.id?{...x,idM:'0.091'}:x)}),/provenance mismatch/);
});
await test('Candidate Sch40 explicitly separate, pump/complex and qualification holds',()=>{
 const a=review(apply(fixture()));assert.equal(candidateInput(a).sch40,.01);assert.throws(()=>candidateInput({...a,settings:{...a.settings,pump:'downstream-pump'}}),/Pump/);
 const b=exampleTransient('COMPLEX','LIQUID_CLOSURE',true);assert.throws(()=>prepareReach(review(apply(b,ids)),'fast_bound'),/Intermediate branch/);
});
await test('Strict import and exact previous receipt stale, overlength refuses without truncation',async()=>{
 const a=fixture(),x=calc(a,'fast_bound'),r=await makeReachReceipt(a,x.request,x.result),b=apply(a);assert.ok(!currentReceipt(b,r));assert.equal(readTransient(review(b),true).settings.confirmed,false);
 assert.throws(()=>previewTransientSection({...a,edges:a.edges.map(e=>e.id==='U1'?{...e,basis:'x'.repeat(999)}:e)},pack,ids,row),/source bound/);
 const e=b.edges[0],bad=e.basis.replace('REDISTRIBUTABLE_VERIFIED','PRIVATE');assert.throws(()=>readTransient({...b,edges:b.edges.map(x=>x.id===e.id?{...e,basis:bad}:x)}),/rights/);
});
console.log(JSON.stringify({passed:checks.length,checks,fixture:'synthetic only',engineeringQualified:false,solverChanged:false},null,2));
