import frozen from "../../tests/ir-reference-fixtures.json" with {type:"json"};
import {methods,type Method} from "./runner.ts";
import {profiles} from "./profiles.ts";
import type {FieldValues} from "./values.ts";

export type BenchmarkValue=number|string|null|readonly [number,number];
export type Benchmark={id:string;method:Method;label:string;source:string;inputs:FieldValues;expected:Record<string,BenchmarkValue>;note?:string};
const source="Frozen independent engineering reference fixtures (IR Stage 1/2, EI 2008 and hand calculations)";
const original:Benchmark[]=frozen.fixtures.filter(c=>methods.includes(c.method as Method)).map(c=>({
 id:c.id,method:c.method as Method,label:c.id,
 source,inputs:{...(c.method==="FIT"?{units:"SI"}:{}),...c.input} as FieldValues,
 expected:Object.fromEntries(Object.entries(c.expected).filter(([,v])=>typeof v==="number"||typeof v==="string"||v===null)) as Record<string,BenchmarkValue>,
}));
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
const analytical:Benchmark[]=analyticalSeeds.map(c=>({...c,inputs:{...profiles[c.method].reference}}));
export const benchmarks:readonly Benchmark[]=[...original,...dfg,...analytical];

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
