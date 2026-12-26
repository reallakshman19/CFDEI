import {number,optional,selection,type FieldValues,type EngineeringResult} from "./values.ts";
// EI 2008 T4.2 and D.2.6, distinct from ASME PTC 19.3 TW-2016.
// R04 containment only. The conservative local Reynolds interval is NOT a
// verified EI applicability envelope or a claim of vortex formation within it.
// Broader controlled-source applicability remains explicitly held.
export const TW_WAKE_CONTAINMENT={version:"R04-TW-wake-domain/1",minimumReynolds:100,maximumReynolds:1e7} as const;
const outside=(reason:string):never=>{throw Error("OUT_OF_DOMAIN: "+reason+"; no thermowell wake frequency, ratio or LOF assessed");};
export function eiTw(v:FieldValues):EngineeringResult{
  const L=number(v,"length_m",0,true),D=number(v,"root_od_m",0,true),B=number(v,"tip_od_m",0,true),d=number(v,"bore_m",0);
  const E=number(v,"young_pa",0,true),rho=number(v,"solid_density",0,true);
  const fRho=number(v,"density_kg_m3",0,true),mu=number(v,"viscosity_pa_s",0,true),U=number(v,"velocity_m_s",0);
  const shape=selection(v,"shape",["straight","tapered","stepped"] as const);
  const mount=selection(v,"parent_schedule",["160+","80–159","40–79","below40"] as const);
  const gusset=selection(v,"gussets",["yes","no"] as const);
  const factors={"160+":[.96,.98],"80–159":[.93,.96],"40–79":[.85,.93],"below40":[.42,.85]};
  const fm=factors[mount][gusset==="yes"?1:0];
  if(d>=B||B>D)throw Error("Invalid thermowell profile");
  let fn:number;
  if(shape==="straight"){
    if(D!==B)throw Error("Straight shape requires equal OD");
    fn=3.516/(2*Math.PI*L**2)*Math.sqrt(E*(D**2+d**2)/(16*rho));
  } else if(shape==="tapered"){
    const k=B/D,delta=d/D;
    const a=k**4+5*k**3+15*k*k+35*k+70-126*delta**4;
    const b=5353*k*k+2142*k+513-8008*delta*delta;
    if(![a,b].every(x=>Number.isFinite(x)&&x>0))outside("Tapered correlation is not defined for this geometry");
    fn=1.12*D/L**2*Math.sqrt(E/rho*a/b);
  } else {
    const step=optional(v,"reduced_length_m",0,true);
    if(step===undefined||step>=L)throw Error("Supply reduced step length below total length");
    const avg=(D*(L-step)+B*step)/L;
    fn=.14*avg/L**2*Math.sqrt(E*(1+(d/avg)**2)/rho);
  }
  if(![fn,fn*fm].every(x=>Number.isFinite(x)&&x>0))outside("Invalid historical structural frequency");
  const historical="Historical EI T4 screening, not ASME PTC 19.3 TW-2016. No local stress, pressure, fatigue or actual coupled mode conclusion.";
  if(U===0)return {values:{dry_structural_hz:fn,parent_wall_modifier:fm,mounted_frequency_hz:fn*fm,reynolds:0,strouhal:null,
    excitation_hz:0,frequency_ratio:null,lof:null,wake_status:"NO_DECLARED_FLOW",wake_domain:TW_WAKE_CONTAINMENT.version},
    warnings:[historical,"Exactly zero declared velocity: no flow-excitation frequency is assessed; no governing LOF or safety conclusion. Other excitation mechanisms are not assessed."]};
  const re=fRho*U*B/mu;
  if(!Number.isFinite(re)||re<TW_WAKE_CONTAINMENT.minimumReynolds||re>TW_WAKE_CONTAINMENT.maximumReynolds)outside("Nonzero-flow Reynolds number "+re+" is outside the conservative R04 local containment interval ["+TW_WAKE_CONTAINMENT.minimumReynolds+", "+TW_WAKE_CONTAINMENT.maximumReynolds+"]; controlled method applicability requires separate source review");
  const st=.184+.012*Math.log10(re),fs=st*U/B,ratio=fs/(fn*fm);
  if(![st,fs,ratio].every(x=>Number.isFinite(x)&&x>0))outside("Nonfinite or nonpositive candidate wake quantity");
  return {values:{dry_structural_hz:fn,parent_wall_modifier:fm,mounted_frequency_hz:fn*fm,reynolds:re,strouhal:st,
    excitation_hz:fs,frequency_ratio:ratio,lof:ratio>=.8?1:.29,wake_status:"CANDIDATE_SCREEN_ONLY",wake_domain:TW_WAKE_CONTAINMENT.version},
    warnings:[historical,"Within the R04 local numerical/wake containment interval only; historical EI correlation authority and full Reynolds/profile applicability are not independently qualified."]};
}
