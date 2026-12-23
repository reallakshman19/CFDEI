import assert from 'node:assert/strict';
import {exampleCav,readCav,prepareCav,cavKey,makeCavReceipt,currentCav,evaluateT29} from '../src/workspace/cavitationNetwork.ts';
import {cavContext} from '../src/workspace/cavContext.ts';
import {previewSharedCav,applySharedCav} from '../src/workspace/cavSharedContext.ts';
import {readSharedCavBasis,releaseSharedCavBasis} from '../src/workspace/cavContextBasis.ts';
import {run} from '../src/engineering/runner.ts';
const checks=[],test=async(n,f)=>{await f();checks.push(n)},ctx={fluid:'declared test liquid',temperature:'300',source:'TEST explicit common operating state'};
const fixture=()=>{const d=exampleCav('TEST');return {...d,nodes:d.nodes.map(n=>({...n,confirmed:['valve','restriction'].includes(n.role)}))}};
await test('Context roles eligible from actual directed reach and support reference only; no defaults',()=>{
 const d=fixture(),v=cavContext(d,{kind:'node',id:'V'}).find(c=>c.id==='cav-role-restriction');assert.equal(v.patch.fl,'');assert.equal(v.patch.valveType,'');assert.equal(v.patch.flSource,'');assert.equal(v.patch.basis,'');assert.equal(v.patch.confirmed,false);
 assert.ok(!cavContext(d,{kind:'node',id:'R'}).some(x=>x.id==='cav-role-valve'));const support=cavContext(d,{kind:'attachment',id:'S3'}).find(c=>c.id==='cav-engagement-not-engaged');assert.equal(support.patch.basis,'');assert.equal(support.patch.engagement,'not-engaged');assert.deepEqual(cavContext(d,{kind:'edge',id:'U1'}),[]);
});
await test('Preview selected common fluid/T, device-specific pressures/Pv/FL/extent stay separate',()=>{
 const d=fixture(),key=cavKey(d),p=previewSharedCav(d,['V'],ctx),b=applySharedCav(d,p);assert.equal(cavKey(d),key);assert.deepEqual(d.graph,b.graph);assert.deepEqual(d.supports,b.supports);assert.deepEqual(d.edges,b.edges);assert.deepEqual(d.nodes.find(n=>n.id==='O'),b.nodes.find(n=>n.id==='O'));
 const a=d.nodes.find(n=>n.id==='V'),n=b.nodes.find(n=>n.id==='V');for(const k of ['p1','p2','local','localBasis','pv','fl','flSource','valveType','caseId','datum'])assert.equal(a[k],n[k]);assert.equal(n.confirmed,false);assert.equal(n.pvBasis,'');assert.equal(n.pvSource,'');assert.deepEqual(readSharedCavBasis(n).shared.previousPv,{basis:a.pvBasis,source:a.pvSource,value:a.pv});assert.throws(()=>prepareCav({...b,nodes:b.nodes.map(x=>x.id==='V'?{...x,confirmed:true}:x)},'V'),/Pv provenance/);assert.deepEqual(readCav(b),b);
});
await test('Independent exact worker and T2.9 candidate parity after reviewed same fluid/T',()=>{
 const d=fixture(),b=applySharedCav(d,previewSharedCav(d,['V','O'],ctx));
 for(const id of ['V','O']){const a=prepareCav(d,id),old=d.nodes.find(n=>n.id===id);const revised={...b,nodes:b.nodes.map(n=>n.id===id?{...n,pvBasis:'entered',pvSource:old.pvSource,confirmed:true}:n)},r=prepareCav(revised,id);assert.deepEqual(r.input,a.input);assert.deepEqual(r.workerValues,a.workerValues);assert.deepEqual(run('CAV_FLASH',r.workerValues),run('CAV_FLASH',a.workerValues));assert.deepEqual(evaluateT29(r.input),evaluateT29(a.input));assert.equal(r.property,null)}
});
await test('Existing global receipt invalidation preserved (even unselected device), old source not current',async()=>{
 const d=fixture(),request=prepareCav(d,'O'),r=await makeCavReceipt(d,request,run('CAV_FLASH',request.workerValues));assert.ok(currentCav(d,r,null));const b=applySharedCav(d,previewSharedCav(d,['V'],ctx));assert.ok(!currentCav(b,r,null));
});
await test('Release group source preserves historical context and demands independent Pv basis',()=>{
 const d=fixture(),b=applySharedCav(d,previewSharedCav(d,['V'],ctx)),n=b.nodes.find(n=>n.id==='V'),r=releaseSharedCavBasis(n);assert.equal(readSharedCavBasis(r).shared,null);assert.match(r.basis,/Historical shared fluid\/temperature \(not current\)/);assert.match(r.basis,/TEST explicit common operating state/);assert.equal(r.pvBasis,'');assert.equal(r.pvSource,'');assert.equal(r.confirmed,false);
});
await test('Strict mismatched tag, stale/tamper, selection and source bounds fail closed',()=>{
 const d=fixture(),p=previewSharedCav(d,['V'],ctx),b=p.next;assert.throws(()=>readCav({...b,nodes:b.nodes.map(n=>n.id==='V'?{...n,temperature:'301'}:n)}),/provenance mismatch/);assert.throws(()=>applySharedCav({...d,revision:d.revision+1},p),/stale/);assert.throws(()=>applySharedCav(d,{...p,next:{...b,nodes:b.nodes.map(n=>n.id==='O'?{...n,p1:'10'}:n)}}),/mismatch/);
 for(const ids of [[],['R'],['V','V']])assert.throws(()=>previewSharedCav(d,ids,ctx),/pressure-reducing/);assert.throws(()=>previewSharedCav(d,['V'],{...ctx,source:''}),/source/);assert.throws(()=>previewSharedCav(d,['V'],{...ctx,source:'x'.repeat(999)}),/text bound/);
});
console.log(JSON.stringify({passed:checks.length,checks,engineeringQualified:false,solverChanged:false},null,2));
