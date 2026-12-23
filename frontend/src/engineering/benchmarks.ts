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
export const benchmarks:readonly Benchmark[]=[...original,...dfg,...analytical,...twBeamControls];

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
