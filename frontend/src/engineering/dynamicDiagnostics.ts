import {number,optional,selection,type FieldValues,type EngineeringResult} from "./values.ts";
const tau=2*Math.PI;
function csv(v:FieldValues,key:string,min:number,max:number,positive=false){
 const s=v[key];if(typeof s!=="string"||!s.trim())throw Error(key+" requires explicit comma-separated values");
 const a=s.split(",").map(x=>{if(!x.trim()||!Number.isFinite(Number(x))||(positive&&Number(x)<=0))throw Error(key+" contains invalid value");return Number(x)});
 if(a.length<min||a.length>max)throw Error(key+" requires "+min+"–"+max+" values");return a;
}
const finite=(result:EngineeringResult)=>{if(Object.values(result.values).some(v=>typeof v==="number"&&!Number.isFinite(v))||result.series?.some(s=>s.x.some(v=>!Number.isFinite(v))||s.y.some(v=>!Number.isFinite(v))))throw Error("Numerical range exceeded");return result};
export function mechanicalDiagnostic(v:FieldValues):EngineeringResult{
 const basis=selection(v,"excitation",["force","base"] as const),mass=number(v,"mass_kg",0,true),k=number(v,"stiffness_n_m",0,true),z=number(v,"damping_ratio",0),f=number(v,"excitation_hz",0);
 if(z>2)throw Error("Damping ratio outside bounded 0–2 model");
 const wn=Math.sqrt(k/mass),fn=wn/tau,r=f/fn,a=1-r*r,b=2*z*r,den=Math.hypot(a,b);
 const amplitude=basis==="force"?number(v,"force_n",0):number(v,"base_displacement_m",0);
 if(basis==="force"&&optional(v,"base_displacement_m",0)!==undefined||basis==="base"&&optional(v,"force_n",0)!==undefined)throw Error("Declare one excitation basis only");
 const pole=den<1e-12,phase=pole?null:Math.atan2(b,a)*180/Math.PI;
 const rel=pole?null:basis==="force"?amplitude/k/den:amplitude*r*r/den;
 const abs=pole?null:basis==="force"?rel:amplitude*Math.hypot(1,b)/den;
 const values={natural_hz:fn,frequency_ratio:r,dynamic_magnification:pole?null:1/den,relative_displacement_m:rel,absolute_displacement_m:abs,absolute_acceleration_m_s2:abs===null?null:(tau*f)**2*abs,amplification_phase_lag_deg:phase,response_status:pole?"UNDAMPED_RESONANCE_UNASSESSED":"LINEAR_HARMONIC_DIAGNOSTIC",lof:null};
 const warnings=["Linear single-degree-of-freedom steady-state response; actual piping mode, forcing evidence, structural stress and EI T2.3 LOF are not evaluated."];
 if(pole)warnings.push("Undamped resonance: no finite amplitude is claimed.");
 const x=Array.from({length:100},(_,i)=>3*fn*i/99),magnification=x.map(q=>{const u=q/fn;return Math.hypot(1-u*u,2*z*u)});const xi=x.filter((_,i)=>magnification[i]!>=1e-12),y=magnification.filter(m=>m>=1e-12).map(m=>1/m);
 return finite({values,warnings,series:[{label:"Dynamic magnification (force basis)",x:xi,y}]});
}
export function reciprocatingDiagnostic(v:FieldValues):EngineeringResult{
 const basis=selection(v,"waveform_basis",["pressure_deviation","absolute"] as const),sample=csv(v,"pressure_samples_pa",8,256);
 if(basis==="absolute"&&sample.some(x=>x<0))throw Error("Absolute pressure samples must be nonnegative");
 const period=number(v,"period_s",0,true),rpm=number(v,"shaft_rpm",0,true),N=sample.length,mean=sample.reduce((a,x)=>a+x,0)/N,ac=sample.map(x=>x-mean),rms=Math.sqrt(ac.reduce((a,x)=>a+x*x,0)/N);
 const bins=Array.from({length:Math.floor(N/2)},(_,i)=>{const k=i+1,re=ac.reduce((a,x,j)=>a+x*Math.cos(tau*k*j/N),0),im=ac.reduce((a,x,j)=>a-x*Math.sin(tau*k*j/N),0),amplitude=Math.hypot(re,im)*(2*k===N?1:2)/N;return {k,f:k/period,amplitude}});
 const dom=bins.reduce((a,b)=>b.amplitude>a.amplitude?b:a),hasSignal=dom.amplitude>Math.max(1e-10,Math.abs(mean)*1e-12);
 const boundary=selection(v,"acoustic_boundary",["not_assessed","open-rigid","open-open","rigid-rigid"] as const);
 let nearest:number|null=null,sep:number|null=null,nMode:number|null=null;
 if(boundary!=="not_assessed"){const c=number(v,"sound_m_s",0,true),L=number(v,"length_m",0,true);if(hasSignal){const f0=c/(4*L),n=boundary==="open-rigid"?Math.max(1,Math.round((dom.f/f0+1)/2)):Math.max(1,Math.round(dom.f/(2*f0)));nMode=n;nearest=(boundary==="open-rigid"?2*n-1:2*n)*f0;sep=100*Math.abs(dom.f-nearest)/nearest}}
 else if(optional(v,"sound_m_s",0,true)!==undefined||optional(v,"length_m",0,true)!==undefined)throw Error("Select explicit acoustic boundary or clear acoustic inputs");
 return finite({values:{mean_pressure_pa:mean,ac_rms_pa:rms,peak_to_peak_pa:Math.max(...sample)-Math.min(...sample),dominant_harmonic:hasSignal?dom.k:null,dominant_frequency_hz:hasSignal?dom.f:null,dominant_order:hasSignal?dom.f/(rpm/60):null,dominant_peak_pa:hasSignal?dom.amplitude:null,nearest_acoustic_mode:nMode,nearest_acoustic_hz:nearest,separation_percent:sep,analysis_status:hasSignal?"MEASURED_OR_DECLARED_WAVEFORM_DIAGNOSTIC":"NO_RESOLVED_AC_COMPONENT",lof:null},warnings:["Uniform one-period sample record, endpoint excluded; direct DFT and optional ideal 1D acoustic mode proximity. A measured or user-imposed waveform is not a compressor pulsation/network simulation. No alias, structural response, rod load or EI T2.4 LOF qualification."],series:[{label:"Declared pressure samples (Pa)",x:sample.map((_,i)=>i*period/N),y:sample},{label:"Harmonic peak pressure (Pa)",x:bins.map(x=>x.f),y:bins.map(x=>x.amplitude)}]});
}
export function rotatingStallDiagnostic(v:FieldValues):EngineeringResult{
 const basis=selection(v,"measurement_basis",["measured_frequency","measured_order","not_measured"] as const),rpm=optional(v,"shaft_rpm",0,true),f=optional(v,"measured_hz",0,true),order=optional(v,"measured_order",0,true);
 if(basis==="measured_frequency"&&(f===undefined||order!==undefined)||basis==="measured_order"&&(order===undefined||rpm===undefined||f!==undefined)||basis==="not_measured"&&(f!==undefined||order!==undefined))throw Error("Declare one measured frequency/order basis; order also needs shaft RPM");
 const hz=basis==="measured_frequency"?f!:basis==="measured_order"?order!*rpm!/60:null;
 const ord=basis==="measured_order"?order!:hz!==null&&rpm!==undefined?hz/(rpm/60):null;
 const modes=v.modal_hz_csv===undefined||v.modal_hz_csv===""?[]:csv(v,"modal_hz_csv",1,64,true);
 if(new Set(modes).size!==modes.length)throw Error("Enter distinct structural modal frequencies");
 const tolerance=optional(v,"user_band_percent",0);if(tolerance!==undefined&&tolerance>100)throw Error("User band outside 0–100 percent");
 const nearest=hz!==null&&modes.length?modes.reduce((a,b)=>Math.abs(hz-b)/b<Math.abs(hz-a)/a?b:a):null;
 const sep=nearest===null||hz===null?null:Math.abs(hz-nearest)/nearest*100;
 return finite({values:{measured_stall_hz:hz,measured_order:ord,nearest_mode_hz:nearest,separation_percent:sep,user_band_percent:tolerance??null,coincidence_status:sep===null||tolerance===undefined?"UNASSESSED":sep<=tolerance?"WITHIN_USER_BAND":"OUTSIDE_USER_BAND",lof:null},warnings:["Measured-order frequency proximity only. No rotating-stall onset, rotating speed fraction, aerodynamic load, structural response or EI T2.5 LOF inferred. User band is a declared comparison rule, not a standard limit."],series:modes.length?[{label:"Declared structural mode frequencies",x:modes,y:modes.map(()=>1)}]:undefined});
}
