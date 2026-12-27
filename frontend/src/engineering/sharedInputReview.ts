// Explicit UI transfer between compatible scalar methods. Values remain
// declared inputs; no results, catalog bindings, fluid/FEA overlays, unknown
// dimensions, pressure datums, or inferred operating cases are transferred.
import type {Method} from './runner.ts';
import type {FieldValues} from './values.ts';
import {convertFitUnits} from './fit.ts';
import {close} from './values.ts';
import type {FitMainWitness} from "./sourcePropertyReview";
export type SharedInputSource={method:Method;caseId:string;name?:string;inputs:FieldValues;origin?:string;fitMain?:FitMainWitness};
export type SharedInputRow={key:string;sourceKey:string;value:number|string;previous:FieldValues[string];basis:string};
const finite=(x:unknown)=>x!==undefined&&x!==null&&String(x).trim()!==''&&Number.isFinite(Number(x));
const valid=(x:unknown)=>finite(x)&&Number(x)>=0;
const physical=(x:unknown)=>valid(x)&&Number(x)>0;
const sourceFits=(m:Method)=>m==='FIT'||m==='FIT_SUPPORT';
const tw=(m:Method)=>m==='TW'||m==='TW_EI';
const fip=(m:Method)=>m==='FIP_EI'||m==='FIP';
export function reviewSharedInputs(source:SharedInputSource,target:Method,current:FieldValues):SharedInputRow[]{
 const rows:SharedInputRow[]=[],s=source.inputs;
 let canonical=s;
 if(source.method==='FIT'&&s.units==='US'){try{canonical=convertFitUnits(s,'SI')}catch{return []}}
 if(target===source.method)return [];
 const add=(key:string,sourceKey:string,value:number|string|undefined,basis:string)=>{
  if(value===undefined)return;
  let x=value;
  if(target==='FIT'&&current.units==='US'&&typeof x==='number'){try{x=Number(convertFitUnits({units:'SI',[key]:x},'US')[key])}catch{return}}
  if(String(current[key]??'')===String(x)||finite(current[key])&&typeof x==='number'&&Number(current[key])===x)return;
  rows.push({key,sourceKey,value:x,previous:current[key],basis});
 };
 const direct=(key:string,nonnegative=false)=>{const v=canonical[key];if((nonnegative?valid:physical)(v))add(key,key,Number(v),'Same explicitly declared quantity; confirm equivalent case/geometry and state.')};
 if(sourceFits(source.method)&&sourceFits(target)){
  if(source.method==='FIT'&&target==='FIT_SUPPORT'&&physical(canonical.od_m))add('od_mm','od_m',Number(canonical.od_m)*1000,'Exact m to mm conversion');
  if(source.method==='FIT_SUPPORT'&&target==='FIT'&&physical(canonical.od_mm))add('od_m','od_mm',Number(canonical.od_mm)/1000,'Exact mm to m conversion');
  direct('span_m');
 }
 if(source.method==='FIT'&&target==='FIP_EI'){
  // Main-pipe ID is distinct from branch ID. Only declared, compatible source
  // geometry may be used; a contradictory reported ID is never trusted.
  const od=canonical.od_m,t=canonical.wall_m,id=canonical.id_m;
  if(physical(od)&&physical(t)&&Number(od)>2*Number(t)){
   const geometric=Number(od)-2*Number(t);
   if(id===undefined||id==='')add('main_id_m','od_m, wall_m',geometric,'Explicit geometry calculation OD − 2 × wall; main bore only');
   else if(physical(id)&&close(Number(id),geometric,.001))add('main_id_m','id_m',Number(id),'Explicit reported main ID consistent with OD/wall');
  }
  if(canonical.phase==='gas'){direct('density_kg_m3');direct('viscosity_pa_s');direct('velocity_m_s',true)}
 }
 if(fip(source.method)&&fip(target)){
  for(const k of ['length_m','diameter_m','sound_m_s','density_kg_m3'])direct(k);
  direct('velocity_m_s',true);
  // A simple acoustic network has no main ID or viscosity authority.
 }
 if(tw(source.method)&&tw(target)){
  for(const k of ['length_m','root_od_m','tip_od_m','young_pa','solid_density'])direct(k);
  direct('bore_m',true);direct('velocity_m_s',true);
  const shape=source.method==='TW_EI'?canonical.shape:canonical.geometry;
  if(shape==='stepped'||shape==='tapered'){add(target==='TW_EI'?'shape':'geometry',source.method==='TW_EI'?'shape':'geometry',shape,'Same explicit stepped or tapered geometry');if(shape==='stepped')direct('reduced_length_m')}
  if(source.method==='TW_EI'&&shape==='straight'&&physical(canonical.root_od_m)&&Number(canonical.root_od_m)===Number(canonical.tip_od_m))add('geometry','shape','tapered','Beam equal root/tip is the existing uniform solution; no mounting or mass assumed.');
 }
 return rows;
}
