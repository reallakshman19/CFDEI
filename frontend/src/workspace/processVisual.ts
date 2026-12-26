// Display-only transforms: no new pressure, source-power, cavitation or transient solver.
import type {FieldValues,EngineeringResult} from '../engineering/values.ts';
export type ProcessMethod='AIV'|'TRANS'|'CAV_FLASH';
export const processMethods:readonly ProcessMethod[]=['AIV','TRANS','CAV_FLASH'];
export const isProcessMethod=(m:string):m is ProcessMethod=>processMethods.includes(m as ProcessMethod);
const number=(raw:unknown)=>typeof raw==='number'&&Number.isFinite(raw)?raw:typeof raw==='string'&&raw.trim()!==''&&Number.isFinite(Number(raw))?Number(raw):null;
export function rawProcess(v:FieldValues,key:string){return number(v[key]);}
export function gaugeDatum(v:FieldValues){
 const basis=v.pressure_basis,ref=number(v.reference_pa);
 return basis==='absolute'?{basis:'absolute' as const,available:true,label:'Absolute pressure · no gauge offset'}:basis==='gauge'?{basis:'gauge' as const,available:ref!==null&&ref>0,label:ref!==null&&ref>0?'Gauge pressure · explicit reference entered':'Gauge pressure · reference missing / invalid'}:{basis:null,available:false,label:'Pressure datum not selected'};
}
// This is the prescribed input history, not a simulated or measured pressure history.
export function prescribedRamp(v:FieldValues):{x:number[];y:number[]}|null{
 if(v.event!=='reservoir_ramp')return null;
 const t=number(v.ramp_s),duration=number(v.duration_s),delta=number(v.delta_velocity_m_s);
 if(t===null||duration===null||delta===null||t<=0||duration<=0)return null;
 if(duration<=t)return {x:[0,duration],y:[0,delta*(duration/t)]};
 return {x:[0,t,duration],y:[0,delta,delta]};
}
export const stationFields=['p_up_abs_pa','p_vapor_pa','p_local_abs_pa','p_down_abs_pa'] as const;
// Heights only encode explicitly entered positive station values on a common scale.
export function pressureStations(v:FieldValues){
 const rows=stationFields.map(key=>{const n=number(v[key]);return {key,value:n!==null&&n>0?n:null};});
 const max=Math.max(0,...rows.map(r=>r.value??0));return {max,rows:rows.map(r=>({...r,fraction:r.value===null||max===0?null:r.value/max}))};
}
export function currentPressureTrace(r:EngineeringResult|null){
 const s=r?.series?.find(x=>x.label==='Valve pressure change (Pa) vs time (s)');
 if(!s||s.x.length<2||s.x.length!==s.y.length||s.x.length>1100||!s.x.every(Number.isFinite)||!s.y.every(Number.isFinite)||s.x[0]!==0||s.x.some((v,i)=>i>0&&v<s.x[i-1])||s.x[s.x.length-1]<=0)return null;
 return {x:s.x,y:s.y};
}
export function plotCoordinates(series:{x:number[];y:number[]},width=410,height=120){
 const end=series.x[series.x.length-1],scale=Math.max(...series.y.map(Math.abs));
 // Scale first to avoid overflow when max/min have opposite signs.
 const yy=series.y.map(y=>scale===0?0:y/scale),min=Math.min(0,...yy),max=Math.max(0,...yy),span=max-min;
 const pos=(y:number)=>span===0?height/2:height*(max-y)/span;
 return {points:series.x.map((x,i)=>`${64+width*(x/end)},${16+pos(yy[i])}`).join(' '),zeroY:16+pos(0),min:Math.min(0,...series.y),max:Math.max(0,...series.y),end};
}
// Only presentation-side constraints on individual fields, same admitted domain as existing solver.
export function processNumericInvalid(method:ProcessMethod,key:string,raw:string,values:FieldValues):boolean{
 if(method==='TRANS'&&key==='phase_property_basis')return raw.trim()===''&&raw!=='';
 if(raw.trim()==='')return raw!=='';
 const n=Number(raw);if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw.trim())||!Number.isFinite(n))return true;
 if(method==='AIV'&&(key==='up_pa'||key==='down_pa'))return values.pressure_basis==='absolute'&&n<=0;
 if(method==='TRANS'&&['delta_velocity_m_s','initial_p_gauge_pa'].includes(key))return false;
 if(method==='TRANS'&&key==='pressure_uncertainty_pa')return n<0;
 if(method==='CAV_FLASH'&&key==='valve_fl')return n<=0||n>1;
 if(method==='AIV'&&key==='gamma')return n<=1;
 return n<=0;
}
