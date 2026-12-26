// R03: the pressure-domain gate is intentionally separate from the historical
// signed linear pressure calculation. A pressure bound is not a surge solver.
import {optional,selection,type FieldValues,type EngineeringResult} from './values.ts';
export type PhaseDisposition='WITHIN_DECLARED_LIQUID_PHASE_BOUND'|'DIAGNOSTIC_ONLY'|'REVIEW_REQUIRED'|'DOMAIN_INVALID';
const present=(v:unknown)=>v!==undefined&&v!=='';
export function transientInitialPressure(v:FieldValues):number|undefined {
 const abs=optional(v,'initial_p_abs_pa'),gauge=optional(v,'initial_p_gauge_pa'),reference=optional(v,'reference_pa',0,true);
 const datum=present(v.pressure_basis)?selection(v,'pressure_basis',['absolute','gauge'] as const):undefined;
 if(datum==='gauge'){
   if(abs!==undefined)throw Error('Mixed initial absolute and gauge pressure inputs; clear absolute input');
   return gauge===undefined||reference===undefined?undefined:gauge+reference;
 }
 if(gauge!==undefined||reference!==undefined)throw Error('Gauge pressure/reference requires explicit gauge datum');
 return abs;
}
function firstAtOrBelow(x:number[],y:number[],threshold:number):number|null{
 for(let i=0;i<x.length;i++){
  if(y[i]<=threshold){
    if(i===0)return x[0];
    const a=y[i-1],b=y[i];
    return b===a?x[i]:x[i-1]+(x[i]-x[i-1])*(threshold-a)/(b-a);
  }
 }
 return null;
}
export function transientPhaseGate(v:FieldValues,initial:number|undefined,x:number[],dp:number[],fastForce:number|null){
 const vapor=optional(v,'p_vapor_pa',0,true),uncertainty=optional(v,'pressure_uncertainty_pa',0);
 const phase=present(v.phase)?selection(v,'phase',['liquid','gas','multiphase'] as const):undefined;
 const T=optional(v,'temperature_k',0,true);
 const basis=typeof v.phase_property_basis==='string'&&v.phase_property_basis.trim()!==''?v.phase_property_basis.trim():null;
 const p=initial===undefined?[]:dp.map(d=>initial+d),min=p.length?Math.min(...p):null;
 const gap=min===null||vapor===undefined?null:min-vapor;
 // Only floating-point roundoff guard, not an inferred engineering uncertainty.
 const eps=32*Number.EPSILON*Math.max(1,...p.map(Math.abs),vapor??0,uncertainty??0);
 let disposition:PhaseDisposition='DIAGNOSTIC_ONLY',reason='Missing explicit liquid phase, common pressure datum, property basis, temperature, vapor pressure or combined absolute pressure uncertainty; signed linear pressure is illustrative only.';
 if(min!==null&&min<=0){disposition='DOMAIN_INVALID';reason='The linear trace reaches nonphysical absolute pressure; the one-phase model is outside its domain.'}
 else if(phase==='multiphase'){disposition='DOMAIN_INVALID';reason='Declared multiphase operation is outside the one-phase pressure model.'}
 else if(phase==='liquid'&&gap!==null&&gap < -eps){disposition='DOMAIN_INVALID';reason='Linear absolute pressure falls below the stated vapor pressure; possible vapor formation/column separation. No valid single-phase surge or force result.'}
 else if(phase==='liquid'&&gap!==null&&gap<= (uncertainty??0)+eps){disposition='REVIEW_REQUIRED';reason='Linear minimum absolute pressure is at saturation or within declared uncertainty; one-phase applicability is not established.'}
 else if(phase==='liquid'&&present(v.pressure_basis)&&min!==null&&vapor!==undefined&&uncertainty!==undefined&&T!==undefined&&basis!==null){
   disposition='WITHIN_DECLARED_LIQUID_PHASE_BOUND';
   reason='The modeled pressure stays above stated vapor pressure plus uncertainty. This is a bounded linear diagnostic, not verified full-network surge or force adoption.';
 }else if(phase==='gas'){reason='Gas operation is outside the liquid phase-domain guard; linear signed pressure arithmetic is diagnostic only.'}
 const values:EngineeringResult['values']={
   phase_disposition:disposition,phase_reason:reason,declared_phase:phase??null,
   pressure_datum:present(v.pressure_basis)?String(v.pressure_basis):null,initial_abs_pa:initial??null,
   p_vapor_pa:vapor??null,pressure_uncertainty_pa:uncertainty??null,temperature_k:T??null,phase_property_basis:basis,
   min_abs_pa:min,vapor_margin_pa:gap,
   // The fast bound is instantaneous and has no physical time history.
   first_vapor_crossing_s:phase==='liquid'&&vapor!==undefined&&p.length&&v.event==='reservoir_ramp'?firstAtOrBelow(x,p,vapor):null,
   first_uncertain_boundary_s:phase==='liquid'&&vapor!==undefined&&uncertainty!==undefined&&p.length&&v.event==='reservoir_ramp'?firstAtOrBelow(x,p,vapor+uncertainty):null,
   diagnostic_fast_force_n:fastForce,
   fast_force_n:disposition==='WITHIN_DECLARED_LIQUID_PHASE_BOUND'?fastForce:null,
   dynamic_load_adoption:'NOT_AUTHORIZED',
 };
 if(Object.values(values).some(q=>typeof q==='number'&&!Number.isFinite(q)))throw Error('Transient pressure-domain arithmetic is nonfinite');
 return {values,warnings:[reason, 'No dynamic load adoption or engineering LOF is authorized by the pressure bound.']};
}
