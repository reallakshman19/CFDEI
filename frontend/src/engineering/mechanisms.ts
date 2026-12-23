import {additionalEiBenchmarks,benchmarks,supportBenchmarks,type Benchmark} from "./benchmarks.ts";
import type {Method} from "./runner.ts";

export type Mechanism={id:string;title:string;locator:string;methods:readonly Method[];reference?:string;prototype?:string};
export const mechanisms:readonly Mechanism[]=[
 {id:"FIT",title:"Flow-induced turbulence",locator:"T2.2",methods:["FIT","FIT_SUPPORT"]},
 {id:"MECH",title:"Mechanical excitation",locator:"T2.3",methods:["MECH"],prototype:"Analytical linear force/base response only; Appendix D.2.4 equipment-screen LOF not implemented."},
 {id:"REC",title:"Reciprocating pulsation",locator:"T2.4",methods:["REC"],prototype:"Declared waveform, orders and ideal acoustic modes; no EI T2.4 screening."},
 {id:"RS",title:"Rotating stall",locator:"T2.5",methods:["RS"],prototype:"Measured-order proximity; rotating stall prediction and EI T2.5 LOF not implemented."},
 {id:"FIP",title:"Flow-induced pulsation",locator:"T2.6",methods:["FIP_EI","FIP","BRANCH_ACOUSTIC"]},
 {id:"AIV",title:"Acoustic-induced vibration",locator:"T2.7",methods:["AIV"]},
 {id:"TRANS",title:"Transient excitation",locator:"T2.8",methods:["TRANS"]},
 {id:"CAV_FLASH",title:"Cavitation and flashing",locator:"T2.9",methods:["CAV_FLASH"]},
 {id:"TW",title:"Thermowell",locator:"T4",methods:["TW_EI","TW"]},
 {id:"SBC",title:"Small-bore connections",locator:"T3",methods:["SBC"]},
];
const cases=[...benchmarks,...supportBenchmarks,...additionalEiBenchmarks];
export function mechanismCases(m:Mechanism):readonly Benchmark[]{
 return cases.filter(b=>m.methods.includes(b.method));
}
