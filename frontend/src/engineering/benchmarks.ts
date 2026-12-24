import frozen from "../../tests/ir-reference-fixtures.json" with {type:"json"};
import eiSources from "./eiBenchmarkSources.json" with {type:"json"};
import {methods,type Method} from "./runner.ts";
import {profiles} from "./profiles.ts";
import type {FieldValues} from "./values.ts";

export type BenchmarkValue=number|string|null|readonly [number,number];
export type Tolerance={absolute?:number;relative?:number};
export type SourceLink={caseId:string;locator:string;published:Record<string,number>};
export type Benchmark={id:string;method:Method;label:string;source:string;inputs:FieldValues;expected:Record<string,BenchmarkValue>;
 note?:string;edition?:string;locator?:string;originId?:string;published?:Record<string,number>;
 tolerance?:Record<string,Tolerance>;defaultTolerance?:Tolerance};
const linked:Record<string,SourceLink>=eiSources;
const original:Benchmark[]=frozen.fixtures.filter(c=>methods.includes(c.method as Method)).map(c=>{
 const source=linked[c.id];
 return {
  id:c.id,method:c.method as Method,label:c.id,
  source:source?"Inherited regression linked to EI Appendix D":"Inherited engineering reference fixture",
  edition:source?"EI AVIFF, 2008 (2nd edition)":undefined,locator:source?.locator,
  originId:source?.caseId,published:source?.published,defaultTolerance:{absolute:1e-12,relative:1e-6},
  inputs:{...(c.method==="FIT"?{units:"SI"}:{}),...c.input} as FieldValues,
  expected:Object.fromEntries(Object.entries(c.expected).filter(([,v])=>typeof v==="number"||typeof v==="string"||v===null)) as Record<string,BenchmarkValue>,
 };
});
const dfg:Benchmark[]=[];
for(const re of [20,100])for(const n of [10,20,30])for(const u of [.04,.06,.08]){
 const expected:Benchmark["expected"]=re===20?{drag_mean:5.579535,lift_mean:.0106189,pressure_difference_mean_pa:.117520}:{drag_max:[3.22,3.24],lift_max:[.99,1.01],strouhal:[.295,.305]};
 dfg.push({id:`DFG-${re}-N${n}-U${u}`,method:"DFG2D",label:`DFG Re ${re} · ${n} cells/D · lattice U ${u}`,
 source:"Schäfer–Turek DFG reference; 18-case run-dfg-matrix inputs",
 inputs:{reynolds:re,diameter_m:.1,density_kg_m3:1,kinematic_viscosity_m2_s:.001,cells_per_diameter:n,lattice_mean_velocity:u,trt_magic:3/16,duration_s:re===20?25:12,sample_start_s:re===20?20:8,sample_interval_s:re===20?.05:.01},
 expected,note:"Full-duration numerical case; fine meshes may take minutes. Re100 time-mean pressure is not the phase-specific reference pressure. A discrepancy is an observation, not an execution gate."});
}
const A=Math.PI*(.02**2-.006**2)/4,I=Math.PI*(.02**4-.006**4)/64;
const analyticalSeeds:Omit<Benchmark,"inputs">[]=[
 {id:"FIP-QUARTER-WAVE",method:"FIP",label:"Open–rigid quarter-wave · 1 m",source:"Analytical c/(4L)",expected:{fundamental_hz:85,second_mode_hz:255}},
 {id:"TW-UNIFORM-BEAM",method:"TW",label:"Uniform hollow cantilever · 10 N",source:"Analytical Euler–Bernoulli uniform cantilever",expected:{fundamental_hz:1.875104068711961**2/(2*Math.PI*.2**2)*Math.sqrt(2e11*I/(7800*A)),tip_deflection_m:10*.2**3/(3*2e11*I)}},
 {id:"FLOW-POISEUILLE",method:"FLOW2D",label:"Plane Poiseuille channel",source:"Analytical pressure-driven channel mean G H²/(12 μ)",expected:{mean_axial_velocity_m_s:100*.1**2/12}},
 {id:"ACOUSTIC-RECTANGLE",method:"ACOUSTIC2D",label:"Rectangular quarter-wave FEM",source:"Analytical c/(4L)",expected:{fundamental_hz:85}},
 {id:"BRANCH-STAR",method:"BRANCH_ACOUSTIC",label:"Three equal open arms · star junction",source:"Analytical symmetric and antisymmetric modes",expected:{fundamental_hz:85,mode_2_hz:170,mode_3_hz:170}},
];
const analytical:Benchmark[]=analyticalSeeds.map(c=>({...c,defaultTolerance:{absolute:1e-12,relative:.02},inputs:{...profiles[c.method].reference}}));
const twBeamControls:Benchmark[]=[{id:"TW-CV06-REVERSE",L:.2,F:-10,added:0},{id:"TW-CV06-LONG",L:.4,F:10,added:0},{id:"TW-CV06-WET",L:.2,F:10,added:.2},{id:"TW-CV06-ZERO",L:.3,F:0,added:0}].map(({id,L,F,added})=>({
 id,method:"TW",label:id+" · exact hollow cantilever",source:"Independent Euler–Bernoulli analytical fixed uniform beam; explicit distributed added mass",
 inputs:{...profiles.TW.reference,length_m:L,tip_force_n:F,added_mass_kg_m:added,elements:32},
 expected:{fundamental_hz:1.875104068711961**2/(2*Math.PI*L**2)*Math.sqrt(2e11*I/(7800*A+added)),dry_frequency_hz:1.875104068711961**2/(2*Math.PI*L**2)*Math.sqrt(2e11*I/(7800*A)),tip_deflection_m:F*L**3/(3*2e11*I),root_moment_nm:F*L,nominal_root_bending_pa:F*L*.02/(2*I)},
 defaultTolerance:{absolute:1e-10,relative:2e-5},note:"No pressure, fillet fatigue, ASME or EI design sign-off."
}));
const fn=10/(2*Math.PI),md=Math.hypot(.75,.1),mixed=Array.from({length:8},(_,i)=>100000+1000*Math.cos(2*Math.PI*i/8)+300*Math.sin(4*Math.PI*i/8)).join(",");
const dynamicSeeds:Benchmark[]=[
 {id:"MECH-STATIC-FORCE",method:"MECH",label:"Static force limit · F/k",source:"Independent closed-form linear SDOF",inputs:{excitation:"force",mass_kg:10,stiffness_n_m:1000,damping_ratio:.05,excitation_hz:0,force_n:10},expected:{natural_hz:fn,relative_displacement_m:.01,absolute_displacement_m:.01,absolute_acceleration_m_s2:0}},
 {id:"MECH-DAMPED-RESONANCE",method:"MECH",label:"Damped resonance · 1/(2ζ)",source:"Independent closed-form linear SDOF",inputs:{excitation:"force",mass_kg:10,stiffness_n_m:1000,damping_ratio:.05,excitation_hz:fn,force_n:10},expected:{natural_hz:fn,frequency_ratio:1,absolute_displacement_m:.1,absolute_acceleration_m_s2:10,amplification_phase_lag_deg:90}},
 {id:"MECH-BASE-HALF",method:"MECH",label:"Base amplitude · half natural frequency",source:"Independent complex transmissibility",inputs:{excitation:"base",mass_kg:10,stiffness_n_m:1000,damping_ratio:.1,excitation_hz:fn*.5,base_displacement_m:.001},expected:{frequency_ratio:.5,relative_displacement_m:.00025/md,absolute_displacement_m:.001*Math.sqrt(1.01)/md}},
 {id:"MECH-UNDAMPED-POLE",method:"MECH",label:"Undamped resonance refusal",source:"Independent exact pole",inputs:{excitation:"force",mass_kg:10,stiffness_n_m:1000,damping_ratio:0,excitation_hz:fn,force_n:10},expected:{response_status:"UNDAMPED_RESONANCE_UNASSESSED",absolute_displacement_m:null,natural_hz:fn}},
 {id:"REC-SECOND-ORDER",method:"REC",label:"Second order sine · ideal quarter-wave coincidence",source:"Independent discrete sine amplitude and ideal c/(4L)",inputs:{...profiles.REC.reference},expected:{mean_pressure_pa:0,ac_rms_pa:1000/Math.sqrt(2),dominant_peak_pa:1000,dominant_harmonic:2,dominant_frequency_hz:20,dominant_order:2,nearest_acoustic_hz:20,separation_percent:0}},
 {id:"REC-MIXED",method:"REC",label:"Absolute pressure with independent first and second harmonics",source:"Independent orthogonal Fourier sinusoids",inputs:{waveform_basis:"absolute",pressure_samples_pa:mixed,period_s:.1,shaft_rpm:600,acoustic_boundary:"not_assessed"},expected:{mean_pressure_pa:100000,ac_rms_pa:Math.sqrt((1e6+90000)/2),dominant_peak_pa:1000,dominant_order:1,dominant_frequency_hz:10}},
 {id:"REC-NYQUIST",method:"REC",label:"Nyquist harmonic must not double",source:"Independent alternating samples",inputs:{waveform_basis:"pressure_deviation",pressure_samples_pa:"100,-100,100,-100,100,-100,100,-100",period_s:.1,shaft_rpm:600,acoustic_boundary:"not_assessed"},expected:{dominant_peak_pa:100,dominant_harmonic:4,dominant_order:4,ac_rms_pa:100}},
 {id:"REC-CONSTANT",method:"REC",label:"Constant pressure · no fabricated harmonic",source:"Independent DC waveform",inputs:{waveform_basis:"absolute",pressure_samples_pa:"100000,100000,100000,100000,100000,100000,100000,100000",period_s:.1,shaft_rpm:600,acoustic_boundary:"not_assessed"},expected:{mean_pressure_pa:100000,ac_rms_pa:0,analysis_status:"NO_RESOLVED_AC_COMPONENT",dominant_frequency_hz:null}},
 {id:"IR03-MECH-SIGNED",method:"MECH",label:"Signed −12 N at zero frequency | phasor",source:"Independent static limit x=F/k, zero imaginary component",inputs:{excitation:"force",mass_kg:10,stiffness_n_m:1000,damping_ratio:.05,excitation_hz:0,force_n:-12},expected:{absolute_real_m:-.012,absolute_imag_m:0,absolute_displacement_m:.012,relative_real_m:-.012}},
 {id:"IR03-REC-ALIAS-UNRESOLVED",method:"REC",label:"Sampled 6 Hz at 8 Hz | source ambiguous",source:"Independent discrete sampling identity sin(2π6n/8)=−sin(2π2n/8); cannot distinguish source from samples",inputs:{waveform_basis:"pressure_deviation",pressure_samples_pa:Array.from({length:8},(_,i)=>Math.sin(2*Math.PI*6*i/8)).join(","),period_s:1,shaft_rpm:60,acoustic_boundary:"open-rigid",sound_m_s:320,length_m:40,sampling_basis:"not_verified"},expected:{dominant_frequency_hz:2,source_frequency_hz:null,nearest_acoustic_hz:null,sampling_authority:"SAMPLED_DFT_ONLY_ALIAS_UNRESOLVED"}},
 {id:"RS-MEASURED-ORDER",method:"RS",label:"0.4 measured order at 3000 rpm",source:"Independent frequency conversion and mode match",inputs:{...profiles.RS.reference},expected:{measured_stall_hz:20,measured_order:.4,nearest_mode_hz:20,separation_percent:0,coincidence_status:"WITHIN_USER_BAND"}},
 {id:"RS-MEASURED-FREQUENCY",method:"RS",label:"17 Hz measured; user-defined 10% band",source:"Independent frequency-distance comparison",inputs:{measurement_basis:"measured_frequency",measured_hz:17,shaft_rpm:3000,modal_hz_csv:"12,20,40",user_band_percent:10},expected:{measured_order:.34,nearest_mode_hz:20,separation_percent:15,coincidence_status:"OUTSIDE_USER_BAND"}},
 {id:"RS-MISSING-MEASUREMENT",method:"RS",label:"Missing measurement stays unassessed",source:"Independent missing-data control",inputs:{measurement_basis:"not_measured",shaft_rpm:3000,modal_hz_csv:"12,20,40",user_band_percent:10},expected:{measured_stall_hz:null,nearest_mode_hz:null,coincidence_status:"UNASSESSED"}}
];
const dynamicControls:Benchmark[]=dynamicSeeds.map(b=>({...b,defaultTolerance:{absolute:1e-8,relative:1e-8}}));
const sbcExact:Benchmark={id:"IR03-SBC-DRY-FIXED",method:"SBC",label:"Uniform dry fixed cantilever · exact first mode",source:"Classical beta1=1.875104068711961; independent uniform Euler–Bernoulli closed form",inputs:{...profiles.SBC.reference,tip_mass_kg:0,distributed_added_mass_kg_m:0},expected:{fundamental_hz:1.875104068711961**2/(2*Math.PI*.2**2)*Math.sqrt(2e11*(Math.PI*(.02**4-.014**4)/64)/(7800*(Math.PI*(.02**2-.014**2)/4))),root_moment_nm:2,tip_displacement_m:10*.2**3/(3*2e11*(Math.PI*(.02**4-.014**4)/64))},defaultTolerance:{relative:1e-6}};
// Independent transient Poiseuille series, signed driving gradient, fixed physical time.
const startupMean=(G:number)=>{let s=0;for(let k=1;k<401;k+=2)s+=(-Math.expm1(-.1*(k*Math.PI/.08)**2*.01))/k**4;return 8*G*.08**2/(.1*Math.PI**4)*s;};
const e2I=(od:number)=>Math.PI*(od**4-.008**4)/64,e2A=(od:number)=>Math.PI*(od**2-.008**2)/4,e2L=.35,e2F=-50,e2E=193e9,e2DryMass=8000*e2A(.024)+.15,
 e2DryHz=1.875104068711961**2/(2*Math.PI*e2L**2)*Math.sqrt(e2E*e2I(.024)/e2DryMass);
const e2Benchmarks:Benchmark[]=[
 ...[100,-100,0].map(G=>({id:`IR03-E2-FVM-STARTUP-${G===0?"ZERO":G<0?"REVERSE":"FORWARD"}`,method:"FLOW2D" as const,label:`Transient channel ${G} Pa/m · 0.01 s`,source:"Independent sine-series solution; no-slip plane channel started from rest",inputs:{nx:24,ny:16,lx_m:.12,ly_m:.08,geometry:"rectangle",density_kg_m3:1,viscosity_pa_s:.1,pressure_gradient_pa_m:G,dt_s:5e-6,steps:2000,tolerance:1e-9,pressure_iterations:300},expected:{mean_axial_velocity_m_s:startupMean(G),max_divergence_s_inv:0,time_s:.01},defaultTolerance:{relative:.02,absolute:1e-8},note:"Bounded transient FVM method control, not obstacle-force or turbulence validation."})),
 {id:"IR03-E2-ACOUSTIC-WIDE",method:"ACOUSTIC2D",label:"Wide cavity · release/rigid quarter wave",source:"Independent separated rectangular Helmholtz eigenvalue c/(4L)",inputs:{nx:16,ny:16,lx_m:1.4,ly_m:1.8,sound_m_s:300,tolerance:1e-8,iterations:250},expected:{fundamental_hz:300/(4*1.4)},defaultTolerance:{relative:.02},note:"Pressure eigenmode only; excitation and damping not established."},
 {id:"IR03-E2-TW-DISTRIBUTED-WET",method:"TW",label:"Uniform hollow beam · −50 N, distributed mass",source:"Independent fixed Euler–Bernoulli frequency and static bending",inputs:{geometry:"tapered",mounting:"fixed",length_m:e2L,root_od_m:.024,tip_od_m:.024,bore_m:.008,young_pa:e2E,solid_density:8000,sensor_mass_kg_m:.15,added_mass_kg_m:.75,elements:16,tolerance:1e-7,iterations:200,tip_force_n:e2F},expected:{fundamental_hz:e2DryHz*Math.sqrt(e2DryMass/(e2DryMass+.75)),dry_frequency_hz:e2DryHz,tip_deflection_m:e2F*e2L**3/(3*e2E*e2I(.024)),nominal_root_bending_pa:e2F*e2L*.024/(2*e2I(.024))},defaultTolerance:{relative:.01,absolute:1e-10},note:"Explicit distributed added mass; not hydrodynamic pressure or ASME qualification."},
 {id:"IR03-E2-TW-STEPPED-SPRINGS",method:"TW",label:"Stepped shank · explicit root springs · −50 N",source:"Independent Castigliano bending compliance plus translational and rotational spring compliance",inputs:{geometry:"stepped",mounting:"springs",length_m:e2L,root_od_m:.024,tip_od_m:.019,bore_m:.008,young_pa:e2E,solid_density:8000,sensor_mass_kg_m:0,added_mass_kg_m:0,reduced_length_m:.13,root_translation_n_m:1.2e6,root_rotation_nm_rad:6000,elements:16,tolerance:1e-7,iterations:200,tip_force_n:e2F},expected:{tip_deflection_m:e2F*((e2L**3-.13**3)/(3*e2E*e2I(.024))+.13**3/(3*e2E*e2I(.019))+1/1.2e6+e2L**2/6000)},defaultTolerance:{relative:.01,absolute:1e-10},note:"Static compliance reference only; spring-supported mode is not independently benchmarked."}
];
const dfgAuditBenchmarks:Benchmark[]=[];
for(const re of [20,100])for(const n of [10,20,30])for(const dt of re===20?[.002,.001,.0005]:[.0004,.0002,.0001]){
 const id=`IR03-E1-DFG-${re}-N${n}-DT${dt}`,u=dt*(re*.001/.1)/(.1/n);
 const expected:Benchmark["expected"]=re===20?{drag_mean:[5.57,5.59],lift_mean:[.0104,.0110],pressure_difference_quadratic_mean_pa:[.1172,.1176],audit_mean_abs_storage_corrected_residual:[0,.005],audit_reference_readiness:"READY_FOR_COMPARISON"}:{audit_refined_cycle_drag_max:[3.22,3.24],audit_refined_cycle_lift_max:[.99,1.01],audit_refined_cycle_strouhal:[.295,.305],audit_refined_half_lift_pressure_pa:[2.46,2.50],audit_mean_abs_storage_corrected_residual:[0,.005],audit_reference_readiness:"READY_FOR_COMPARISON"};
 dfgAuditBenchmarks.push({id,method:"DFG2D",label:`Storage-aware DFG Re ${re} · ${n} cells/D · Δt ${dt}s`,source:"Schäfer–Turek 1996 original Tables 3–4; matched physical time, developer audit criteria separately",locator:"https://www.mathematik.tu-dortmund.de/lsiii/cms/papers/SchaeferTurek1996.pdf",inputs:{reynolds:re,diameter_m:.1,density_kg_m3:1,kinematic_viscosity_m2_s:.001,cells_per_diameter:n,lattice_mean_velocity:u,trt_magic:3/16,duration_s:re===20?25:30,sample_start_s:re===20?20:25,sample_interval_s:re===20?.01:.002,mass_audit:"storage_aware"},expected,note:"Original ranges unchanged. Audit requires comparable settled/periodic history, not a full mesh/time qualification. Centreline reverse-flow proxy is not the source separatrix. A full run may take hours at fine scale; no default physics change."});
}
const e2Refinement:Benchmark[]=[];
for(const ny of [8,12,16])for(const dt of [2e-5,1e-5,5e-6])if(!(ny===16&&dt===5e-6)){
 const b=e2Benchmarks.find(x=>x.id==="IR03-E2-FVM-STARTUP-FORWARD")!;
 e2Refinement.push({...b,id:`IR03-E2-REFINE-FVM-N${ny}-DT${dt}`,label:`Transient channel · ${ny} cells/H · Δt ${dt}s`,inputs:{...b.inputs,nx:ny*1.5,ny,dt_s:dt,steps:Math.round(.01/dt)},note:"Same exact analytic time and reference; coarse discretization error is retained."});
}
for(const [L,H,c] of [[1,.1,340],[.7,.63,350],[1.4,1.8,300]])for(const n of [4,8,16])if(!(L===1.4&&n===16)){
 e2Refinement.push({id:`IR03-E2-REFINE-ACOUSTIC-${L}-${H}-N${n}`,method:"ACOUSTIC2D",label:`Release/rigid ${L}×${H} m · ${n} x cells`,source:"Independent c/(4L) eigenfrequency",inputs:{nx:n,ny:n,lx_m:L,ly_m:H,sound_m_s:c,tolerance:1e-8,iterations:250},expected:{fundamental_hz:c/(4*L)},defaultTolerance:{relative:.02}});
}
for(const n of [4,8]){const b=e2Benchmarks.find(x=>x.id==="IR03-E2-TW-DISTRIBUTED-WET")!;e2Refinement.push({...b,id:`IR03-E2-REFINE-TW-WET-N${n}`,label:`Uniform wet-reduced beam · ${n} elements`,inputs:{...b.inputs,elements:n}});}
for(const n of [4,8,16]){const b=e2Benchmarks.find(x=>x.id==="IR03-E2-TW-DISTRIBUTED-WET")!;e2Refinement.push({...b,id:`IR03-E2-REFINE-TW-DRY-N${n}`,label:`Uniform dry beam · ${n} elements`,inputs:{...b.inputs,elements:n,added_mass_kg_m:0},expected:{...b.expected,fundamental_hz:e2DryHz}});}
for(const n of [4,8]){const b=e2Benchmarks.find(x=>x.id==="IR03-E2-TW-STEPPED-SPRINGS")!;e2Refinement.push({...b,id:`IR03-E2-REFINE-TW-STEPPED-N${n}`,label:`Stepped spring-supported beam · ${n} elements`,inputs:{...b.inputs,elements:n}});}
export const benchmarks:readonly Benchmark[]=[...original,...dfg,...analytical,...twBeamControls,...dynamicControls,sbcExact,...e2Benchmarks,...dfgAuditBenchmarks,...e2Refinement];

export function benchmarkInputs(b:Benchmark):FieldValues{return {...b.inputs};}
export function describeExpected(v:BenchmarkValue):string{
 return Array.isArray(v)?v.join(" – "):v===null?"Not assessed":typeof v==="number"?Number(v.toPrecision(8)).toString():String(v);
}
export function referenceDifference(v:BenchmarkValue,actual:number|string|null|undefined):string{
 if(actual===undefined)return "—";
 if(Array.isArray(v))return typeof actual==="number"?(actual>=v[0]&&actual<=v[1]?"Within range":"Outside range"):"—";
 if(typeof v==="number"&&typeof actual==="number")return v===0?(actual-v).toPrecision(4):((actual-v)/Math.abs(v)*100).toFixed(3)+"%";
 return actual===v?"Match":"Different";
}

const inheritedSupport=frozen.fixtures.find(c=>c.method==="SUPPORT")!;
const supportCases:Benchmark[]=(inheritedSupport.input.classificationChecks??[]).map((c,i)=>({
 id:i===0?inheritedSupport.id:inheritedSupport.id+"-"+(i+1),method:"FIT_SUPPORT",
 label:"Inherited FIT span check "+(i+1),source:"Inherited support boundary",
 edition:"EI AVIFF, 2008 (2nd edition)",locator:"T2.2, pp. 48-53",originId:inheritedSupport.id,
 inputs:{od_mm:inheritedSupport.input.diameterMm,span_m:c.spanM},expected:{support:c.expectedStiffness.toLowerCase()},
}));
const boundarySpans=[3.93284,5.76744,7.62762];
const boundaryClasses=["stiff","medium_stiff","medium","flexible"];
const eiSupportCases:Benchmark[]=boundarySpans.flatMap((span,i)=>[-1,0,1].map(offset=>({
 id:"EI08-FIT-SUPPORT-L"+(i+1)+(offset===0?"":offset<0?"-BELOW":"-ABOVE"),method:"FIT_SUPPORT" as const,
 label:"100 mm OD, boundary "+(i+1)+" "+(offset===0?"equality":offset<0?"-1 mm":"+1 mm"),
 source:"Stage 1 independent EI boundary control",edition:"EI AVIFF, 2008 (2nd edition)",locator:"T2.2, pp. 48-53",
 inputs:{od_mm:100,span_m:span+offset*.001},expected:{support:boundaryClasses[i+(offset>0?1:0)]},
})));
export const supportBenchmarks=[...supportCases,...eiSupportCases];

type Actual=number|string|null|undefined;
export function metricUnit(key:string):string {
 const suffixes=[["_kg_m3","kg/m3"],["_kg_kmol","kg/kmol"],["_m_s","m/s"],["_nm","N m"],["_hz","Hz"],
   ["_pa","Pa"],["_db","dB"],["_m4","m^4"],["_m2","m^2"],["_kg","kg"],["_n","N"],["_m","m"],["_s","s"]];
 return suffixes.find(([suffix])=>key.toLowerCase().endsWith(suffix))?.[1]??"";
}
export function comparison(expected:BenchmarkValue,actual:Actual,tolerance?:Tolerance){
 const delta=typeof expected==="number"&&typeof actual==="number"?actual-expected:null;
 const absoluteError=delta===null?null:Math.abs(delta);
 const relativeError=delta===null||typeof expected!=="number"||Math.abs(expected)<=Math.max(tolerance?.absolute??0,1e-12)?null:delta/Math.abs(expected);
 const limit=typeof expected==="number"&&tolerance?Math.max(tolerance.absolute??0,(tolerance.relative??0)*Math.abs(expected)):null;
 const verdict=actual===undefined?"Not run":Array.isArray(expected)?
   (typeof actual==="number"&&actual>=expected[0]&&actual<=expected[1]?"Pass":"Outside range"):
   typeof expected==="number"?(absoluteError===null?"Unavailable":limit===null?"Diagnostic":absoluteError<=limit?"Pass":"Outside tolerance"):
   actual===expected?"Pass":"Different";
 return {signedError:delta,absoluteError,relativeError,limit,verdict};
}
export function benchmarkComparisons(b:Benchmark,values?:Record<string,Actual>){
 return [
  ...Object.entries(b.expected).map(([key,target])=>({key,target,basis:"Fixture",tolerance:b.tolerance?.[key]??b.defaultTolerance})),
  ...Object.entries(b.published??{}).map(([key,target])=>({key,target,basis:"Published display",tolerance:undefined})),
 ].map(({key,target,basis,tolerance})=>({key,unit:metricUnit(key),basis,reference:target,actual:values?.[key],
   ...comparison(target,values?.[key],tolerance)}));
}

const eiEdition="EI AVIFF, 2008 (2nd edition)";
const aivCases:Benchmark[]=[
 {id:"EI08-AIV-D2-RELIEF",label:"Relief source power",up:9900000,down:100000,expected:164.68326964253205,published:164.7},
 {id:"EI08-AIV-D2-RECYCLE",label:"Recycle source power",up:8800000,down:2600000,expected:159.3667225476451,published:159.4},
].map(c=>({id:c.id,label:c.label,method:"AIV",source:"Stage 1 fixed-input evaluation of EI example",edition:eiEdition,
 locator:"Appendix D.2.3, pp. 183-185",inputs:{pressure_basis:"absolute",up_pa:c.up,down_pa:c.down,
 mass_kg_s:14.856111111111112,temperature_k:410,molar_mass_kg_kmol:21.75,sonic_factor:"nonsonic"},
 expected:{source_pwl_db:c.expected,lof:null},published:{source_pwl_db:c.published},defaultTolerance:{absolute:1e-5}}));
const cavCases:Benchmark[]=[{down:200000,fl:.6,lof:.7},{down:90000,fl:.6,lof:1},{down:200000,fl:undefined,lof:null}]
 .map((c,i)=>({id:"EI08-CAV-FLASH-"+(i+1),label:["Recovery cavitation","Flashing","Recovery factor unavailable"][i],
 method:"CAV_FLASH",source:"Stage 1 EI decision control",edition:eiEdition,locator:"T2.9, p. 69",
 inputs:{p_up_abs_pa:300000,p_down_abs_pa:c.down,p_vapor_pa:100000,valve_fl:c.fl},
 expected:{lof:c.lof,delta_pa:c.fl===undefined?null:73440},defaultTolerance:{relative:1e-6}}));
export const additionalEiBenchmarks:readonly Benchmark[]=[
 ...aivCases,
 {id:"EI08-TRANS-D4",method:"TRANS",label:"Separation system closure: fast bound",source:"EI example fast bound, declared published wave speed",
  edition:eiEdition,locator:"Appendix D.4.2, pp. 203-204",inputs:{event:"fast_bound",density_kg_m3:1000,wave_speed_m_s:1293,delta_velocity_m_s:-2.9,pipe_id_m:.2545},
  expected:{joukowsky_dp_pa:3749589,fast_force_n:190700,adjusted_lof:null},defaultTolerance:{relative:.005}},
 {id:"TRANS-01",method:"TRANS",label:"Fixed reservoir and fast closing ramp",source:"Stage 1 analytical control",
  inputs:profiles.TRANS.reference,expected:{round_trip_s:.2,dp_valve_max_pa:1e6,dp_valve_min_pa:-1e6},
  tolerance:{round_trip_s:{absolute:.001}},defaultTolerance:{absolute:2,relative:1e-5}},
 ...cavCases,
 {id:"CAV_FLASH-01",method:"CAV_FLASH",label:"Local saturation and downstream recovery",source:"Stage 1 analytical control",
  inputs:{p_up_abs_pa:300000,p_down_abs_pa:200000,p_vapor_pa:100000,p_local_abs_pa:80000},
  expected:{down_minus_vapor_pa:100000,local_minus_vapor_pa:-20000,state:"RECOVERY_CAVITATION_POSSIBLE",fatigue_life:null},
  defaultTolerance:{relative:1e-6}},
 {id:"EI08-SBC-D5",method:"SBC",label:"Branch A final score",source:"EI worked example, supplied geometry and location scores",
  edition:eiEdition,locator:"Appendix D.5, pp. 208-209",inputs:{geometry_score:.66,location_score:1,main_lof:1},
  expected:{modifier:.66,lof:.66},defaultTolerance:{absolute:1e-9}},
 {id:"SBC-01",method:"SBC",label:"Uniform tubular cantilever with tip mass",source:"Stage 1 analytical control",
  inputs:profiles.SBC.reference,expected:{root_moment_nm:2,nominal_stress_pa:3351071.3113177065,
   tip_displacement_m:2.2340475408784713e-5,first_rayleigh_hz:103.47686110062828,weld_hotspot_stress:null},
  defaultTolerance:{absolute:1e-9,relative:1e-6}},
];
