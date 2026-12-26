import {number, optional, selection, close, type FieldValues, type EngineeringResult} from "./values.ts";
import {checkedEngineeringResult,finiteNumber,positiveNumber,NumericalResultError} from "./numericalResult.ts";
// Explicit refusal of lost nonzero magnitude; do not silently turn a
// positive flow into zero or an overflowing intermediate into a result.
const product=(a:number,b:number,label:string)=>{const v=finiteNumber(a*b,label);if(a!==0&&b!==0&&v===0)throw new NumericalResultError(label+" underflow");return v;};
const quotient=(a:number,b:number,label:string)=>{positiveNumber(b,label+" denominator");const v=finiteNumber(a/b,label);if(a!==0&&v===0)throw new NumericalResultError(label+" underflow");return v;};
export const supports = ["stiff", "medium_stiff", "medium", "flexible"] as const;
export type Support = typeof supports[number];
export function supportSpan(d: number, span: number): Support {
  if (!Number.isFinite(d) || !Number.isFinite(span) || d < 60 || d > 762 || span <= 0) throw Error("Span correlation: OD 60–762 mm and positive span");
  const limits = [-1.2346e-5*d*d+.020000*d+2.0563, -1.1886e-5*d*d+.025262*d+3.3601,
    -1.5968e-5*d*d+.033583*d+4.4290];
  return supports[limits.findIndex(x=>span<=x + 4*Number.EPSILON*Math.max(Math.abs(x),span))] ?? "flexible";
}
export function fv(d: number, ratio: number, support: Support, fn?: number): number {
  if (d < 60 || d > 762 || ratio <= 2) throw Error("FIT correlation outside geometry range");
  if ((support === "medium" || support === "flexible") && d > 219.1 && d < 273)
    throw Error("No medium/flexible correlation for OD >219.1 and <273 mm");
  if (fn !== undefined) {
    if (support !== "flexible" || !(fn > 1 && fn <= 3)) throw Error("Advanced flexible correlation requires 1 < fn ≤ 3 Hz");
    if (d <= 219.1) {
      const a=(.000013175*d*d-.0044213*d+12.217)*(.0529*Math.log(fn)+1);
      const b=(-.0000004622*d*d+.0002835*d-.164)*(-.1407*Math.log(fn)+1);
      return Math.exp(a*ratio**b);
    }
    return (41.21*d+49397)*fn**(.0001665*d+.84615)*ratio**(.0815*Math.log(d)-1.3842+.0191*(fn-1));
  }
  if (support==="stiff") return (446187+646*d+.000917*d**3)*ratio**(.1*Math.log(d)-1.3739);
  if (support==="medium_stiff") return (283921+370*d)*ratio**(.1106*Math.log(d)-1.501);
  if (d<=219.1) {
    const a=support==="medium"?13.1-.00475*d+.0000141*d*d:12.22-.00442*d+.0000132*d*d;
    const b=support==="medium"?-.132+.000228*d-.000000372*d*d:-.164+.000284*d-.000000462*d*d;
    return Math.exp(a*ratio**b);
  }
  return (support==="medium"?150412+209*d:49397+41.21*d)*ratio**(.0815*Math.log(d)-(support==="medium"?1.3269:1.3842));
}
// These are the legacy FIT input factors; field names and calculation output remain SI.
const fitUnitFactors:Record<string,number>={od_m:.0254,wall_m:.0254,id_m:.0254,span_m:.3048,
  density_kg_m3:16.01846337396,viscosity_pa_s:.001,velocity_m_s:.3048,mass_flow_kg_s:.45359237,
  gas_mass_kg_s:.45359237,liquid_mass_kg_s:.45359237,gas_density_kg_m3:16.01846337396,liquid_density_kg_m3:16.01846337396};
export function convertFitUnits(values:FieldValues,to:string):FieldValues {
  const from=values.units??"";
  if(!["","SI","US"].includes(String(from))||!["","SI","US"].includes(to))throw Error("units: Select a supported input unit system");
  const next:FieldValues={...values,units:to};
  if((from==="US")===(to==="US"))return next;
  for(const [key,factor] of Object.entries(fitUnitFactors)){
    if(values[key]===undefined||values[key]==="")continue;
    const n=number(values,key);
    const converted=to==="US"?n/factor:n*factor;
    if(!Number.isFinite(converted)||(n!==0&&converted===0))throw Error(key+" cannot be converted without losing its numerical value");
    next[key]=converted;
  }
  return next;
}
export function fit(v: FieldValues): EngineeringResult {
  // Conversion is explicit; stored field names and output remain SI.
  if(v.units==="US"){
    v={...v};for(const [key,factor] of Object.entries(fitUnitFactors))if(v[key]!==undefined&&v[key]!=="")v[key]=product(number(v,key),factor,key+" SI conversion");
  } else if(v.units!==undefined&&v.units!==""&&v.units!=="SI")throw Error("Select a supported input unit system");
  const od=number(v,"od_m",0,true), t=number(v,"wall_m",0,true), id=od-2*t;
  if (id<=0) throw Error("Wall leaves no internal flow area");
  const suppliedId=optional(v,"id_m",0,true);
  // Published examples contain rounded IDs; use OD/wall as canonical when within rounding.
  const warnings:string[]=[];
  if (suppliedId!==undefined && !close(id,suppliedId,0.001)) throw Error("ID contradicts OD and wall");
  if(suppliedId!==undefined && suppliedId!==id) warnings.push("Reported ID rounded; flow area uses explicit reported ID.");
  const area=positiveNumber(Math.PI*(suppliedId??id)**2/4,"FIT area");
  const phase=selection(v,"phase",["gas","liquid","multiphase"] as const);
  let mu: number | undefined;
  try { mu=optional(v,"viscosity_pa_s",0,true); }
  catch(e) { warnings.push("Viscosity unavailable: "+String(e)); }
  let mass=optional(v,"mass_flow_kg_s",0), vel=optional(v,"velocity_m_s",0);
  let rho:number;
  const phaseKeys=["gas_mass_kg_s","gas_density_kg_m3","liquid_mass_kg_s","liquid_density_kg_m3"];
  if(phase==="multiphase"&&phaseKeys.some(k=>v[k]!==undefined&&v[k]!=="")){
    const gm=number(v,"gas_mass_kg_s",0),lm=number(v,"liquid_mass_kg_s",0);
    const q=finiteNumber(quotient(gm,number(v,"gas_density_kg_m3",0,true),"gas volume flow")+quotient(lm,number(v,"liquid_density_kg_m3",0,true),"liquid volume flow"),"mixture volume flow");
    if(q<=0)throw Error("Phase flows sum to zero; supply bulk density for a zero-flow screen");
    rho=positiveNumber(quotient(finiteNumber(gm+lm,"mixture mass flow"),q,"mixture density"),"mixture density");
    if((mass!==undefined&&!close(mass,gm+lm))||(vel!==undefined&&!close(vel,q/area))||
      (v.density_kg_m3!==undefined&&v.density_kg_m3!==""&&!close(number(v,"density_kg_m3",0,true),rho)))warnings.push("Explicit phase-flow balance governs; entered bulk quantities disagree.");
    mass=finiteNumber(gm+lm,"mixture mass flow");vel=quotient(q,area,"mixture velocity");
  }else rho=number(v,"density_kg_m3",0,true);
  if (mass===undefined && vel===undefined) throw Error("Supply mass flow or velocity");
  const massPerM=positiveNumber(product(rho,area,"flow mass per metre"),"flow mass per metre");
  let u=vel??quotient(mass!,massPerM,"mass-derived velocity");
  if(mass!==undefined && vel!==undefined && !close(vel,quotient(mass,massPerM,"mass-derived velocity"))) {
    const basis=selection(v,"flow_basis",["mass_flow","velocity"] as const);
    u=basis==="mass_flow"?quotient(mass,massPerM,"mass-derived velocity"):vel;
    warnings.push("Conflicting flow entries; explicit "+basis+" governs.");
  }
  const j=product(product(rho,u,"density x velocity"),u,"FIT rho v2"), fvf=phase==="gas"?(mu===undefined?null:positiveNumber(Math.sqrt(quotient(mu,.001,"viscosity factor")),"viscosity factor")):1;
  const values:EngineeringResult["values"]={support:null, area_m2:area, velocity_m_s:u, mass_flow_kg_s:product(massPerM,u,"mass flow"),
    rho_v2_pa:j, reynolds:mu===undefined?null:quotient(product(product(rho,u,"density x velocity"),suppliedId??id,"Re numerator"),mu,"Reynolds number"), fvf, d_over_t:quotient(od,t,"OD/wall"),
    fv_pa:null, standard_lof:null, advanced_fv_pa:null, advanced_lof:null, governing_lof:null, band:"UNASSESSED"};
  try {
    const span=optional(v,"span_m",0,true);
    const support=span!==undefined?supportSpan(od*1000,span):selection(v,"support",supports);
    values.support=support;
    if(span!==undefined && v.support && v.support!==support) warnings.push("Span-derived support governs; explicit support differs.");
    const standard=positiveNumber(fv(od*1000,od/t,support),"FIT standard flow factor");
    values.fv_pa=standard;
    if(fvf===null) throw Error("Gas viscosity is required for FIT LOF");
    const lof=quotient(product(j,fvf,"FIT standard LOF numerator"),standard,"FIT standard LOF");
    values.standard_lof=lof;
    let governing=lof;values.governing_basis="standard";
    try {
    const hz=optional(v,"fn_hz",0,true),rpm=optional(v,"fn_rpm",0,true);
    if(hz!==undefined&&rpm!==undefined&&!close(hz,rpm/60,1e-6))throw Error("Natural frequency in Hz and rpm conflicts");
    const fn=hz??(rpm===undefined?undefined:rpm/60);
    if (support==="flexible" && lof>=1 && fn!==undefined && fn>1 && fn<=3) {
      const a=positiveNumber(fv(od*1000,od/t,support,fn),"FIT advanced flow factor");
      const advanced=quotient(product(j,fvf,"FIT advanced LOF numerator"),a,"FIT advanced LOF");
      values.advanced_fv_pa=a;values.advanced_lof=advanced;governing=advanced;
      values.governing_basis="advanced";
    } else {values.governing_basis="standard";if(support==="flexible"&&lof>=1)warnings.push("Advanced estimate not applicable without frequency >1 and ≤3 Hz.");}
    } catch(e) {if(e instanceof NumericalResultError)throw e;warnings.push("Advanced FIT not assessed: "+String(e));}
    values.governing_lof=governing;values.band=governing>=1?"VERY_HIGH":governing>=.5?"HIGH":governing>=.3?"MEDIUM":"LOW";
  } catch(e) {if(e instanceof NumericalResultError)throw e;warnings.push(String(e));}
  if(phase==="multiphase")warnings.push("Bulk momentum flux only; slugging/churn loads are not predicted.");
  if(!v.source) warnings.push("Input provenance not supplied; calculated with entered values.");
  return checkedEngineeringResult({values,warnings});
}

export function fitSupport(v: FieldValues): EngineeringResult {
  return {values:{support:supportSpan(number(v,"od_mm"),number(v,"span_m"))},warnings:[]};
}
