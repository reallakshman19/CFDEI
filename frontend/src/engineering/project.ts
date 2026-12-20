import {benchmarkComparisons,type Benchmark} from "./benchmarks.ts";
import {methods,type Method} from "./runner.ts";
import type {EngineeringResult,FieldValues} from "./values.ts";
export const schemaVersion="CFDEI-local-case/1";
export const methodRevision="IR02-static-r1";
export type LocalDraft={method:Method;inputs:FieldValues;benchmarkId?:string};
export type LocalProject={schema:string;revision:string;method:Method;inputs:FieldValues;result:EngineeringResult|null;status:string;error?:string;elapsed_ms?:number;benchmark?:ReturnType<typeof benchmarkEvidence>};
export function project(method:Method,inputs:FieldValues,result:EngineeringResult|null,status:string,error?:string,elapsed_ms?:number,benchmark?:Benchmark):LocalProject{
 return {schema:schemaVersion,revision:methodRevision,method,inputs,result,status,error,elapsed_ms,benchmark:benchmark&&benchmarkEvidence(benchmark,result)};
}
function benchmarkEvidence(b:Benchmark,result:EngineeringResult|null) {
 return {id:b.id,source:b.source,edition:b.edition,locator:b.locator,originId:b.originId,
   comparisons:benchmarkComparisons(b,result?.values)};
}
export function readProject(raw:string):{method:Method;inputs:FieldValues}{
  const p=JSON.parse(raw);
  if(p?.schema!==schemaVersion||!methods.includes(p.method)||!p.inputs||typeof p.inputs!=="object"||Array.isArray(p.inputs))throw Error("Unsupported case file");
  const entries=Object.entries(p.inputs);
  if(entries.some(([k,x])=>["__proto__","prototype","constructor"].includes(k)||!["string","number"].includes(typeof x) ||(typeof x==="number"&&!Number.isFinite(x))))throw Error("Invalid case input");
  return {method:p.method,inputs:Object.fromEntries(entries) as FieldValues};
}
export function resultCsv(p:LocalProject){
  const q=(x:unknown)=>'"'+String(x??"").replace(/"/g,'""')+'"';
  return [["section","key","value"],["case","method",p.method],["case","revision",p.revision],["case","status",p.status],
    ...Object.entries(p.inputs).map(([k,x])=>["input",k,x]),
    ...Object.entries(p.result?.values??{}).map(([k,x])=>["result",k,x]),
    ...(p.result?.series??[]).flatMap(s=>s.x.map((x,i)=>["series",s.label,JSON.stringify({x,y:s.y[i]})])),
    ...(p.benchmark?[["benchmark","source",JSON.stringify({...p.benchmark,comparisons:undefined})],
      ...p.benchmark.comparisons.map(row=>["comparison",row.key,JSON.stringify(row)])]:[]),
    ...(p.result?.warnings??[]).map(x=>["warning","",x]),...(p.error?[["error","",p.error]]:[])].map(r=>r.map(q).join(",")).join("\n")+"\n";
}
export function meshCsv(r:EngineeringResult){
  const m=r.mesh;if(!m)throw Error("No mesh calculated");
  return "i,j,x_m,y_m,active,field\n"+m.field.map((v,k)=>[k%m.nx,Math.floor(k/m.nx),(m.origin_x_m??m.lx/m.nx/2)+(k%m.nx)*(m.dx_m??m.lx/m.nx),(m.origin_y_m??m.ly/m.ny/2)+Math.floor(k/m.nx)*(m.dy_m??m.ly/m.ny),m.active[k],v].join(",")).join("\n")+"\n";
}

export async function withDigest(p:LocalProject){
  const canonical=JSON.stringify({method:p.method,revision:p.revision,inputs:Object.fromEntries(Object.entries(p.inputs).sort(([a],[b])=>a.localeCompare(b)))});
  const bytes=new TextEncoder().encode(canonical);
  try{const hash=await crypto.subtle.digest("SHA-256",bytes);
    return {...p,canonical_input:canonical,input_sha256:Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join("")};
  }catch{return {...p,canonical_input:canonical,input_sha256:null};}
}
