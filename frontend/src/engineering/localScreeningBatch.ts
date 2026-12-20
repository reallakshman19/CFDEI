import {benchmarks,type Benchmark,type BenchmarkValue} from "./benchmarks.ts";
import type {EngineeringResult} from "./values.ts";
export const screeningBenchmarks=benchmarks.filter(b=>["FIT","FIP_EI","TW_EI"].includes(b.method));
const metrics={FIT:"standard_lof",FIP_EI:"lof",TW_EI:"mounted_frequency_hz"} as const;
export function primaryMetric(b:Benchmark):string {
 return metrics[b.method as keyof typeof metrics];
}
export type ScreeningReceipt={benchmark:Benchmark;metric:string;reference:BenchmarkValue|undefined;actual:number|string|null|undefined;result?:EngineeringResult;error?:string};
export function screeningReceipt(b:Benchmark,result?:EngineeringResult,error?:string):ScreeningReceipt {
 const metric=primaryMetric(b);
 return {benchmark:b,metric,reference:b.expected[metric],actual:result?.values[metric],result,error};
}
export function saveJson(filename:string,value:unknown){
 const url=URL.createObjectURL(new Blob([JSON.stringify(value,null,2)],{type:"application/json"}));
 const a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
