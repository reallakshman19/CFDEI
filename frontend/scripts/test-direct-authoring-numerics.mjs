import assert from 'node:assert/strict';
import {blankAuthorDraft,authoredExport,validateAuthorDraft} from '../src/engineering/uxml/pipingAuthoring.ts';
import {directProfile,directRoute,directSupport,directInline,directEditPipeLength,directMoveSupport,emptyDirectDefaults} from '../src/engineering/uxml/directAuthoring.ts';
import {createAuthorStore,saveDirectDefaults,readDirectDefaults} from '../src/engineering/uxml/directAuthoringStore.ts';
const s=createAuthorStore(),start=s.getState().draft;
let d={...blankAuthorDraft(),name:'Direct route',basis:'Synthetic geometry only'};
let r=directProfile(d,{nps:'3',schedule:'',od:88.9,wall:5.49,bore:80,rating:'150',facing:'RF',description:'Synthetic dimensional witness'});d=r.draft;
const defaults={...emptyDirectDefaults(),line:'L1',profileId:r.profileId,elbowRadius:'114.3',supportPreset:'REST+GUIDE'};
d=directRoute(d,defaults,[{x:0,y:0,z:0},{x:1000,y:0,z:0},{x:1000,y:1000,z:0}]);assert.equal(d.nodes.length,3);assert.equal(d.components.length,3);assert.equal(d.components.find(x=>x.kind==='ELBOW').angleDeg,90);
assert.throws(()=>directRoute(d,defaults,[{x:0,y:0,z:0},{x:500,y:0,z:0}]),/Coincident/);
const node=d.nodes.find(x=>x.x===1000&&x.y===1000),base=d;d=directRoute(d,defaults,[{...node,nodeId:node.id},{x:1000,y:1000,z:1000}]);assert.equal(d.nodes.length,4);assert.equal(d.components.filter(x=>x.kind==='ELBOW').length,2);
d=directSupport(d,'E1',800,'REST+GUIDE').draft;assert.equal(d.supports[0].rows.length,2);
assert.throws(()=>directInline(d,'E1',800,{kind:'RIGID',length:100,mass:2}),/support conflicts/);
r=directInline(d,'E1',300,{kind:'RIGID',length:100,mass:2});d=r.draft;assert.equal(d.components.find(x=>x.id===r.id).dryMassKg,2);const support=d.supports[0];assert.equal(support.stationMm,450);assert.notEqual(support.hostPipeId,'E1');d=directMoveSupport(d,support.id,300);assert.equal(d.supports[0].stationMm,300);
assert.throws(()=>directEditPipeLength(d,support.hostPipeId,500),/Hosted support/);
validateAuthorDraft(d,true);const out=authoredExport(d,true);assert.equal(out.geometry.graph.adapter.geometryOnly,true);
assert.ok(out.geometry.graph.components.every(c=>!c.rawAttributes||c.rawAttributes['CFDEI-OPERATING-METADATA-UNKNOWN']===true||c.type==='SUPPORT'));
assert.ok(out.geometry.graph.components.every(c=>!c.rawAttributes||!('TEMPERATURE-1' in c.rawAttributes)));
assert.throws(()=>authoredExport(d),/geometry-only/);
s.getState().commit(base,start);s.getState().commit(d,base);assert.throws(()=>s.getState().commit(base,start),/changed/);s.getState().select({kind:'component',id:'E1'});assert.equal(s.getState().selection.id,'E1');s.getState().undo();assert.equal(s.getState().draft,base);s.getState().redo();assert.equal(s.getState().draft,d);
const map=new Map();const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};saveDirectDefaults(storage,'A',defaults);assert.deepEqual(readDirectDefaults(storage,'A'),defaults);assert.equal(readDirectDefaults(storage,'B'),null);
console.log(JSON.stringify({passed:10,checks:['exact multi-segment route','shared port identities','3D continuation and automatic visual elbows','atomic support preset','split collision refusal','exact support station transport','support edit bounds','geometry-only unknown operating omitted','Zustand commit undo redo stale guard','project scoped defaults'],engineeringQualified:false},null,2));

import {previewPipeRoute} from '../src/engineering/uxml/cadAuthoring.ts';
import {addAuthorNode,addAuthorComponent,addAuthorSupportRow,blankAuthorComponent} from '../src/engineering/uxml/pipingAuthoring.ts';
import {interpolate} from '../src/engineering/uxml/model.ts';
for(const reversed of [false,true]){
 let x={...blankAuthorDraft(),name:'Tangent transport',basis:'Geometry-only exact station'};
 x=directProfile(x,{nps:'3',schedule:'',od:88.9,wall:5.49,bore:80,rating:'',facing:'',description:'Synthetic'}).draft;
 x=addAuthorNode(addAuthorNode(x,{id:'A',x:0,y:0,z:0}),{id:'B',x:1000,y:0,z:0});
 x=addAuthorComponent(x,{...blankAuthorComponent('PIPE'),id:'HOST',line:'L',profileId:'P1',from:reversed?'B':'A',to:reversed?'A':'B'});
 x=addAuthorSupportRow(x,'S','HOST',reversed?600:400,{kind:'REST',unilateral:true,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null});
 const old=x;const preview=previewPipeRoute(x,{id:'Extension',line:'L',profileId:'P1',startId:'B',endId:'C',end:'new',point:{x:1000,y:1000,z:0},autoInsertElbow:true,elbowRadiusMm:100}).draft;
 const p=preview.components.find(c=>c.id==='HOST'),s=preview.supports.find(c=>c.id==='S'),v=interpolate(preview.nodes.find(n=>n.id===p.from),preview.nodes.find(n=>n.id===p.to),s.stationMm);
 assert.ok(Math.abs(v.x-400)<1e-9);assert.equal(v.y,0);assert.equal(s.stationMm,reversed?500:400);assert.equal(old.supports[0].stationMm,reversed?600:400);authoredExport(preview,true);
 const bad={...x,supports:[{...x.supports[0],stationMm:reversed?20:980}]};assert.throws(()=>previewPipeRoute(bad,{id:'Extension',line:'L',profileId:'P1',startId:'B',endId:'C',end:'new',point:{x:1000,y:1000,z:0},autoInsertElbow:true,elbowRadiusMm:100}),/cutback/);
}
console.log('PASS both stored host directions: tangent support transport + cutback refusal + geometry export');


import {directChain,directSupportSchedule,directAssignPipes} from '../src/engineering/uxml/directAuthoring.ts';
let z={...blankAuthorDraft(),name:'Chain holdout',basis:'Explicit source schedule'};
z=directProfile(z,{nps:'3',schedule:'',od:88.9,wall:5.49,bore:80,rating:'',facing:'',description:'Synthetic'}).draft;
z=directProfile(z,{nps:'2',schedule:'',od:60.3,wall:3.9,bore:50,rating:'',facing:'',description:'Synthetic'}).draft;
const dz={...emptyDirectDefaults(),profileId:'P1',line:'L',elbowRadius:'100'};
let zz=directChain(z,dz,{x:0,y:0,z:0},[{kind:'PIPE',end:{x:1000,y:0,z:0}},{kind:'RIGID',end:{x:1200,y:0,z:0},mass:4,reverse:true},{kind:'REDUCER',end:{x:1350,y:0,z:0},secondaryProfileId:'P2'},{kind:'PIPE',end:{x:2000,y:0,z:0},profileId:'P2'}]).draft;
assert.equal(zz.nodes.length,5);assert.equal(zz.components[1].from,'J3');assert.equal(zz.components[2].secondaryProfileId,'P2');
assert.throws(()=>directChain(zz,dz,{x:2000,y:0,z:0},[{kind:'PIPE',end:{x:3000,y:0,z:0}}]),/Coincident/);
zz=directChain(zz,dz,{x:2000,y:0,z:0},[{kind:'PIPE',end:{x:3000,y:0,z:0}}],true).draft;assert.equal(zz.nodes.filter(n=>n.x===2000&&n.y===0&&n.z===0).length,2);assert.equal(authoredExport(zz,true).topology.groups.length,2);
zz=directSupportSchedule(zz,[{id:'A',hostId:'E1',stationMm:200,row:{kind:'REST',unilateral:true,frictionCoefficient:.3,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null,orientation:{frame:'GLOBAL',direction:'Z'}}},{id:'A',hostId:'E1',stationMm:200,row:{kind:'GUIDE',unilateral:false,frictionCoefficient:0,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null,orientation:{frame:'PIPE',direction:'LATERAL'}}}]).draft;
assert.equal(zz.supports[0].rows.length,2);assert.equal(zz.supports[0].rows[0].frictionCoefficient,.3);
assert.throws(()=>directAssignPipes(zz,['E1'],'NEW','P2'),/nominal|transition/i);
const grouped=directAssignPipes(zz,['E5'],'NEW','P1');assert.equal(grouped.components.find(c=>c.id==='E5').line,'NEW');assert.equal(zz.components.find(c=>c.id==='E5').line,'L');
let baseTee=directRoute(z,dz,[{x:0,y:0,z:0},{x:2000,y:0,z:0}]);
baseTee=directSupport(baseTee,'E1',1700,'REST',{...dz,supportFriction:'.3',restDirection:'Z',restUnilateral:true}).draft;
const tee=directInline(baseTee,'E1',1000,{kind:'TEE',length:200,mass:5,secondaryProfileId:'P2',branchAxis:'Y+',branchLength:150});assert.equal(tee.draft.components.find(c=>c.kind==='TEE').secondaryProfileId,'P2');assert.equal(tee.draft.supports[0].stationMm,600);
const olet=directInline(baseTee,'E1',800,{kind:'OLET',length:100,mass:2,secondaryProfileId:'P2',branchAxis:'Z+'});assert.equal(olet.draft.components.find(c=>c.kind==='OLET').hostStationMm,800);
assert.throws(()=>directInline(baseTee,'E1',800,{kind:'OLET',length:100,mass:2,secondaryProfileId:'P2',branchAxis:'X+'}),/perpendicular/);
console.log('PASS physical chain, explicit independent coincidence, grouped support fields and profile assignment, tee and radial outlet holdouts');


const dr=createAuthorStore();dr.getState().setDefaults({profileId:'P1',rating:'150'});dr.getState().setDefaults({line:'LINE-A'});assert.equal(dr.getState().defaults.profileId,'P1');dr.getState().setDefaults({profileId:'P2'});dr.getState().setDefaults({line:'LINE-B'});assert.equal(dr.getState().defaults.profileId,'P1');dr.getState().setDefaults({line:'LINE-A'});assert.equal(dr.getState().defaults.profileId,'P2');assert.equal(dr.getState().draft.components.length,0);
assert.equal(olet.draft.components.find(c=>c.kind==='OLET').profileId,'P2');const ox=authoredExport(olet.draft,true);assert.ok(ox.geometry.graph.components.find(c=>c.type==='OLET'));console.log('PASS same-project last-used line setup and exact outlet neck profile');
