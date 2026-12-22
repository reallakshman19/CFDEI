import assert from "node:assert/strict";
import {NETWORK_SCHEMA,NETWORK_LIMITS,emptyNetworkDocument,syntheticGraph,readNetworkDocument,parseNetworkJson,nextNetworkId,networkEngineeringKey,networkLayoutKey,isNetworkReceiptCurrent,pointAtStation,projectedStation,previewGraphEdit,startGraphHistory,commitGraphPreview,undoGraph,redoGraph} from "../src/workspace/networkDocument.ts";
const checks=[];const check=(name,fn)=>{fn();checks.push(name);};
const fixture=()=>syntheticGraph("TEST-V0");
const change=(h,edit)=>commitGraphPreview(h,previewGraphEdit(h.document,edit));
const binding=d=>({documentId:d.documentId,engineeringRevision:d.engineeringRevision,engineeringKey:networkEngineeringKey(d),status:"completed"});
check("strict versioned JSON and global stable IDs",()=>{
 const d=fixture(),copy=parseNetworkJson(JSON.stringify(d));assert.deepEqual(copy,d);
 for(const mutate of [x=>({...x,schema:"unsupported"}),x=>({...x,extra:"unknown"}),x=>({...x,nodes:[...x.nodes,x.nodes[0]]}),x=>({...x,attachments:[{...x.attachments[0],id:x.edges[0].id}]}),x=>({...x,edges:[{...x.edges[0],from:"missing"}]}),x=>({...x,nodes:[{...x.nodes[0],position:{x:NaN,y:0}},...x.nodes.slice(1)]}),x=>({...x,engineeringRevision:-1}),x=>({...x,documentId:"__proto__"})])assert.throws(()=>readNetworkDocument(mutate(d)));
 assert.throws(()=>parseNetworkJson(" ".repeat(NETWORK_LIMITS.importBytes+1)));
 assert.equal(nextNetworkId(d,"E"),"E-001");assert.equal(emptyNetworkDocument("NEW").nodes.length,0);
});
check("source reference exact roundtrip, no graph physics or source authority",()=>{
 const d=fixture();d.nodes[0].source={sha256:"0123456789abcdef".repeat(4),locator:"TEST_ONLY line 4",revision:"TEST-r1"};const p=previewGraphEdit(d,{kind:"move-node",id:"RV-1",position:{x:123,y:456}});
 assert.deepEqual(p.next.nodes[0].source,d.nodes[0].source);assert.equal(networkEngineeringKey(p.next),networkEngineeringKey(d));assert.notEqual(networkLayoutKey(p.next),networkLayoutKey(d));
 assert.throws(()=>readNetworkDocument({...d,nodes:[{...d.nodes[0],source:{...d.nodes[0].source,sha256:"wrong"}},...d.nodes.slice(1)]}));
 assert.throws(()=>readNetworkDocument({...d,results:{lof:1}}));
});
check("layout-only preview and undo preserve engineering receipt, canonical order",()=>{
 let h=startGraphHistory(fixture());const b=binding(h.document),key=networkEngineeringKey(h.document);
 const p=previewGraphEdit(h.document,{kind:"move-node",id:"J-1",position:{x:999,y:50}});assert.equal(p.scope,"presentation");assert.equal(h.document.presentationRevision,0);
 h=commitGraphPreview(h,p);assert.equal(h.document.presentationRevision,1);assert.equal(h.document.engineeringRevision,0);assert.equal(networkEngineeringKey(h.document),key);assert.ok(isNetworkReceiptCurrent(h.document,b));
 h=undoGraph(h);assert.equal(h.document.presentationRevision,2);assert.ok(isNetworkReceiptCurrent(h.document,b));h=redoGraph(h);assert.equal(h.document.presentationRevision,3);assert.ok(isNetworkReceiptCurrent(h.document,b));
 assert.equal(networkEngineeringKey({...h.document,nodes:[...h.document.nodes].reverse(),edges:[...h.document.edges].reverse()}),key);
});
check("engineering edit, undo and redo never resurrect old receipt",()=>{
 let h=startGraphHistory(fixture());const b=binding(h.document);
 h=change(h,{kind:"set-length",id:"E-1",lengthM:15});assert.equal(h.document.engineeringRevision,1);assert.equal(h.document.presentationRevision,0);assert.ok(!isNetworkReceiptCurrent(h.document,b));
 h=undoGraph(h);assert.equal(h.document.edges[0].lengthM,10);assert.equal(h.document.engineeringRevision,2);assert.ok(!isNetworkReceiptCurrent(h.document,b));
 h=redoGraph(h);assert.equal(h.document.edges[0].lengthM,15);assert.equal(h.document.engineeringRevision,3);
 assert.ok(!isNetworkReceiptCurrent(h.document,{...binding(h.document),status:"cancelled"}));
});
check("physical length explicit, no SVG pixel inference; missing length prohibits station",()=>{
 let h=startGraphHistory(emptyNetworkDocument("BLANK"));
 h=change(h,{kind:"add-node",node:{id:"X",kind:"junction",label:"x",position:{x:0,y:0}}});h=change(h,{kind:"add-node",node:{id:"Y",kind:"boundary",label:"y",position:{x:400,y:0}}});
 h=change(h,{kind:"add-edge",edge:{id:"Z",from:"X",to:"Y",label:"unknown length",lengthM:null}});
 assert.equal(h.document.edges[0].lengthM,null);
 const attach={kind:"add-attachment",attachment:{id:"U",kind:"assessment-point",hostEdgeId:"Z",stationM:3,label:"U"}};
 assert.throws(()=>previewGraphEdit(h.document,attach));
 h=change(h,{kind:"set-length",id:"Z",lengthM:10});h=change(h,attach);assert.equal(h.document.attachments[0].stationM,3);
 assert.throws(()=>previewGraphEdit(h.document,{kind:"set-length",id:"Z",lengthM:2}));assert.throws(()=>previewGraphEdit(h.document,{kind:"set-length",id:"Z",lengthM:null}));
});
check("known physical station transform, snap, endpoints and degenerate drawing",()=>{
 const a={x:100,y:0},b={x:500,y:100};
 assert.deepEqual(pointAtStation(a,b,10,0),a);assert.deepEqual(pointAtStation(a,b,10,10),b);
 assert.equal(projectedStation(a,b,pointAtStation(a,b,10,3.24),10,.1),3.2);
 assert.equal(projectedStation(a,b,{x:-999,y:0},10,.1),0);assert.equal(projectedStation(a,b,{x:999,y:200},10,.3),10);
 assert.equal(projectedStation({x:1,y:2},{x:1,y:102},{x:1,y:52},28,0),14);
 assert.throws(()=>projectedStation(a,a,a,10));assert.throws(()=>projectedStation(a,b,{x:NaN,y:0},10));assert.throws(()=>pointAtStation(a,b,10,11));
});
check("split preserves length and rehosts attachments; reverse preserves physical position",()=>{
 let h=startGraphHistory(fixture());const p=previewGraphEdit(h.document,{kind:"split-edge",id:"E-3",stationM:8,nodeId:"NEW-N",firstId:"NEW-1",secondId:"NEW-2"});
 assert.deepEqual(p.affected,["E-3","NEW-N","NEW-1","NEW-2","A-1"]);h=commitGraphPreview(h,p);
 assert.equal(h.document.edges.filter(e=>e.id.startsWith("NEW-")).reduce((s,e)=>s+e.lengthM,0),28);assert.equal(h.document.attachments[0].hostEdgeId,"NEW-2");assert.equal(h.document.attachments[0].stationM,6);
 h=change(h,{kind:"reverse-edge",id:"NEW-2"});assert.equal(h.document.attachments[0].stationM,14);assert.equal(h.document.edges.find(e=>e.id==="NEW-2").from,"B-1");
 assert.throws(()=>previewGraphEdit(fixture(),{kind:"split-edge",id:"E-3",stationM:8,nodeId:"NEW-N",firstId:"E-3",secondId:"NEW-2"}));
});
check("delete lists dependent entities, cancel does not mutate; dangling topology refused",()=>{
 let h=startGraphHistory(fixture()),p=previewGraphEdit(h.document,{kind:"delete",selection:{kind:"node",id:"J-1"}});
 assert.deepEqual(p.affected,["J-1","E-1","E-2","E-3","A-1"]);assert.equal(h.document.edges.length,3);
 h=commitGraphPreview(h,p);assert.equal(h.document.edges.length,0);assert.equal(h.document.attachments.length,0);h=undoGraph(h);assert.equal(h.document.edges.length,3);assert.equal(h.document.attachments.length,1);
 assert.throws(()=>previewGraphEdit(h.document,{kind:"add-edge",edge:{id:"BAD",from:"J-1",to:"BAD",lengthM:2,label:"bad"}}));
 assert.throws(()=>previewGraphEdit(h.document,{kind:"add-edge",edge:{id:"LOOP",from:"J-1",to:"J-1",lengthM:2,label:"bad"}}));
});
check("stale and tampered previews rejected, no-ops refused",()=>{
 let h=startGraphHistory(fixture());const p=previewGraphEdit(h.document,{kind:"set-length",id:"E-1",lengthM:20});h=change(h,{kind:"move-node",id:"J-1",position:{x:55,y:33}});assert.throws(()=>commitGraphPreview(h,p));
 const q=previewGraphEdit(h.document,{kind:"set-length",id:"E-1",lengthM:16});q.next.edges[0].lengthM=500;assert.throws(()=>commitGraphPreview(h,q));
 assert.throws(()=>previewGraphEdit(h.document,{kind:"set-length",id:"E-1",lengthM:10}));
});
check("history bound, new edit clears redo, independent monotonic revisions",()=>{
 let h=startGraphHistory(fixture());for(let i=0;i<55;i++)h=change(h,{kind:"move-node",id:"J-1",position:{x:i+500,y:99}});assert.equal(h.undo.length,NETWORK_LIMITS.history);
 h=undoGraph(h);assert.equal(h.redo.length,1);h=change(h,{kind:"set-length",id:"E-1",lengthM:15});assert.equal(h.redo.length,0);assert.equal(h.document.presentationRevision,56);assert.equal(h.document.engineeringRevision,1);
});
console.log(JSON.stringify({schema:NETWORK_SCHEMA,passed:checks.length,checks,engineeringQualified:false,solverChanged:false},null,2));
