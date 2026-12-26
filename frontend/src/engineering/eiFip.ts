import {number,type FieldValues,type EngineeringResult} from "./values.ts";
// Source: EI AVIFF Jan 2008, T2.6, flowchart T2-4 and D.2.2.
// Only an individual simple closed-ended gas sidebranch; no physical lock-in assertion.
export function eiFip(v:FieldValues):EngineeringResult{
  const rho=number(v,"density_kg_m3",0,true),u=number(v,"velocity_m_s",0);
  const mu=number(v,"viscosity_pa_s",0,true),c=number(v,"sound_m_s",0,true);
  const main=number(v,"main_id_m",0,true),branch=number(v,"diameter_m",0,true),l=number(v,"length_m",0,true);
  if(branch>main)throw Error("OUT_OF_DOMAIN: Branch ID exceeds main-line ID; no EI LOF");
  if(u>=c)throw Error("OUT_OF_DOMAIN: Velocity at/above sound speed; no EI LOF");
  const re=rho*u*main/mu, dcrit=u===0?null:Math.sqrt(400/(Math.PI*rho*u*u));
  const fa=.206*c/l;
  if(!Number.isFinite(re)||u>0&&!(re>0)||dcrit!==null&&(!Number.isFinite(dcrit)||dcrit<=0)||!Number.isFinite(fa)||fa<=0)throw Error("OUT_OF_DOMAIN: Nonfinite EI screening intermediate");
  const values:EngineeringResult["values"]={reynolds:re,critical_diameter_m:dcrit,acoustic_hz:fa,
    strouhal:null,excitation_hz:null,frequency_ratio:null,lof:null};
  const warnings=["EI 2008 T2.6 empirical screening for a simple closed-ended gas sidebranch; not a measured resonance or amplitude."];
  if(dcrit===null||branch<dcrit){values.lof=.2;values.basis="below critical branch diameter";return {values,warnings};}
  const dr=branch/main;
  const st=re>1.6e7?.467*dr**.316:.420*dr**.316*(u/c)**(-.083)*(re/1e6)**(-.065)*(Math.abs(dr-1)<=1e-10?2:1);
  const fe=st*u/branch,ratio=fe/fa;
  if(![st,fe,ratio].every(x=>Number.isFinite(x)&&x>0))throw Error("OUT_OF_DOMAIN: Invalid EI excitation or frequency ratio");
  Object.assign(values,{strouhal:st,excitation_hz:fe,frequency_ratio:ratio,lof:ratio>=1?1:.29,basis:re>1.6e7?"high Reynolds":"standard Reynolds"});
  return {values,warnings};
}
