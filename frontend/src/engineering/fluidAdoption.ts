import type {Method} from './runner.ts';
import type {FieldValues} from './values.ts';
import {convertFitUnits} from './fit.ts';
export type FluidState={fluid:string;phase:'gas'|'liquid';T_K:number;P_MPa_abs:number};
export type FluidReceipt={schema:'CFDEI-R5-fluid-property/1';provenance:{engine:string;version:string;gitRevision:string;domainRevision:string;referenceSource:string;referenceUrl:string;wasmSha256:string;jsSha256:string};input:FluidState & {P_abs_pa:number};eosPhase:string;properties:{density_kg_m3:number;viscosity_pa_s:number;sound_speed_m_s:number;molar_mass_kg_kmol:number;vapor_pressure_pa:number|null};limitations:string[]};
export type FluidAdoption={schema:'CFDEI-R6-fluid-adoption/1';receipt:FluidReceipt;applied:FieldValues;manual:FieldValues;method:Method;basis:string};
export const FLUID_METHODS:readonly Method[]=['FIT','FIP_EI','FIP','TW_EI','AIV','TRANS','CAV_FLASH'];
export const sampledBasis='R5 five-point samples per pure fluid; not exhaustive validation, plant qualification or mixture properties.';
const fields:Partial<Record<Method,Record<string,keyof FluidReceipt['properties']>>>={FIT:{density_kg_m3:'density_kg_m3',viscosity_pa_s:'viscosity_pa_s'},FIP_EI:{density_kg_m3:'density_kg_m3',viscosity_pa_s:'viscosity_pa_s',sound_m_s:'sound_speed_m_s'},FIP:{density_kg_m3:'density_kg_m3',sound_m_s:'sound_speed_m_s'},TW_EI:{density_kg_m3:'density_kg_m3',viscosity_pa_s:'viscosity_pa_s'},AIV:{molar_mass_kg_kmol:'molar_mass_kg_kmol'},TRANS:{density_kg_m3:'density_kg_m3'},CAV_FLASH:{p_vapor_pa:'vapor_pressure_pa'}};
const finite=(n:unknown)=>typeof n==='number'&&Number.isFinite(n);
const near=(a:unknown,b:number)=>a!==undefined&&a!==''&&Number.isFinite(Number(a))&&Math.abs(Number(a)-b)<=1e-8*Math.max(1,b);
export function checkFluidState(method:Method,values:FieldValues,state:FluidState){
 if(!FLUID_METHODS.includes(method)||!fields[method])throw Error('No admitted fluid transfer for this method.');
 if(!finite(state.T_K)||!finite(state.P_MPa_abs)||state.T_K<=0||state.P_MPa_abs<=0||!['gas','liquid'].includes(state.phase))throw Error('Enter finite positive absolute T/P and explicit phase.');
 if(method==='FIT'&&(values.phase!==state.phase||!['SI','US'].includes(String(values.units))))throw Error('FIT requires explicit matching single phase and SI/US units.');
 if(['FIP_EI','AIV'].includes(method)&&state.phase!=='gas'||['TRANS','CAV_FLASH'].includes(method)&&state.phase!=='liquid')throw Error('Declared phase incompatible with method.');
 const P=state.P_MPa_abs*1e6;
 if(method==='AIV'){
  const datum=values.pressure_basis;const up=Number(values.up_pa)+(datum==='gauge'?Number(values.reference_pa):0);
  if(!['absolute','gauge'].includes(String(datum))||!near(values.temperature_k,state.T_K)||values.up_pa===undefined||values.up_pa===''||datum==='gauge'&&(!Number.isFinite(Number(values.reference_pa))||Number(values.reference_pa)<=0)||!near(up,P))throw Error('AIV property state must match entered gas temperature and upstream absolute pressure.');
 }
 if(method==='CAV_FLASH'&&!near(values.p_up_abs_pa,P))throw Error('Cavitation property state must match entered upstream absolute pressure.');
 if(method==='TRANS'){
  const present=(key:string)=>values[key]!==undefined&&values[key]!=='';
  if(present('phase')&&values.phase!=='liquid')throw Error('Transient property adoption requires matching declared liquid phase.');
  const initial=declaredAbsoluteState(method,values).pressure;
  if(values.event==='reservoir_ramp'||present('initial_p_abs_pa')||present('initial_p_gauge_pa')||present('reference_pa')){
   if(initial===undefined||!near(initial,P))throw Error('Transient property state must match entered initial absolute pressure and explicit datum.');
  }
  if(present('temperature_k')&&!near(values.temperature_k,state.T_K))throw Error('Transient property state must match entered operating temperature.');
 }
}
export function declaredAbsoluteState(method:Method,values:FieldValues):{temperature?:number;pressure?:number}{
 const num=(key:string)=>values[key]!==undefined&&String(values[key]).trim()!==''&&Number.isFinite(Number(values[key]))?Number(values[key]):undefined;
 const T=num('temperature_k');let P:number|undefined;
 if(method==='AIV'){
  const up=num('up_pa'),ref=num('reference_pa');
  if(values.pressure_basis==='absolute')P=up;
  else if(values.pressure_basis==='gauge'&&up!==undefined&&ref!==undefined&&ref>0)P=up+ref;
 }else if(method==='TRANS'){
  const abs=num('initial_p_abs_pa'),gauge=num('initial_p_gauge_pa'),ref=num('reference_pa');
  if(values.pressure_basis==='absolute'&&gauge===undefined&&ref===undefined)P=abs;
  else if(values.pressure_basis==='gauge'&&abs===undefined&&gauge!==undefined&&ref!==undefined&&ref>0)P=gauge+ref;
 }else if(method==='CAV_FLASH')P=num('p_up_abs_pa');
 return {temperature:T!==undefined&&T>0?T:undefined,pressure:P!==undefined&&P>0?P:undefined};
}
export function adoptFluid(method:Method,values:FieldValues,r:FluidReceipt):FluidAdoption{
 checkFluidState(method,values,r.input);const map={...fields[method]!};
 // Vapor pressure is admissible only for an explicitly declared, matching
 // liquid phase guard. It is never a wave speed, datum, or uncertainty.
 if(method==='TRANS'){
  const stated=declaredAbsoluteState(method,values);
  if(values.phase==='liquid'&&stated.temperature!==undefined&&stated.pressure!==undefined&&near(stated.temperature,r.input.T_K)&&near(stated.pressure,r.input.P_abs_pa)&&typeof r.properties.vapor_pressure_pa==='number'&&r.properties.vapor_pressure_pa>0)map.p_vapor_pa='vapor_pressure_pa';
 }
 const applied:FieldValues={},manual:FieldValues={};
 for(const [dest,source] of Object.entries(map)){const value=r.properties[source];if(typeof value!=='number'||!Number.isFinite(value)||value<=0)throw Error('Unavailable admitted property: '+source);applied[dest]=value;manual[dest]=values[dest];}
 const overlay=method==='FIT'&&values.units==='US'?convertFitUnits({units:'SI',...applied},'US'):applied;
 if(method==='FIT')delete overlay.units;
 return {schema:'CFDEI-R6-fluid-adoption/1',method,receipt:r,applied:overlay,manual,basis:sampledBasis+' Only named fluid fields are transferred; no wave speed, structural mass, modal mass, flow, or other defaults.'};
}
