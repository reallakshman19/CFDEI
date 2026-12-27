import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {normalizeGraph,plus,sub,distance,dot,unit,scale,interpolate} from "../src/engineering/uxml/model.ts";
import {addSupport} from "../src/engineering/uxml/edit.ts";
import {sourceSupportRows,reviewEngineeringChoice} from "../src/engineering/geometry/supportMapping.ts";
import {compileSupportGraphic,compileDraftSupportGraphics,deriveGraphicFrame,projectArrow,projectPoint} from "../src/engineering/geometry/supportGraphics.ts";
import {updateSupportQuantities} from "../src/engineering/geometry/supportEdits.ts";
const fixture=JSON.parse(await readFile(new URL("../tests/fixtures/uxml/synthetic-straight.json",import.meta.url),"utf8"));
const source={fileName:"synthetic-straight.uxml",sha256:"a".repeat(64),sizeBytes:0,profile:"UXML-TOPOLOGY-FULL",assumptions:[],unknownXml:[],synthetic:true};
const normal=(graph,revision=0)=>normalizeGraph(graph,source,"p3-synthetic",revision);
const X={x:1,y:0,z:0},Y={x:0,y:1,z:0},Z={x:0,y:0,z:1};
const neg=v=>scale(v,-1);
const approx=(a,b,eps=1e-8)=>assert.ok(Math.abs(a-b)<=eps,`${a} != ${b}`);
const vec=(a,b)=>assert.ok(distance(a,b)<1e-7,JSON.stringify({a,b}));
const arrows=g=>g.primitives.filter(p=>p.kind==="arrow");
function withTangent(t){
 const g=structuredClone(fixture);g.anchors[0].point={x:0,y:0,z:0};g.anchors[1].point=scale(unit(t),200);g.segments[0].length=200;
 return normal(g);
}
function support(t,row,gap=undefined,kind="REST"){
 let d=addSupport(withTangent(t),"P1:SEG",{kind:"REST",stationMm:100,unilateral:true,gap});
 const g=structuredClone(d.graph);g.supports[0].supportKind=kind;g.supports[0].restraint={...row};return normal(g,d.revision);
}
const row=(d,i=0)=>sourceSupportRows(d,d.supports[0])[i],graphic=d=>compileSupportGraphic(row(d));
let assertions=0;
function check(name,fn){fn();assertions++;console.log(name);}
check("world up, REST reaction, radial contact and no lane",()=>{
 const d=support(X,{kind:"REST",frame:"GLOBAL",direction:"Z",unilateral:true,gap:10}),r=row(d),g=graphic(d),a=arrows(g)[0];
 vec(r.host.pointMm,{x:100,y:0,z:0});vec(r.reactionDirections[0],Z);vec(r.blockedMotionDirections[0],neg(Z));
 vec(a.physicalTipMm,{x:100,y:0,z:-60});vec(a.displayTipMm,a.physicalTipMm);assert.equal(a.pipeParallel,false);
 const f=deriveGraphicFrame(X,Y);vec(f.worldUp,Y);assert.equal(f.visualVertical,false);vec(deriveGraphicFrame(X,Z).worldUp,Z);
});
check("bilateral REST cannot render as a one-way source symbol",()=>{
 const g=graphic(support(X,{kind:"REST",frame:"GLOBAL",direction:"Z",unilateral:false,gap:0},0,"REST"));
 assert.equal(arrows(g).length,0);assert.ok(g.warning);
});
check("hold down, two opposed vertical arrows",()=>{
 const g=graphic(support(X,{kind:"HOLDDOWN",frame:"GLOBAL",direction:"Z",unilateral:false,gap:0},0,"HOLDDOWN"));
 assert.equal(arrows(g).length,2);vec(arrows(g)[0].direction,Z);vec(arrows(g)[1].direction,neg(Z));
});
check("non-axis-aligned and vertical guide thresholds independent",()=>{
 const t=unit({x:.6,y:.6,z:.529150262}),d=support(t,{kind:"GUIDE",frame:"PIPE",direction:"LATERAL",unilateral:false,gap:0},0,"GUIDE");
 const g=graphic(d);assert.equal(arrows(g).length,2);
 for(const a of arrows(g)){approx(dot(a.direction,t),0);approx(dot(a.direction,Z),0);}
 const nearVert=support({x:.2,y:0,z:.98},{kind:"GUIDE",frame:"PIPE",direction:"LATERAL",unilateral:false,gap:0},0,"GUIDE");
 assert.equal(graphic(nearVert).frame.visualVertical,true);assert.equal(row(nearVert).engineeringVertical,false);assert.equal(arrows(graphic(nearVert)).length,2);assert.equal(row(nearVert).sourceAxisCandidates.length,1);
 const vertical=support(Z,{kind:"GUIDE",frame:"PIPE",direction:"LATERAL",unilateral:false,gap:0},0,"GUIDE");
 assert.equal(row(vertical).engineeringVertical,true);assert.equal(arrows(graphic(vertical)).length,0);assert.equal(graphic(vertical).primitives.filter(p=>p.kind==="axis-cue").length,2);assert.equal(graphic(vertical).warning,true);assert.equal(row(vertical).sourceAxisCandidates.length,2);
 const r=row(vertical),review=reviewEngineeringChoice(r,{geometryId:r.geometryId,geometryRevision:r.geometryRevision,rowId:r.rowId,transverse:X,engagement:"approved-equivalent-bilateral",condition:"pinned-translation",basis:"Explicit selected operating restraint"});
 assert.deepEqual(review.dofs,["translation"]);assert.equal(review.stationM,.1);
});
check("anchor and axial stop engineering physical contact independent of visual gap/lane",()=>{
 const anchor=graphic(support(X,{kind:"ANCHOR",frame:"GLOBAL",direction:null,unilateral:false,gap:0},0,"ANCHOR"));
 assert.equal(arrows(anchor).length,6);assert.equal(arrows(anchor).filter(a=>a.axialContact).length,2);
 const d=support(X,{kind:"LINESTOP",frame:"PIPE",direction:"AXIAL",unilateral:false,gap:10},10,"LINESTOP"),g=graphic(d),a=arrows(g);
 assert.equal(g.rawTenXGapMm,100);assert.equal(g.visualGapSeparationMm,100);
 // Physical contact is 10 mm per side; the drawing is deliberately 50 mm per side.
 approx(distance(a[0].physicalTipMm,g.pointMm),10);approx(distance(a[0].nominalTipMm,g.pointMm),0);
 approx(dot(sub(a[0].displayTipMm,a[1].displayTipMm),X),-100);assert.ok(a[0].laneDistMm>=100*2/3);
 const clipped=graphic(support(X,{kind:"LINESTOP",frame:"PIPE",direction:"AXIAL",unilateral:false,gap:50},50,"LINESTOP"));
 assert.equal(clipped.rawTenXGapMm,500);assert.equal(clipped.visualGapSeparationMm,200);
 const tiny=graphic(support(X,{kind:"LINESTOP",frame:"PIPE",direction:"AXIAL",unilateral:false,gap:.1},.1,"LINESTOP"));assert.equal(tiny.visualGapSeparationMm,25);
 const zero=graphic(support(X,{kind:"LIMIT",frame:"PIPE",direction:"AXIAL",unilateral:false,gap:0},0,"LIMIT"));
 vec(arrows(zero)[0].physicalTipMm,zero.pointMm);vec(arrows(zero)[1].physicalTipMm,zero.pointMm);
});
check("signed reaction convention, reversed tangent and unsigned warning",()=>{
 for(const t of [X,neg(X)]){
  const d=support(t,{kind:"LINESTOP",frame:"PIPE",direction:"AXIAL+",unilateral:true,gap:5},5,"LINESTOP"),r=row(d),a=arrows(graphic(d));
  assert.equal(a.length,1);vec(a[0].direction,t);vec(r.reactionDirections[0],t);vec(r.blockedMotionDirections[0],neg(t));
  approx(dot(sub(a[0].physicalTipMm,r.pointMm),t),-5);
 }
 const d=support(Y,{kind:"RESTRAINT",frame:"GLOBAL",direction:"X-",unilateral:true,gap:0},0,"RESTRAINT");
 vec(arrows(graphic(d))[0].direction,neg(X));vec(row(d).blockedMotionDirections[0],X);
 const u=support(Y,{kind:"SINGLE_AXIS",frame:"GLOBAL",direction:"X",unilateral:false},undefined,"SINGLE_AXIS");
 assert.equal(arrows(graphic(u)).length,0);assert.ok(graphic(u).primitives.some(p=>p.kind==="axis-cue"));assert.equal(row(u).sourceDirectionQualified,false);
 const bilateral=support(Y,{kind:"RESTRAINT",frame:"GLOBAL",direction:"X",unilateral:false,gap:0},0,"RESTRAINT");
 assert.equal(arrows(graphic(bilateral)).length,2);assert.equal(row(bilateral).blockedMotionDirections.length,0);
});
check("spring can, hanger, vertical outboard, unknown family",()=>{
 const generic=graphic(support(X,{kind:"SPRING",frame:"GLOBAL",direction:"Z",unilateral:false},undefined,"SPRING"));
 const can=generic.primitives.find(p=>p.kind==="coil");assert.ok(can.centerMm.z<0&&can.warning);assert.ok(row(support(X,{kind:"SPRING",frame:"GLOBAL",direction:"Z",unilateral:false},undefined,"SPRING")).warnings.some(s=>s.includes("incomplete")));
 const sourceRate=row(support(X,{kind:"SPRING_CAN",frame:"GLOBAL",direction:"Z",unilateral:false,stiffness:null,springRateNPerMm:12,coldLoadN:100,travelMm:4},undefined,"SPRING_CAN"));
 assert.equal(sourceRate.stiffness.state,"null");assert.equal(sourceRate.springRate.newtonsPerMetre,12000);
 const hang=graphic(support(X,{kind:"SPRING_HANGER",frame:"GLOBAL",direction:"Z",unilateral:false,gap:0},0,"SPRING_HANGER"));
 assert.ok(hang.primitives.find(p=>p.kind==="coil").centerMm.z>0);
 const vert=graphic(support(Z,{kind:"SPRING_CAN",frame:"GLOBAL",direction:"Z",unilateral:false,gap:0},0,"SPRING_CAN"));
 assert.ok(vert.primitives.find(p=>p.kind==="coil").centerMm.x>50);approx(vert.primitives.find(p=>p.kind==="coil").centerMm.z,100);
 const unknown=graphic(support(X,{kind:"VENDOR_UNKNOWN",frame:"GLOBAL",direction:"Z",unilateral:true},undefined,"VENDOR_UNKNOWN"));
 assert.equal(unknown.primitives[0].kind,"warning");assert.equal(arrows(unknown).length,0);
});
check("record scope, explicit inch gap, null, zero and sentinel distinct",()=>{
 const r=row(support(X,{kind:"REST",frame:"GLOBAL",direction:"Z",unilateral:true,gap:"0.125 in",stiffness:2},undefined,"REST"));
 approx(r.gap.mm,3.175);assert.equal(r.stiffness.newtonsPerMetre,2000);
 for(const [v,state] of [[undefined,"absent"],[null,"null"],[0,"zero"],[-1,"sentinel"],["REST(28kN)","uninterpreted"]]){
  const d=support(X,{kind:"REST",frame:"GLOBAL",direction:"Z",unilateral:true,...(v===undefined?{}:{gap:v,stiffness:v})});
  const q=row(d),g=graphic(d);assert.equal(q.gap.state,state);assert.equal(q.stiffness.state,state);assert.equal(g.gapDisplayMm,0);
  if(state!=="zero")assert.equal(arrows(g)[0].physicalTipMm,undefined);
 }
 const d=support(X,{kind:"REST",frame:"GLOBAL",direction:"Z",unilateral:true,gap:null,additionalRestraints:[{kind:"GUIDE",frame:"PIPE",direction:"LATERAL",unilateral:false,gap:3,stiffness:0,springRateNPerMm:null}]});
 const rs=sourceSupportRows(d,d.supports[0]);assert.equal(rs.length,2);assert.equal(rs[0].gap.state,"null");assert.equal(rs[1].gap.mm,3);assert.equal(rs[1].stiffness.newtonsPerMetre,0);assert.equal(rs[1].springRate.state,"null");assert.notEqual(rs[0].rowId,rs[1].rowId);
});
check("co-located axial lanes and end-on projection never move source contact",()=>{
 let d=withTangent(X);
 d=addSupport(d,"P1:SEG",{kind:"REST",stationMm:100,unilateral:true,gap:0});
 d=addSupport(d,"P1:SEG",{kind:"LINESTOP",stationMm:100,unilateral:false,gap:0});
 d=addSupport(d,"P1:SEG",{kind:"LINESTOP",stationMm:100,unilateral:false,gap:10});
 const raw=JSON.stringify(d.graph),gs=compileDraftSupportGraphics(d),a=gs.filter(g=>g.family==="LINE_STOP");
 assert.equal(a.length,2);vec(arrows(a[0])[0].physicalTipMm,a[0].pointMm);approx(distance(arrows(a[1])[0].physicalTipMm,a[1].pointMm),10);
 assert.ok(distance(arrows(a[0])[0].laneOffsetMm,arrows(a[1])[0].laneOffsetMm)>1e-3);assert.equal(JSON.stringify(d.graph),raw);
 const p=arrows(gs.find(g=>g.family==="REST"))[0],xy=v=>{const [x,y]=projectPoint(v,"Plan");return {x,y};};assert.equal(projectArrow(p,"Plan",xy,gs[0].pointMm,100,1).endOn,"toward");
 for(const mode of ["Plan","Elevation","Isometric"]){const xy=v=>{const [x,y]=projectPoint(v,mode);return {x,y};};for(const g of gs)for(const p of arrows(g)){const s=projectArrow(p,mode,xy,g.pointMm,g.odMm,1);assert.ok(Number.isFinite(s.tip.x)&&Number.isFinite(s.tip.y));}}
 assert.equal(JSON.stringify(d.graph),raw);
});
check("no host guessing or solver on conflicts, out-of-plane, zero fixed, stale revision",()=>{
 const d=support(X,{kind:"GUIDE",frame:"PIPE",direction:"LATERAL",unilateral:false,gap:null,stiffness:null},undefined,"GUIDE");
 const conflict=structuredClone(d.graph);conflict.supports[0].hostCandidates.push({...conflict.supports[0].hostCandidates[0]});const invalid=normal(conflict,d.revision);
 const r=row(invalid);assert.equal(r.host,undefined);assert.equal(graphic(invalid).odMm,undefined);assert.equal(graphic(invalid).primitives[0].kind,"warning");
 const out=structuredClone(d.graph);out.supports[0].hostCandidates[0].stationMm=200.0000001;assert.equal(row(normal(out)).host,undefined);
 const accepted=row(d),choice={geometryId:accepted.geometryId,geometryRevision:accepted.geometryRevision,rowId:accepted.rowId,transverse:Y,engagement:"approved-equivalent-bilateral",condition:"pinned-translation",basis:"Explicit reviewed equivalent, clearance/engagement separately considered"};
 assert.throws(()=>reviewEngineeringChoice(accepted,{...choice,transverse:Z}),/out of the selected bending plane/);
 assert.throws(()=>reviewEngineeringChoice(accepted,{...choice,basis:""}),/Declare engagement/);
 assert.throws(()=>reviewEngineeringChoice(r,choice),/unique accepted host/);
 const edited=updateSupportQuantities(d,d.supports[0].id,0,0,0),newRow=row(edited);assert.equal(newRow.stiffness.state,"zero");
 assert.throws(()=>reviewEngineeringChoice(newRow,choice),/revision/);
 assert.throws(()=>reviewEngineeringChoice(newRow,{...choice,geometryRevision:edited.revision}),/zero stiffness/);
 const spring=reviewEngineeringChoice(newRow,{...choice,geometryRevision:edited.revision,condition:"bilateral-spring",stiffnessNPerM:0});
 assert.equal(spring.state,"free-zero-spring");assert.equal(spring.stiffnessNPerM,0);
 assert.equal(reviewEngineeringChoice(accepted,choice).state,"user-reviewed-equivalent");
 assert.equal(d.supports[0].raw.restraint.gap,null);assert.equal(edited.supports[0].raw.restraint.gap,0);
});
console.log(JSON.stringify({passedGroups:assertions,renderer:"SVG",sourceMapping:"explicit UXML reaction",solver:"not exercised in P3 test",thresholds:{visualDot:.92,engineeringDegrees:1}}));
