import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {blankAuthorDraft,blankAuthorComponent,addAuthorNode,addAuthorProfile,addAuthorComponent,authoredExport} from '../src/engineering/uxml/pipingAuthoring.ts';
import {fullSharedPipingGraph,sharedFivSourceBinding} from '../src/workspace/sharedPipingGraph.ts';
import {bindingSha256,canonicalBinding} from '../src/workspace/sourceBindingDigest.ts';
import {prepareSharedFiv,reviewSharedFivDeclaration,currentSharedFivReceipt,blankFivDeclaration} from '../src/workspace/sharedFiv.ts';
import {sharedFivRows} from '../src/workspace/sharedFivInventory.ts';
import {networkEngineeringKey,readNetworkDocument,previewGraphEdit,startGraphHistory,commitGraphPreview,undoGraph,redoGraph} from '../src/workspace/networkDocument.ts';
import {reconcile,makeReport} from '../src/workspace/resultInventory.ts';
import {fit} from '../src/engineering/fit.ts';
const sha=s=>createHash('sha256').update(s).digest('hex'),checks=[],pass=(name)=>checks.push(name);
for(const s of ['', 'abc','µ😀', 'a'.repeat(55),'a'.repeat(56),'a'.repeat(64),'a'.repeat(1000000)])assert.equal(bindingSha256(s),sha(s));
assert.equal(canonicalBinding({z:3,a:{y:2,x:1}}),canonicalBinding({a:{x:1,y:2},z:3}));pass('Synchronous identity SHA256 matches independent Node crypto, ASCII/Unicode/block boundary/long vector');
let draft=addAuthorProfile({...blankAuthorDraft(),name:'FIV independent source',basis:'Synthetic independent exact equal-length pipes'},{id:'P6',description:'Explicit nominal section',material:'A106-B',temperatureC:20,pressureKPa:100,metalDensity:7850,fluidDensity:0,insulationMm:0,insulationDensity:0,corrosionMm:0,nominalBoreMm:150,odMm:168.3,wallMm:7.11});
for(const [id,x,y] of [['A',0,0],['B',5000,0],['C',10000,0],['D',0,5000],['E',5000,5000]])draft=addAuthorNode(draft,{id,x,y,z:0});
for(const [id,from,to] of [['P1','A','B'],['P2','B','C'],['P3','D','E']])draft=addAuthorComponent(draft,{...blankAuthorComponent('PIPE'),id,line:'L',profileId:'P6',from,to});
const exported=authoredExport(draft),g={...exported.geometry,source:{...exported.geometry.source,sha256:sha(exported.xml)}},m=fullSharedPipingGraph(g,'D'),graph=m.graph,reach=m.reaches.find(r=>r.componentId==='P1'),edge=graph.edges.find(e=>e.id===reach.id),binding=sharedFivSourceBinding(reach);
const base={...blankFivDeclaration(),phase:'liquid',density:'800',velocity:'10',span:'2',basis:'Hypothetical explicitly reviewed span, no support-to-support assumption'};
const review=(graph,edge,reach,decl=base)=>reviewSharedFivDeclaration(graph,edge,reach,decl),decl=review(graph,edge,reach),q=prepareSharedFiv(graph,edge,reach,decl),result=fit(q.inputs);
assert.equal(result.values.governing_lof,2.1832632874182893);assert.equal(binding.sourceSha256,g.source.sha256);assert.equal(binding.sourceFile,g.source.fileName);assert.equal(binding.sourceRevision,g.revision);assert.equal(binding.componentId,'P1');assert.equal(binding.endpoints[0].stationMm,0);assert.equal(binding.endpoints[1].stationMm,5000);assert.equal(binding.lengthM,5);assert.equal(binding.geometrySha256,m.geometrySha256);assert.match(binding.groupSha256,/^[0-9a-f]{64}$/);assert.ok(binding.sourceRef.revision.endsWith(binding.bindingSha256));assert.ok(Object.isFrozen(binding)&&Object.isFrozen(binding.endpoints[0].pointMm)&&Object.isFrozen(reach));
const baseBinding={...binding,sourceRef:{sha256:binding.sourceRef.sha256,locator:binding.sourceRef.locator,revision:String(binding.sourceRevision)}};delete baseBinding.bindingSha256;assert.equal(binding.bindingSha256,sha(canonicalBinding(baseBinding)));
const receipt={schema:'CFDEI-shared-fiv-screen/2',documentId:graph.documentId,engineeringRevision:graph.engineeringRevision,sourceSha256:binding.sourceSha256,edgeId:edge.id,sourceBinding:binding,graphSha256:q.graphSha256,flowReviewKey:q.flowReviewKey,inputSha256:sha(q.canonicalInput),canonicalInput:q.canonicalInput,inputs:q.inputs,result,engineeringQualified:false,scope:'Selected hypothetical review only'};
assert.ok(currentSharedFivReceipt(graph,edge,reach,receipt));pass('FIT-01 frozen LOF exact and source file/revision/segment/3D endpoints/stations/section/group/repair digest bound; receipt canonical SHA verified');
const fail=(g,e,r=reach,d=decl,pattern=/unchanged exact/)=>assert.throws(()=>prepareSharedFiv(g,e,r,d),pattern);
const mutate=(f)=>{const z=structuredClone(graph);f(z);return [z,z.edges.find(e=>e.id===edge.id)]};
let [wrong,e]=mutate(z=>{const q=z.edges.find(x=>x.id===edge.id);q.source.sha256='b'.repeat(64);q.source.locator='Component unrelated';q.from=z.nodes.find(n=>!([q.from,q.to].includes(n.id))).id;});fail(wrong,e);fail(wrong,e,{...reach,basis:'fixture'});pass('FIV-01 original same-ID/same-length unrelated SHA/locator/endpoints refused, including constructed reach');
for(const f of [
 z=>{z.edges.find(e=>e.id===edge.id).source.revision='999'},
 z=>{z.edges.find(e=>e.id===edge.id).source.locator='Component other'},
 z=>{z.edges.find(e=>e.id===edge.id).source.revision='0; binding SHA256 '+'1'.repeat(64)},
 z=>{z.edges.find(e=>e.id===edge.id).lengthM+=1e-10},
 z=>{z.nodes.find(n=>n.id===edge.from).source=undefined},
 z=>{z.nodes.find(n=>n.id===edge.to).source.revision='0; binding SHA256 '+'1'.repeat(64)},
 z=>{z.edges.find(e=>e.id===edge.id).from=z.nodes.find(n=>![edge.from,edge.to].includes(n.id)).id},
 z=>{z.documentId='another-doc'},
 z=>{z.edges.push({...edge})},
 z=>{z.nodes.push({...z.nodes.find(n=>n.id===edge.from)})}
 ]){const [a,b]=mutate(f);fail(a,b);assert.equal(currentSharedFivReceipt(a,b,reach,receipt),false);}
fail(graph,{...edge,label:'Detached argument'});pass('Exact locator, revision, digest, positive unchanged length, endpoint source identity, document and graph-member cardinality enforced');
for(const patch of [{odM:'0.2'},{wallM:'.009'},{material:'SS'},{}]){fail(graph,edge,{...reach,...patch});}
assert.throws(()=>{reach.odM='.2'},TypeError);assert.throws(()=>{binding.endpoints[0].pointMm.x=10},TypeError);
for(const patch of [g=>{g.source.sha256='b'.repeat(64)},g=>{g.source.fileName='Other.uxml'},g=>{g.revision++},g=>{g.changes.push('reviewed topology repair')},g=>{g.components.find(c=>c.id==='P1').section.odMm+=1},g=>{g.components.find(c=>c.id==='P1').section.wallMm+=1},g=>{g.components.find(c=>c.id==='P1').raw.rawAttributes.MATERIAL='SS'}]){
 const altered=structuredClone(g);patch(altered);const other=fullSharedPipingGraph(altered,'D'),rr=other.reaches.find(r=>r.id===reach.id);fail(graph,edge,rr);assert.notEqual(other.geometrySha256,m.geometrySha256);
}
const other=fullSharedPipingGraph(g,'another-doc');fail(graph,edge,other.reaches.find(r=>r.id===reach.id));pass('Copied/tampered OD, wall, material, geometry revision, repairs, filename, SHA and foreign adoption rejected; immutable adapter only');
let h=startGraphHistory(graph),commit=edit=>{h=commitGraphPreview(h,previewGraphEdit(h.document,edit));return h.document};
let next=commit({kind:'move-node',id:edge.from,position:{x:321,y:654}}),ne=next.edges.find(e=>e.id===edge.id);assert.equal(networkEngineeringKey(next),networkEngineeringKey(graph));assert.equal(prepareSharedFiv(next,ne,reach,decl).canonicalInput,q.canonicalInput);assert.ok(currentSharedFivReceipt(next,ne,reach,receipt));
next=commit({kind:'reverse-edge',id:edge.id});ne=next.edges.find(e=>e.id===edge.id);fail(next,ne,reach,decl,/review/);assert.ok(!currentSharedFivReceipt(next,ne,reach,receipt));assert.equal(fit(prepareSharedFiv(next,ne,reach,review(next,ne,reach)).inputs).values.governing_lof,result.values.governing_lof);
h=undoGraph(h);next=h.document;ne=next.edges.find(e=>e.id===edge.id);fail(next,ne,reach,decl,/review/);assert.ok(!currentSharedFivReceipt(next,ne,reach,receipt));h=redoGraph(h);assert.ok(!currentSharedFivReceipt(h.document,h.document.edges.find(e=>e.id===edge.id),reach,receipt));pass('Viewport movement retains verified evidence; reverse only with fresh orientation-bound flow review; engineering undo/redo never resurrects');
next=commit({kind:'delete',selection:{kind:'edge',id:edge.id}});fail(next,edge);
next=commit({kind:'add-edge',edge:{id:edge.id,label:'recreated equal length',from:edge.from,to:edge.to,lengthM:edge.lengthM}});ne=next.edges.find(e=>e.id===edge.id);fail(next,ne);
h=startGraphHistory(graph);next=commit({kind:'split-edge',id:edge.id,stationM:2,nodeId:'S',firstId:'S1',secondId:'S2'});for(const e of next.edges.filter(e=>['S1','S2'].includes(e.id)))fail(next,e);
h=undoGraph(h);ne=h.document.edges.find(e=>e.id===edge.id);fail(h.document,ne,reach,decl,/review/);assert.ok(!currentSharedFivReceipt(h.document,ne,reach,receipt));
const isolated=readNetworkDocument({...graph,engineeringRevision:1,nodes:graph.nodes.filter(n=>n.id!==graph.edges.at(-1).to),edges:graph.edges.slice(0,-1)});fail(isolated,isolated.edges.find(e=>e.id===edge.id),reach,decl);assert.throws(()=>review(isolated,isolated.edges.find(e=>e.id===edge.id),reach),/unchanged exact/);assert.ok(!currentSharedFivReceipt(isolated,isolated.edges.find(e=>e.id===edge.id),reach,receipt));pass('Delete/recreate and split do not create immutable source; undo and changed group/coverage invalidate review');
fail(graph,edge,reach,{...decl,velocity:'9'},/review/);fail(graph,edge,reach,review(graph,edge,reach,{...base,span:'5.001'}),/exceeds/);fail(graph,edge,reach,review(graph,edge,reach,{...base,span:'0'}),/unsupported/);pass('Review bound to declared flow and hypothetical span; changed inputs and out-of-interval span refused');
for(const patch of [{sourceSha256:'b'.repeat(64)},{sourceBinding:structuredClone({...binding,material:'SS'})},{inputSha256:'a'.repeat(64)},{graphSha256:'a'.repeat(64)},{schema:'CFDEI-shared-fiv-screen/1'},{inputs:{...q.inputs,wall_m:.01}}])assert.equal(currentSharedFivReceipt(graph,edge,reach,{...receipt,...patch}),false);
const bundle=sharedFivRows(graph,m.reaches,edge.id,receipt,true,false),current=bundle.rows.find(r=>r.objectId===edge.id);assert.equal(current.status,'CURRENT');assert.equal(current.raw.sourceBinding.bindingSha256,binding.bindingSha256);assert.ok(bundle.rows.filter(r=>r.objectId!==edge.id).every(r=>r.status==='UNASSESSED'&&r.raw===null));const report=await makeReport([bundle],[current],'SELECTED',[]);assert.equal(report.payload.rows[0].status,'CURRENT');assert.equal(report.payload.aggregateLof,null);
const detached=sharedFivRows(graph,m.reaches,edge.id,receipt,false,false);assert.ok(detached.rows.every(r=>r.status==='UNASSESSED'&&r.raw===null));const stale=reconcile(bundle,detached).rows.find(r=>r.objectId===edge.id);assert.equal(stale.status,'STALE');assert.equal(stale.receiptStatus,'HISTORICAL');assert.ok(sharedFivRows(graph,m.reaches,edge.id,receipt,true,true).rows.every(r=>r.status==='UNASSESSED'));pass('Inventory/export exact current binding; wrong source or pending edit unassessed, prior raw history explicitly STALE');
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r05-fiv-binding');await mkdir(out,{recursive:true});await writeFile(join(out,'source.uxml'),exported.xml);await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2));const resultReport={passed:checks.length,checks,sourceSha256:binding.sourceSha256,geometrySha256:binding.geometrySha256,sourceBindingSha256:binding.bindingSha256,lof:result.values.governing_lof,engineeringQualified:false};await writeFile(join(out,'numerics.json'),JSON.stringify(resultReport,null,2));console.log(JSON.stringify(resultReport,null,2));
