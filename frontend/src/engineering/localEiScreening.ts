import {number,optional,selection,type EngineeringResult,type FieldValues} from "./values.ts";

export function aiv(v:FieldValues):EngineeringResult {
  const basis=selection(v,"pressure_basis",["absolute","gauge"] as const);
  const gamma=optional(v,"gamma",1,true);
  const critical=gamma===undefined?null:(2/(gamma+1))**(gamma/(gamma-1));
  const offset=basis==="absolute"?0:optional(v,"reference_pa",0,true);
  const values:EngineeringResult["values"]={critical_ratio:critical,p_up_abs_pa:null,p_down_abs_pa:null,
    pressure_ratio:null,ideal_nozzle:null,source_pwl_db:null,lof:null};
  if(offset===undefined)return {values,warnings:["Supply the gauge reference pressure to compare operating pressures."]};
  const up=number(v,"up_pa")+offset,down=number(v,"down_pa")+offset;
  if(up<=0||down<=0||down>up)throw Error("Require positive absolute pressures with downstream at or below upstream");
  const ratio=down/up;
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
      values.source_pwl_db=126.1+36*Math.log10((up-down)/up)+20*Math.log10(flow)+12*Math.log10(temp/molar)+(sonic==="nonsonic"?0:6);
      if(sonic==="upper_estimate")warnings.push("Sonic state unknown. Source power uses the +6 dB upper estimate.");
    }
  } catch(e) {warnings.push(String(e));}
  return {values,warnings};
}

export function transient(v:FieldValues):EngineeringResult {
  const rho=number(v,"density_kg_m3",0,true), c=number(v,"wave_speed_m_s",0,true);
  const change=number(v,"delta_velocity_m_s"), mode=selection(v,"event",["fast_bound","reservoir_ramp"] as const);
  const signed=-rho*c*change;
  const id=optional(v,"pipe_id_m",0,true);
  const values:EngineeringResult["values"]={wave_speed_m_s:c,joukowsky_dp_pa:signed,
    fast_force_n:id===undefined?null:signed*Math.PI*id**2/4,adjusted_lof:null};
  const warnings=["Joukowsky pressure is the signed instantaneous change for a one-phase model. It does not determine closure-adjusted LOF."];
  const initial=optional(v,"initial_p_abs_pa",0,true),vapor=optional(v,"p_vapor_pa",0,true);
  if(vapor!==undefined&&initial===undefined)throw Error("Absolute initial pressure required with declared vapour pressure.");
  if(initial!==undefined&&vapor!==undefined&&initial<=vapor)throw Error("One-phase model unassessed: initial absolute pressure at/below declared vapour pressure.");
  const assertPhysical=(minimum:number)=>{
    if(minimum<=0)throw Error("One-phase model unassessed: nonphysical absolute pressure "+minimum+" Pa; no engineering trace or result adopted. Review pressure, event and vapour-state basis.");
    if(vapor!==undefined&&minimum<=vapor)throw Error("One-phase model unassessed: predicted absolute pressure "+minimum+" Pa crosses declared vapour pressure "+vapor+" Pa; no engineering trace or result adopted.");
  };
  if(mode==="fast_bound"){
    if(initial!==undefined){assertPhysical(Math.min(initial,initial+signed));values.min_abs_pa=Math.min(initial,initial+signed);}
    if(initial===undefined||vapor===undefined)warnings.push("Absolute/vapour state unassessed: pressure increment is a mathematical bound, not an engineering pressure prediction.");
    return {values,warnings};
  }
  const roundTrip=2*number(v,"reach_m",0,true)/c, ramp=number(v,"ramp_s",0,true);
  const duration=number(v,"duration_s",0,true);if(initial===undefined)throw Error("initial_p_abs_pa is required");
  const reflections=Math.floor(duration/roundTrip);
  if(!Number.isFinite(reflections)||reflections>500)throw Error("Limit this reflected-wave case to 500 round trips");
  const time=new Set([0,duration]);
  for(let j=0;j<=reflections;j++){
    const t=j*roundTrip;
    time.add(t);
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
  assertPhysical(initial+minimum);if(vapor===undefined)warnings.push("Vapour pressure not supplied: absolute trace is a mathematical diagnostic, one-phase applicability unassessed.");
  Object.assign(values,{round_trip_s:roundTrip,fast_wave_dp_pa:ramp<=roundTrip?signed:null,
    dp_valve_min_pa:minimum,dp_valve_max_pa:maximum,min_abs_pa:initial+minimum});
  warnings.push("Lossless fixed reservoir and prescribed downstream velocity ramp.");
  return {values,warnings,series:[{label:"Valve pressure change (Pa) vs time (s)",x,y}]};
}

export function cavFlash(v:FieldValues):EngineeringResult {
  const up=number(v,"p_up_abs_pa",0,true),down=number(v,"p_down_abs_pa",0,true),vapor=number(v,"p_vapor_pa",0,true);
  if(down>up||vapor>=up)throw Error("Require liquid upstream above vapor pressure, with downstream at or below upstream");
  const local=optional(v,"p_local_abs_pa",0,true),fl=optional(v,"valve_fl",0,true);
  if(local!==undefined&&local>up)throw Error("Local pressure exceeds upstream pressure");
  if(fl!==undefined&&fl>1)throw Error("Valve recovery factor must be at most 1");
  const threshold=fl===undefined?null:fl**2*(up-.96*vapor);
  const ratio=threshold===null?null:(up-down)/threshold;
  const state=down<vapor?"FLASHING_POSSIBLE":local===undefined?null:
    local<vapor?"RECOVERY_CAVITATION_POSSIBLE":local===vapor?"AT_SATURATION":"ABOVE_SATURATION";
  return {values:{state,down_minus_vapor_pa:down-vapor,local_minus_vapor_pa:local===undefined?null:local-vapor,
    delta_pa:threshold,pressure_drop_over_delta:ratio,lof:ratio===null?null:ratio<1?0:down>=vapor?.7:1,fatigue_life:null},
    warnings:["Common absolute datum and vapor pressure at operating temperature are required. Use valve-specific recovery data for EI LOF."]};
}

export function sbc(v:FieldValues):EngineeringResult {
  const geo=optional(v,"geometry_score",0),loc=optional(v,"location_score",0),main=optional(v,"main_lof",0);
  const modifier=geo===undefined||loc===undefined?null:Math.min(geo,loc);
  const values:EngineeringResult["values"]={modifier,lof:modifier===null||main===undefined?null:Math.min(1.42*main,modifier),
    root_moment_nm:null,nominal_stress_pa:null,tip_displacement_m:null,first_rayleigh_hz:null,fundamental_hz:null,weld_hotspot_stress:null};
  const warnings=["Enter geometry and location scores from their applicable EI source. Cantilever stress is nominal section stress."];
  const beamKeys=["od_m","id_m","length_m","young_pa","density_kg_m3","tip_mass_kg","tip_force_n","root_constraint","distributed_added_mass_kg_m"];
  if(beamKeys.some(key=>v[key]!==undefined&&v[key]!=="")){
    try {
      selection(v,"root_constraint",["fixed"] as const);
      const od=number(v,"od_m",0,true),id=number(v,"id_m",0),length=number(v,"length_m",0,true);
      if(id>=od)throw Error("Bore must be smaller than the outside diameter");
      const e=number(v,"young_pa",0,true),rho=number(v,"density_kg_m3",0,true);
      const mass=number(v,"tip_mass_kg",0),force=number(v,"tip_force_n");
      const area=Math.PI*(od**2-id**2)/4,inertia=Math.PI*(od**4-id**4)/64;
      const added=optional(v,"distributed_added_mass_kg_m",0)??0;
      const linearMass=rho*area+added,stiffness=3*e*inertia/length**3,modalMass=mass+33/140*linearMass*length;
      // Uniform clamped Euler–Bernoulli member with point mass at free end.
      // Characteristic equation from zero tip moment and tip inertia/shear.
      const ratio=mass/(linearMass*length);
      const characteristic=(q:number)=>1+Math.cosh(q)*Math.cos(q)+ratio*q*(Math.sinh(q)*Math.cos(q)-Math.cosh(q)*Math.sin(q));
      let lo=0,hi=1.875104068712;for(let i=0;i<80;i++){const mid=(lo+hi)/2;if(characteristic(mid)>0)lo=mid;else hi=mid;}
      const beta=(lo+hi)/2,fundamental=beta*beta*Math.sqrt(e*inertia/linearMass)/(2*Math.PI*length**2);
      if(!Number.isFinite(fundamental)||fundamental<=0)throw Error("Modal frequency outside numerical range");
      Object.assign(values,{root_moment_nm:force*length,nominal_stress_pa:force*length*od/(2*inertia),
        tip_displacement_m:force/stiffness,first_rayleigh_hz:Math.sqrt(stiffness/modalMass)/(2*Math.PI),fundamental_hz:fundamental});
      warnings.push("Uniform fixed Euler–Bernoulli exact characteristic root, free tip point mass; Rayleigh retained as separately labelled historical approximation. Added distributed mass: "+(v.distributed_added_mass_kg_m===undefined||v.distributed_added_mass_kg_m===""?"not supplied (dry only)":added+" kg/m explicitly supplied."));
    }catch(e){warnings.push("Cantilever unassessed: "+String(e));}
  }
  return {values,warnings};
}
