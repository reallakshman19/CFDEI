import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {pipeModes,RESIDUAL_LIMIT,CONVERGENCE_LIMIT,PIPE_MODAL_REVISION} from "../src/engineering/modal/pipeModes.ts";
import {buildModalScenario,emptyModalForm,modalScenarioKey,currentReceipt,parseModalForm} from "../src/engineering/modal/scenario.ts";
import {fit,convertFitUnits} from "../src/engineering/fit.ts";
import {normalizeGraph,unit} from "../src/engineering/uxml/model.ts";
import {addSupport,fitSpan} from "../src/engineering/uxml/edit.ts";
import {updateSupportQuantities} from "../src/engineering/geometry/supportEdits.ts";
const X={x:1,y:0,z:0},Y={x:0,y:1,z:0},Z={x:0,y:0,z:1};
const r=(id,stationM,condition,stiffnessNPerM)=>({id,stationM,condition,stiffnessNPerM,basis:"Analytical independent boundary",source:"manual"});
const base={schema:"CFDEI-pipe-modal-scenario/1",geometryId:"synthetic",geometryRevision:0,scenarioRevision:1,span:{segmentId:"straight",startStationM:0,endStationM:4,lengthM:4,tangent:X},plane:Y,sectionSI:{odM:.1,wallM:.005},materialSI:{youngPa:2e11,metalDensityKgM3:7850},massBasis:{kind:"dry"},restraintsSI:[r("A",0,"pin"),r("B",4,"pin")],mesh:{maxElements:32},engagement:"explicit-equivalent-bilateral"};
const analytic=(s,beta)=>{const D=s.sectionSI.odM,d=D-2*s.sectionSI.wallM,L=s.span.lengthM,E=s.materialSI.youngPa,I=Math.PI*(D**4-d**4)/64,A=Math.PI*(D*D-d*d)/4,m=s.materialSI.metalDensityKgM3*A+(s.massBasis.kind==="filled"?s.massBasis.fluidDensityKgM3*Math.PI*d*d/4:0);return beta*beta/(2*Math.PI*L*L)*Math.sqrt(E*I/m);};
const near=(v,target,tol=1e-5)=>assert.ok(Math.abs(v-target)/Math.abs(target)<=tol,`${v} vs ${target}`);
let groups=0;const checks=[];
function test(name,fn){const t=performance.now(),data=fn();groups++;checks.push({name,ms:performance.now()-t,...data});console.log(name,data??"PASS");}
function qualified(s,beta){
 const a=analytic(s,beta),t=performance.now(),out=pipeModes(s),ms=performance.now()-t;
 near(out.mesh[1].modeHz,a,.01);near(out.mesh[0].modeHz,out.mesh[1].modeHz,.01);near(out.modeHz,a,.001);
 assert.ok(out.residual<=RESIDUAL_LIMIT&&out.convergence<=CONVERGENCE_LIMIT);
 assert.ok(out.mesh.every(m=>Math.max(...m.normalizedDisplacement.map(Math.abs))===1));
 return {out,a,ms};
}
test("independent analytic 4m dry pin-pin and clamped-free (both orientations), filled pin-pin",()=>{
 const pp=qualified(base,Math.PI),cf=qualified({...base,restraintsSI:[r("A",0,"clamp")]},1.875104068711961),fc=qualified({...base,restraintsSI:[r("B",4,"clamp")]},1.875104068711961),wet=qualified({...base,massBasis:{kind:"filled",fluidDensityKgM3:1000}},Math.PI);
 near(pp.a,16.6671,.00001);near(cf.a,5.9376,.00001);near(wet.a,13.4173,.00001);near(cf.out.modeHz,fc.out.modeHz,1e-8);
 for(const m of pp.out.mesh){assert.equal(m.normalizedDisplacement[0],0);assert.equal(m.normalizedDisplacement.at(-1),0);}
 assert.ok(wet.out.mass.totalKgM>pp.out.mass.totalKgM);
 return {dry:pp.out.modeHz,cantilever:cf.out.modeHz,filled:wet.out.modeHz,maxResidual:Math.max(pp.out.residual,cf.out.residual,fc.out.residual,wet.out.residual),mesh:pp.out.mesh.map(x=>x.modeHz),host32Ms:pp.ms};
});
test("zero spring is free; stiff spring approaches a pin; non-grid station included",()=>{
 const cant={...base,restraintsSI:[r("A",0,"clamp"),r("B",4,"spring",0)]},a=qualified(cant,1.875104068711961);
 const stiff=pipeModes({...base,restraintsSI:[r("A",0,"pin"),r("B",4,"spring",1e8)]});near(stiff.modeHz,analytic(base,Math.PI),.001);
 const off=pipeModes({...base,restraintsSI:[r("A",0,"pin"),r("C",1.317,"spring",5000),r("B",4,"pin")]});
 assert.ok(off.mesh.every(m=>m.nodesM.some(x=>Math.abs(x-1.317)<1e-10)));assert.ok(off.modeHz>a.out.modeHz);
 return {zeroHz:a.out.modeHz,stiffHz:stiff.modeHz,interiorHz:off.modeHz};
});
test("reject rigid body, duplicate/outside/near stations, invalid mass/material/plane/mesh and contradictory constraints",()=>{
 for(const restraintsSI of [[],[r("A",0,"pin")],[r("A",0,"spring",1e6),r("B",4,"spring",0)],[r("A",0,"pin"),r("B",0,"clamp")],[r("A",0,"pin"),r("B",5,"pin")],[r("A",0,"pin"),r("B",.00001,"pin")],[r("A",0,"clamp",0)],[r("A",0,"clamp"),r("B",4,"spring",-5)]])assert.throws(()=>pipeModes({...base,restraintsSI}),/UNASSESSED/);
 for(const p of [{plane:X},{plane:{x:0,y:2,z:0}},{massBasis:{kind:"dry",fluidDensityKgM3:1000}},{massBasis:{kind:"filled"}},{sectionSI:{odM:.1,wallM:.06}},{materialSI:{youngPa:0,metalDensityKgM3:7850}},{mesh:{maxElements:128}},{engagement:"implicit"}])assert.throws(()=>pipeModes({...base,...p}),/UNASSESSED/);
 return {negativeChecks:15};
});
test("co-transformed tangent/plane and nonzero source station origin invariant; 64 cap",()=>{
 const a=pipeModes(base),b=pipeModes({...base,span:{...base.span,startStationM:12,endStationM:16,tangent:unit({x:1,y:2,z:3})},plane:unit({x:2,y:-1,z:0}),mesh:{maxElements:64}});
 near(a.modeHz,b.modeHz,.0001);assert.equal(b.mesh.at(-1).elements,64);assert.equal(b.mesh.length,4);
 return {frequency:b.modeHz,convergence:b.convergence,residual:b.residual};
});
const f={units:"SI",od_m:.1683,wall_m:.00711,span_m:14,phase:"liquid",density_kg_m3:1000,velocity_m_s:2};
const modalForm={...emptyModalForm(),revision:3,tangent:["1","0","0"],plane:["0","1","0"],young:"2e11",metalDensity:"7850",mass:"filled",fluidDensity:"1000",rows:[{id:"a",source:"manual",station:"0",condition:"pin",stiffness:"",basis:"Analytic pinned support"},{id:"b",source:"manual",station:"14",condition:"pin",stiffness:"",basis:"Analytic pinned support"}],engaged:true};
test("14m filled FIT oracle, unchanged EI gate, SI/US canonical invariance and separate manual input",()=>{
 const scenario=buildModalScenario(f,undefined,undefined,modalForm),out=qualified(scenario,Math.PI),standard=fit(f),advanced=fit({...f,fn_hz:out.out.modeHz});
 near(out.a,1.791194,1e-5);near(standard.values.governing_lof,1.526116,1e-6);near(advanced.values.governing_lof,.912227,.00001);
 assert.equal(standard.values.band,"VERY_HIGH");assert.equal(advanced.values.band,"HIGH");assert.equal(advanced.values.governing_basis,"advanced");assert.equal(f.fn_hz,undefined);
 const us=buildModalScenario(convertFitUnits(f,"US"),undefined,undefined,modalForm);assert.equal(modalScenarioKey(us),modalScenarioKey(scenario));
 const receipt={schema:"CFDEI-pipe-modal-receipt/1",runId:"test",scenario,scenarioKey:modalScenarioKey(scenario),solverRevision:PIPE_MODAL_REVISION,status:"completed",solution:out.out};
 assert.ok(currentReceipt(receipt,scenario));assert.ok(!currentReceipt({...receipt,status:"cancelled"},scenario));assert.ok(!currentReceipt(receipt,{...scenario,scenarioRevision:4}));assert.ok(!currentReceipt(receipt,{...scenario,materialSI:{...scenario.materialSI,youngPa:1e11}}));
 assert.ok(!parseModalForm(modalForm).engaged);
 return {analyticHz:out.a,modelHz:out.out.modeHz,standard:standard.values.governing_lof,advanced:advanced.values.governing_lof,bands:[standard.values.band,advanced.values.band],residual:out.out.residual};
});
const awaitFixture=await readFile(new URL("../tests/fixtures/uxml/synthetic-straight.json",import.meta.url),"utf8");
test("UXML source row review on actual selected span, out-of-plane and stale/ambiguous host rejection",()=>{
 const g=JSON.parse(awaitFixture);
 g.anchors[1].point={x:13800,y:0,z:0};g.segments[0].length=14000;g.components[0].derived.engineeringGeometry={odMm:168.3,wallThicknessMm:7.11};g.components[0].derived.dimensions={odMm:168.3,wallThicknessMm:7.11,boreMm:154.08};
 const source={fileName:"modal-synthetic.uxml",sha256:"a".repeat(64),sizeBytes:0,profile:"UXML-TOPOLOGY-FULL",assumptions:[],unknownXml:[],synthetic:true};
 let d=normalizeGraph(g,source,"modal-synthetic");
 for(const stationMm of [0,14000])d=addSupport(d,"P1:SEG",{kind:"GUIDE",stationMm,unilateral:false,gap:0});
 const binding={span:fitSpan(d,"P1:SEG"),stale:false},form={...modalForm,rows:modalForm.rows.map((x,i)=>({...x,source:d.supports[i].id+"#0"}))};
 const scenario=buildModalScenario(f,binding,d,form),out=qualified(scenario,Math.PI);
 assert.ok(scenario.restraintsSI.every(r=>r.source==="UXML-review"&&r.sourceReview.geometryRevision===d.revision));
 assert.throws(()=>buildModalScenario(f,binding,d,{...form,plane:["0","0","1"]}),/out of the selected bending plane/);
 const edited=updateSupportQuantities(d,d.supports[0].id,0,0,0);assert.throws(()=>buildModalScenario(f,binding,edited,form),/identity\/revision changed/);
 assert.throws(()=>buildModalScenario(f,{span:fitSpan(edited,"P1:SEG"),stale:false},edited,form),/zero stiffness/);
 const graph=structuredClone(d.graph);graph.supports[0].hostCandidates.push({...graph.supports[0].hostCandidates[0]});const ambiguous=normalizeGraph(graph,d.source,d.id,d.revision);
 assert.throws(()=>buildModalScenario(f,binding,ambiguous,form),/not on current selected span/);
 const corrupt=structuredClone(scenario);corrupt.restraintsSI[0].sourceReview.geometryRevision++;assert.throws(()=>pipeModes(corrupt),/independent current review/);
 return {modelHz:out.out.modeHz,sourceRows:2,rejectedOutOfPlane:true,rejectedStale:true,rejectedAmbiguous:true};
});
console.log(JSON.stringify({passedGroups:groups,solver:PIPE_MODAL_REVISION,checks}));
