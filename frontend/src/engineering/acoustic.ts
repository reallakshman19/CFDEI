import {number, optional, integer, selection, type FieldValues, type EngineeringResult} from "./values.ts";
import {forcedAcoustic} from "./impedance.ts";
export type Segment={length_m:number; area_m2:number; density_kg_m3:number; sound_m_s:number};
export type End="open"|"rigid";
function terminal(f:number, segments:Segment[], left:End,right:End) {
  const z0=segments[0].density_kg_m3*segments[0].sound_m_s/segments[0].area_m2;
  let p=left==="open"?0:1, q=left==="open"?1:0;
  for(const s of segments){
    const z=s.density_kg_m3*s.sound_m_s/s.area_m2/z0, a=2*Math.PI*f*s.length_m/s.sound_m_s;
    const c=Math.cos(a), sn=Math.sin(a);
    [p,q]=[c*p-z*sn*q, sn*p/z+c*q];
  }
  return right==="open"?p:q;
}
export function acousticModes(segments:Segment[], left:End,right:End,count:number) {
  if(!segments.length || segments.length>30 || segments.some(s=>Object.values(s).some(x=>!Number.isFinite(x)||x<=0)))throw Error("Invalid acoustic segments");
  const tau=segments.reduce((a,s)=>a+s.length_m/s.sound_m_s,0), step=1/(128*tau);
  const modes:number[]=[];let lo=step*1e-5, a=terminal(lo,segments,left,right);
  for(let i=1;i<=128*count*12 && modes.length<count;i++){
    const hi=i*step,b=terminal(hi,segments,left,right);
    if(a*b<=0){
      let l=lo,h=hi,fa=a;
      for(let k=0;k<55;k++){const m=(l+h)/2,fm=terminal(m,segments,left,right);if(fa*fm<=0)h=m;else{l=m;fa=fm;}}
      const root=(l+h)/2;
      if(!modes.length||Math.abs(root-modes[modes.length-1])>step*1e-5)modes.push(root);
    }
    lo=hi;a=b;
  }
  if(modes.length<count)throw Error("Mode search exhausted; inspect geometry/impedance contrasts");
  return modes;
}
export function acoustic(v:FieldValues):EngineeringResult {
  const l=number(v,"length_m",0,true),d=number(v,"diameter_m",0,true);
  const c=number(v,"sound_m_s",0,true),rho=number(v,"density_kg_m3",0,true);
  const end=number(v,"end_correction_m",0);
  const left=selection(v,"left",["open","rigid"] as const),right=selection(v,"right",["open","rigid"] as const);
  const segments:Segment[]=[{length_m:l+end,area_m2:Math.PI*d*d/4,density_kg_m3:rho,sound_m_s:c}];
  if(v.segments_json){
    const more:unknown=JSON.parse(String(v.segments_json));
    if(!Array.isArray(more))throw Error("Additional segments must be an array");
    for(const s of more)segments.push({length_m:Number(s.length_m),area_m2:Number(s.area_m2),density_kg_m3:Number(s.density_kg_m3),sound_m_s:Number(s.sound_m_s)});
  }
  const modes=acousticModes(segments,left,right,integer(v,"modes",1,12));
  const st=optional(v,"strouhal",0,true),u=optional(v,"velocity_m_s",0),throat=optional(v,"throat_m",0,true);
  const fs=st!==undefined&&u!==undefined&&throat!==undefined?st*u/throat:null;
  const values:EngineeringResult["values"]={fundamental_hz:modes[0], second_mode_hz:modes[1]??null, excitation_hz:fs,
    excitation_to_mode:fs===null?null:fs/modes[0], travel_time_s:segments.reduce((s,x)=>s+x.length_m/x.sound_m_s,0)};
  modes.forEach((x,i)=>values["mode_"+(i+1)+"_hz"]=x);
  const warnings=["Lossless linear 1D acoustic modes; no automatic EI LOF, amplitude, damping or acoustic-fatigue estimate."];
  if(v.forcing_hz!==undefined&&v.forcing_hz!==""){
    const frequency=number(v,"forcing_hz",0,true),p=number(v,"source_pressure_pa",0),alpha=number(v,"attenuation_np_m",0);
    const termination=selection(v,"forced_termination",["open","rigid","impedance"] as const);
    const z:[number,number]=termination==="impedance"?[number(v,"termination_r",0),number(v,"termination_x")]:[0,0];
    const response=forcedAcoustic(segments,frequency,p,alpha,termination,z);
    for(const [key,x] of Object.entries(response))values["forced_"+key]=typeof x==="boolean"?String(x):x;
    warnings.push(response.pole?"Lossless forced-response pole; no finite amplitude inferred.":"Forced transmission-line response uses entered source pressure, attenuation and termination; not self-excited lock-in.");
  }
  if(fs===null)warnings.push("Supply measured/independently derived excitation Strouhal, velocity and throat diameter for frequency comparison.");
  return {values,warnings,series:[{label:"Acoustic eigenfrequencies (Hz)",x:modes.map((_,i)=>i+1),y:modes}]};
}
