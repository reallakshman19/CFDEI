import type {GeometryDraft,PointMm} from "../uxml/model.ts";
import {finite,unit,norm,dot,sub} from "../uxml/model.ts";
import {fitSpan,type FitSpanSelection} from "../uxml/edit.ts";
import {sourceSupportRows,reviewEngineeringChoice,type EngineeringChoice} from "../geometry/supportMapping.ts";
import {convertFitUnits} from "../fit.ts";
import type {FieldValues} from "../values.ts";
import type {GeometryBinding} from "../project.ts";
import {validateScenario,type ModalScenario,type ModalRestraint,type Vector,type ModalReceipt,PIPE_MODAL_REVISION,RESIDUAL_LIMIT,CONVERGENCE_LIMIT} from "./pipeModes.ts";
export type ModalRowForm={id:string;source:string;station:string;condition:""|"pin"|"clamp"|"spring";stiffness:string;basis:string};
export type ModalMaterialReview={sourceId:"ALLEIMA-3R60-PIPE-20C";temperatureC:20;youngPa:200000000000;densityKgM3:8000;state:"REVIEWED"|"HISTORICAL";sourceUrl:string};
export type ModalForm={materialReview?:ModalMaterialReview;revision:number;tangent:string[];plane:string[];young:string;metalDensity:string;mass:""|"dry"|"filled";fluidDensity:string;maxElements:32|64;rows:ModalRowForm[];engaged:boolean};
export const emptyModalForm=():ModalForm=>({revision:0,tangent:["","",""],plane:["","",""],young:"",metalDensity:"",mass:"",fluidDensity:"",maxElements:32,rows:[],engaged:false});
export const blankModalRow=(id:string):ModalRowForm=>({id,source:"manual",station:"",condition:"",stiffness:"",basis:""});
const fail=(m:string):never=>{throw Error(m);};
function numeric(v:unknown,label:string):number{
 if((typeof v!=="string"&&typeof v!=="number")||(typeof v==="string"&&!v.trim())||!Number.isFinite(Number(v)))fail(label+" requires a finite explicit value");return Number(v);
}
const vector=(p:string[],label:string):PointMm=>{
 if(p.length!==3)fail(label+" requires three components");
 const v={x:numeric(p[0],label),y:numeric(p[1],label),z:numeric(p[2],label)};
 if(norm(v)<1e-12)fail(label+" cannot be zero");return unit(v);
};
const same=(a:number,b:number)=>Math.abs(a-b)<=1e-8*Math.max(1,Math.abs(a),Math.abs(b));
export type ModalSpanBasis={span:ModalScenario["span"];geometryId:string;geometryRevision:number;sectionSI:ModalScenario["sectionSI"];selected?:FitSpanSelection;geometry?:GeometryDraft};
export function modalSpanBasis(values:FieldValues,binding:GeometryBinding|undefined,draft:GeometryDraft|undefined,form:ModalForm):ModalSpanBasis{
 if(!["SI","US"].includes(String(values.units)))fail("Select explicit FIT SI or US input units");
 const v=convertFitUnits({units:values.units,span_m:values.span_m,od_m:values.od_m,wall_m:values.wall_m,id_m:values.id_m},"SI"),L=numeric(v.span_m,"FIT span (m)"),odM=numeric(v.od_m,"FIT OD (m)"),wallM=numeric(v.wall_m,"FIT wall (m)");
 if(L<=0||wallM<=0||odM<=2*wallM)fail("Enter positive FIT span and physical section");
 if(v.id_m!==undefined&&v.id_m!==""&&Math.abs(numeric(v.id_m,"Reported FIT ID")-(odM-2*wallM))>0.001*(odM-2*wallM))fail("Reported FIT ID contradicts physical OD/wall");
 if(!binding)return {geometryId:"manual-fit-span",geometryRevision:0,span:{segmentId:"manual-fit-span",startStationM:0,endStationM:L,lengthM:L,tangent:vector(form.tangent,"Manual pipe tangent")},sectionSI:{odM,wallM}};
 if(binding.stale||!draft)throw Error("Restore and explicitly apply current UXML geometry before a geometry-backed modal run");
 const b=binding.span;
 if(draft.id!==b.geometryId||draft.revision!==b.geometryRevision||draft.source.sha256!==b.sourceSha256)fail("Applied UXML geometry identity/revision changed; reapply the selected span");
 const current=fitSpan(draft,b.segmentId,b.startSupportId,b.endSupportId);
 if(!same(current.startStationMm,b.startStationMm)||!same(current.endStationMm,b.endStationMm)||!same(current.spanMm/1000,L)||!same(current.section.odMm/1000,odM)||!same(current.section.wallMm/1000,wallM))fail("Current selected UXML span differs from FIT physical inputs");
 const seg=draft.segments.find(s=>s.id===b.segmentId)!;
 return {geometryId:draft.id,geometryRevision:draft.revision,span:{segmentId:b.segmentId,startStationM:b.startStationMm/1000,endStationM:b.endStationMm/1000,lengthM:L,sourceDigest:draft.source.sha256,tangent:unit(sub(seg.endMm!,seg.startMm))},sectionSI:{odM,wallM},selected:current,geometry:draft};
}
export function eligibleModalRows(b:ModalSpanBasis){
 return b.geometry?b.geometry.supports.filter(s=>s.acceptedHost?.segmentId===b.span.segmentId).flatMap(s=>sourceSupportRows(b.geometry!,s)).filter(r=>r.host?.segmentId===b.span.segmentId&&r.host.stationMm/1000>=b.span.startStationM-1e-9&&r.host.stationMm/1000<=b.span.endStationM+1e-9):[];
}
export function buildModalScenario(values:FieldValues,binding:GeometryBinding|undefined,draft:GeometryDraft|undefined,form:ModalForm):ModalScenario{
 const b=modalSpanBasis(values,binding,draft,form),p=vector(form.plane,"Bending transverse direction");
 if(Math.abs(dot(p,b.span.tangent))>1e-7)fail("Choose a transverse direction perpendicular to the selected pipe axis");
 if(!form.engaged)fail("Explicitly approve the equivalent bilateral operating scenario");
 if(!form.mass)fail("Choose dry or filled mass basis");
 const sourceRows=eligibleModalRows(b);
 const restraintsSI:ModalRestraint[]=form.rows.map(row=>{
  if(!row.condition||!row.basis.trim())fail("Choose each restraint's condition and document its operating basis");
  const condition=row.condition as ModalRestraint["condition"],k=condition==="spring"?numeric(row.stiffness,"Spring stiffness (N/m)"):undefined;
  if(row.source==="manual"){
    let stationM=numeric(row.station,"Manual support station (m from span start)");
    // Canonicalize round-off at endpoints after reversible SI/US conversion.
    const eps=1e-12*Math.max(1,b.span.lengthM);
    if(Math.abs(stationM)<=eps)stationM=0;if(Math.abs(stationM-b.span.lengthM)<=eps)stationM=b.span.lengthM;
    return {id:row.id,stationM,condition,stiffnessNPerM:k,basis:row.basis.trim(),source:"manual"};
  }
  const source=sourceRows.find(s=>s.rowId===row.source);
  if(!source)fail("Source restraint row not on current selected span; select a qualified row or explicit manual restraint");
  const review=reviewEngineeringChoice(source!,{geometryId:b.geometryId,geometryRevision:b.geometryRevision,rowId:row.source,transverse:p,condition:({pin:"pinned-translation",clamp:"clamped",spring:"bilateral-spring"} as const)[condition] as EngineeringChoice["condition"],stiffnessNPerM:k,engagement:"approved-equivalent-bilateral",basis:row.basis});
  let station=review.stationM-b.span.startStationM;
  if(Math.abs(station)<1e-10)station=0;if(Math.abs(station-b.span.lengthM)<1e-10)station=b.span.lengthM;
  return {id:row.id,stationM:station,condition,stiffnessNPerM:k,basis:row.basis.trim(),source:"UXML-review",sourceReview:review};
 });
 const scenario:ModalScenario={schema:"CFDEI-pipe-modal-scenario/1",geometryId:b.geometryId,geometryRevision:b.geometryRevision,scenarioRevision:form.revision,span:b.span,plane:p,sectionSI:b.sectionSI,materialSI:{youngPa:numeric(form.young,"Young modulus (Pa)"),metalDensityKgM3:numeric(form.metalDensity,"Metal density (kg/m³)")},massBasis:form.mass==="dry"?{kind:"dry"}:{kind:"filled",fluidDensityKgM3:numeric(form.fluidDensity,"Filled fluid density (kg/m³)")},restraintsSI,mesh:{maxElements:form.maxElements},engagement:"explicit-equivalent-bilateral"};
 validateScenario(scenario);return scenario;
}
// Canonical physical numeric values rounded to 12 significant figures for
// reversible SI/US conversion; identity, station and source review stay explicit.
export function modalScenarioKey(s:ModalScenario){return JSON.stringify(s,(_,v)=>typeof v==="number"&&Number.isFinite(v)?Number(v.toPrecision(12)):v);}
export function currentReceipt(receipt:ModalReceipt|null,scenario:ModalScenario|null){
 return Boolean(receipt?.status==="completed"&&receipt.solverRevision===PIPE_MODAL_REVISION&&receipt.solution&&finite(receipt.solution.modeHz)&&receipt.solution.modeHz>0&&finite(receipt.solution.residual)&&receipt.solution.residual<=RESIDUAL_LIMIT&&finite(receipt.solution.convergence)&&receipt.solution.convergence<=CONVERGENCE_LIMIT&&scenario&&receipt.scenarioKey===modalScenarioKey(scenario));
}
// Raw forms are untrusted on case import. Only typed, bounded editable fields
// are restored; no receipt or applied frequency is trusted across import/reload.
export function parseModalForm(raw:unknown):ModalForm {
 if(!raw||typeof raw!=="object")return emptyModalForm();
 const r=raw as ModalForm,txt=(x:unknown)=>typeof x==="string"&&x.length<=2000?x:"";
 const vec=(x:unknown)=>Array.isArray(x)&&x.length===3?x.map(txt):["","",""];
 const rows=Array.isArray(r.rows)?r.rows.slice(0,9).map((x,i)=>({id:"restraint-"+(i+1),source:txt(x?.source)||"manual",station:txt(x?.station),condition: (["pin","clamp","spring"].includes(x?.condition)?x.condition:"") as ModalRowForm["condition"],stiffness:txt(x?.stiffness),basis:txt(x?.basis)})):[];
 const witness=r.materialReview;const historical:ModalMaterialReview|undefined=witness?.sourceId==="ALLEIMA-3R60-PIPE-20C"&&witness.temperatureC===20&&witness.youngPa===200e9&&witness.densityKgM3===8000&&Number(r.young)===200e9&&Number(r.metalDensity)===8000?{sourceId:"ALLEIMA-3R60-PIPE-20C",temperatureC:20,youngPa:200000000000,densityKgM3:8000,state:"HISTORICAL",sourceUrl:"https://www.alleima.com/en/technical-center/material-datasheets/tube-and-pipe-seamless/alleima-3r60/"}:undefined;
 return {...(historical?{materialReview:historical}:{}),revision:Number.isSafeInteger(r.revision)&&r.revision>=0?r.revision:0,tangent:vec(r.tangent),plane:vec(r.plane),young:txt(r.young),metalDensity:txt(r.metalDensity),mass:["dry","filled"].includes(r.mass)?r.mass:"",fluidDensity:txt(r.fluidDensity),maxElements:r.maxElements===64?64:32,rows,engaged:false};
}
