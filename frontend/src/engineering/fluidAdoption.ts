import type {Method} from './runner.ts';
import type {FieldValues} from './values.ts';
import {convertFitUnits} from './fit.ts';
export type FluidState={fluid:string;phase:'gas'|'liquid';T_K:number;P_MPa_abs:number};
export type FluidReceipt={schema:'CFDEI-R5-fluid-property/1';provenance:{engine:string;version:string;gitRevision:string;domainRevision:string;referenceSource:string;referenceUrl:string;wasmSha256:string;jsSha256:string};input:FluidState & {P_abs_pa:number};eosPhase:string;properties:{density_kg_m3:number;viscosity_pa_s:number;sound_speed_m_s:number;molar_mass_kg_kmol:number;vapor_pressure_pa:number|null};limitations:string[]};
export type FluidAdoption={schema:'CFDEI-R6-fluid-adoption/1';receipt:FluidReceipt;applied:FieldValues;manual:FieldValues;method:Method;basis:string};
export const FLUID_METHODS:readonly Method[]=['FIT','FIP_EI','TW_EI','AIV','TRANS','CAV_FLASH'];
export const sampledBasis='R5 five-point samples per pure fluid; not exhaustive validation, plant qualification or mixture properties.';
const fields:Partial<Record<Method,Record<string,keyof FluidReceipt['properties']>>>={FIT:{density_kg_m3:'density_kg_m3',viscosity_pa_s:'viscosity_pa_s'},FIP_EI:{density_kg_m3:'density_kg_m3',viscosity_pa_s:'viscosity_pa_s',sound_m_s:'sound_speed_m_s'},TW_EI:{density_kg_m3:'density_kg_m3',viscosity_pa_s:'viscosity_pa_s'},AIV:{molar_mass_kg_kmol:'molar_mass_kg_kmol'},TRANS:{density_kg_m3:'density_kg_m3'},CAV_FLASH:{p_vapor_pa:'vapor_pressure_pa'}};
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
 if(method==='TRANS'&&values.event==='reservoir_ramp'){const initial=values.pressure_basis==='gauge'?Number(values.initial_p_gauge_pa)+Number(values.reference_pa):values.initial_p_abs_pa;if(!near(initial,P))throw Error('Transient property state must match entered initial absolute pressure.');if(values.temperature_k!==undefined&&values.temperature_k!==''&&!near(values.temperature_k,state.T_K))throw Error('Transient property state must match entered operating temperature.');}
}
export function adoptFluid(method:Method,values:FieldValues,r:FluidReceipt):FluidAdoption{
 checkFluidState(method,values,r.input);const map=fields[method]!;const applied:FieldValues={},manual:FieldValues={};
 for(const [dest,source] of Object.entries(map)){const value=r.properties[source];if(typeof value!=='number'||!Number.isFinite(value)||value<=0)throw Error('Unavailable admitted property: '+source);applied[dest]=value;manual[dest]=values[dest];}
 const overlay=method==='FIT'&&values.units==='US'?convertFitUnits({units:'SI',...applied},'US'):applied;
 if(method==='FIT')delete overlay.units;
 return {schema:'CFDEI-R6-fluid-adoption/1',method,receipt:r,applied:overlay,manual,basis:sampledBasis+' Only named fluid fields are transferred; no wave speed, structural mass, modal mass, flow, or other defaults.'};
}
