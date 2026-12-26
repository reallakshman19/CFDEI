import {number,optional,selection,type EngineeringResult,type FieldValues} from "./values.ts";
import {checkedEngineeringResult,finiteNumber,positiveNumber,NumericalResultError} from "./numericalResult.ts";
import {physicalCavitation} from "./cavitationDisposition.ts";
import {transientInitialPressure,transientPhaseGate} from "./transientPhase.ts";

export function aiv(v:FieldValues):EngineeringResult {
  const basis=selection(v,"pressure_basis",["absolute","gauge"] as const);
  const gamma=optional(v,"gamma",1,true);
  const critical=gamma===undefined?null:positiveNumber(Math.exp(-gamma/(gamma-1)*Math.log1p((gamma-1)/2)),"ideal nozzle critical pressure ratio");
  const offset=basis==="absolute"?0:optional(v,"reference_pa",0,true);
  const values:EngineeringResult["values"]={critical_ratio:critical,p_up_abs_pa:null,p_down_abs_pa:null,
    pressure_ratio:null,ideal_nozzle:null,source_pwl_db:null,lof:null};
  if(offset===undefined)return {values,warnings:["Supply the gauge reference pressure to compare operating pressures."]};
  const rawUp=number(v,"up_pa"),rawDown=number(v,"down_pa");
  const up=finiteNumber(rawUp+offset,"AIV absolute upstream pressure"),down=finiteNumber(rawDown+offset,"AIV absolute downstream pressure");
  if(rawUp!==rawDown&&up===down)throw new NumericalResultError("pressure datum conversion lost the declared pressure difference");
  if(up<=0||down<=0||down>up)throw Error("Require positive absolute pressures with downstream at or below upstream");
  const ratio=positiveNumber(down/up,"AIV absolute pressure ratio");
  Object.assign(values,{p_up_abs_pa:up,p_down_abs_pa:down,pressure_ratio:ratio,
    ideal_nozzle:critical===null?null:Math.abs(ratio-critical)<=1e-12?"boundary":ratio<critical?"choked":"subcritical"});
  const warnings=["The ideal nozzle pressure ratio and the EI gas-device source power are separate screening observables."];
  try {
    const flow=optional(v,"mass_kg_s",0,true), temp=optional(v,"temperature_k",0,true),
      molar=optional(v,"molar_mass_kg_kmol",0,true);
    if(flow===undefined||temp===undefined||molar===undefined||up===down) {
      warnings.push("Source power requires gas mass flow, temperature, molar mass and a positive pressure drop.");
    } else {
      const sonic=selection(v,"sonic_factor",["nonsonic","sonic","upper_estimate"] as const);
      // Compute logs without ratios spanning unsupported numerical range.
      // Domain witness rejects unrepresentable ratios rather than silently
      // extrapolating the source model far outside finite arithmetic.
      const drop=positiveNumber(up-down,"AIV pressure drop");
      positiveNumber(drop/up,"AIV fractional pressure drop");
      positiveNumber(temp/molar,"AIV temperature/molar ratio");
      values.source_pwl_db=finiteNumber(126.1+36*(Math.log10(drop)-Math.log10(up))+20*Math.log10(flow)+12*(Math.log10(temp)-Math.log10(molar))+(sonic==="nonsonic"?0:6),"AIV source PWL");
      if(sonic==="upper_estimate")warnings.push("Sonic state unknown. Source power uses the +6 dB upper estimate.");
    }
  } catch(e) {if(e instanceof NumericalResultError)throw e;warnings.push(String(e));}
  return checkedEngineeringResult({values,warnings});
}

export function transient(v:FieldValues):EngineeringResult {
  const rho=number(v,"density_kg_m3",0,true), c=number(v,"wave_speed_m_s",0,true);
  const change=number(v,"delta_velocity_m_s"), mode=selection(v,"event",["fast_bound","reservoir_ramp"] as const);
  const signed=-rho*c*change,initial=transientInitialPressure(v);
  const id=optional(v,"pipe_id_m",0,true),force=id===undefined?null:signed*Math.PI*id**2/4;
  if(!Number.isFinite(signed)||force!==null&&!Number.isFinite(force))throw Error("Transient calculation outside finite numerical domain");
  const values:EngineeringResult["values"]={wave_speed_m_s:c,joukowsky_dp_pa:signed,adjusted_lof:null};
  const warnings=["Joukowsky pressure is the signed instantaneous diagnostic change for a one-phase model. It does not determine closure-adjusted LOF."];
  if(mode==="fast_bound"){
    const gate=transientPhaseGate(v,initial,[0,0],[0,signed],force);
    return {values:{...values,...gate.values},warnings:[...warnings,...gate.warnings]};
  }
  const roundTrip=2*number(v,"reach_m",0,true)/c, ramp=number(v,"ramp_s",0,true);
  const duration=number(v,"duration_s",0,true);
  if(initial===undefined)throw Error("Initial absolute pressure or explicit gauge pressure plus absolute reference required for reflected trace");
  const reflections=Math.floor(duration/roundTrip);
  if(!Number.isFinite(reflections)||reflections>500)throw Error("Limit this reflected-wave case to 500 round trips");
  // This prescribed-ramp superposition is piecewise linear. Including every
  // ramp/reflection breakpoint plus both ends exactly bounds its valve trace.
  const time=new Set([0,duration]);
  for(let j=0;j<=reflections;j++){
    const t=j*roundTrip;
    if(t<=duration)time.add(t);
    if(t+ramp<=duration)time.add(t+ramp);
  }
  const x=[...time].sort((a,b)=>a-b);
  const rampChange=(t:number)=>change*Math.min(1,Math.max(0,t/ramp));
  const y=x.map(t=>{
    let reflected=0;
    for(let j=1;j<=reflections&&j*roundTrip<=t;j++)
      reflected+=(j%2?1:-1)*rampChange(t-j*roundTrip);
    return rho*c*(2*reflected-rampChange(t));
  });
  const minimum=Math.min(...y),maximum=Math.max(...y);
  if(y.some(a=>!Number.isFinite(a)))throw Error("Transient pressure trace is nonfinite");
  Object.assign(values,{round_trip_s:roundTrip,fast_wave_dp_pa:ramp<=roundTrip?signed:null,
    dp_valve_min_pa:minimum,dp_valve_max_pa:maximum});
  warnings.push("Lossless fixed reservoir and prescribed downstream velocity ramp; computed extrema and interpolated first vapor-boundary crossing are valve-only diagnostics.");
  const gate=transientPhaseGate(v,initial,x,y,force);
  return {values:{...values,...gate.values},warnings:[...warnings,...gate.warnings],series:[{label:"Valve pressure change (Pa) vs time (s)",x,y}]};
}

/** Stale/imported pre-R03 values must never regain current-result status. */
export function validTransientResult(v:FieldValues,result:EngineeringResult):boolean{
 try{const expected=transient(v);return JSON.stringify(expected)===JSON.stringify(result);}
 catch{return false;}
}

export function cavFlash(v:FieldValues):EngineeringResult {
  if(v.pressure_basis!==undefined&&v.pressure_basis!==''&&v.pressure_basis!=='absolute'||v.phase!==undefined&&v.phase!==''&&v.phase!=='liquid')throw Error("Cavitation model requires declared liquid and common absolute pressures");
  const up=number(v,"p_up_abs_pa",0,true),down=number(v,"p_down_abs_pa",0),vapor=number(v,"p_vapor_pa",0,true);
  const local=optional(v,"p_local_abs_pa",0),fl=optional(v,"valve_fl",0,true),uncertainty=optional(v,"pressure_uncertainty_pa",0);
  if(fl!==undefined&&fl>1)throw Error("Valve recovery factor must be at most 1");
  const restriction=v.device_kind==='restriction';
  if(restriction&&fl!==undefined)throw Error("Restriction cannot carry valve FL");
  const threshold=restriction?up-vapor:fl===undefined?null:fl**2*(up-.96*vapor);
  const ratio=threshold===null?null:(up-down)/threshold;
  const historical=ratio===null?null:ratio<1-1e-12?0:down>=vapor*(1-1e-12)?.7:1;
  const physical=physicalCavitation(up,down,vapor,local,uncertainty,historical);
  if(ratio!==null&&(!Number.isFinite(ratio)||threshold!<=0))throw Error("Invalid critical pressure drop");
  // Retain legacy state labels for read-only compatibility, with the typed
  // physical regime/disposition as authoritative and generic LOF withheld.
  const state=physical.physicalRegime==='POSSIBLE_FLASHING'?'FLASHING_POSSIBLE':physical.physicalRegime==='POSSIBLE_RECOVERY_CAVITATION'?'RECOVERY_CAVITATION_POSSIBLE':physical.physicalRegime==='SATURATION_BOUNDARY_UNCERTAIN'?'AT_SATURATION':physical.physicalRegime==='NO_SUBSATURATION_AT_DECLARED_STATIONS'?'ABOVE_SATURATION':null;
  return {values:{state,physical_regime:physical.physicalRegime,disposition:physical.disposition,physical_reason:physical.reason,pressure_uncertainty_pa:physical.uncertaintyPa,sbc_review:physical.sbcReviewIndicated?'REVIEW_REQUIRED':'NOT_INDICATED_BY_THIS_DIAGNOSTIC',engineering_safety:'NOT_ASSESSED',down_minus_vapor_pa:down-vapor,local_minus_vapor_pa:local===undefined?null:local-vapor,
    delta_pa:threshold,pressure_drop_over_delta:ratio,historical_candidate_lof:historical,lof:null,fatigue_life:null},
    warnings:["Common absolute datum and vapor pressure at operating temperature are required. Historical valve-specific T2.9 candidate arithmetic is non-governing.",physical.reason]};
}

export function sbc(v:FieldValues):EngineeringResult {
  const geo=optional(v,"geometry_score",0),loc=optional(v,"location_score",0),main=optional(v,"main_lof",0);
  const modifier=geo===undefined||loc===undefined?null:Math.min(geo,loc);
  const values:EngineeringResult["values"]={modifier,lof:modifier===null||main===undefined?null:Math.min(1.42*main,modifier),
    root_moment_nm:null,nominal_stress_pa:null,tip_displacement_m:null,first_rayleigh_hz:null,weld_hotspot_stress:null};
  const warnings=["Enter geometry and location scores from their applicable EI source. Cantilever stress is nominal section stress."];
  const beamKeys=["od_m","id_m","length_m","young_pa","density_kg_m3","tip_mass_kg","tip_force_n"];
  if(beamKeys.some(key=>v[key]!==undefined&&v[key]!=="")){
    try {
      const od=number(v,"od_m",0,true),id=number(v,"id_m",0),length=number(v,"length_m",0,true);
      if(id>=od)throw Error("Bore must be smaller than the outside diameter");
      const e=number(v,"young_pa",0,true),rho=number(v,"density_kg_m3",0,true);
      const mass=number(v,"tip_mass_kg",0),force=number(v,"tip_force_n");
      const area=Math.PI*(od**2-id**2)/4,inertia=Math.PI*(od**4-id**4)/64;
      const stiffness=3*e*inertia/length**3,modalMass=mass+33/140*rho*area*length;
      Object.assign(values,{root_moment_nm:force*length,nominal_stress_pa:force*length*od/(2*inertia),
        tip_displacement_m:force/stiffness,first_rayleigh_hz:Math.sqrt(stiffness/modalMass)/(2*Math.PI)});
    }catch(e){warnings.push("Cantilever unassessed: "+String(e));}
  }
  return {values,warnings};
}
