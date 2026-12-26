// Presentation and custody metadata only. Identity is not a solver input,
// and no label or prior reference can turn a result into a qualification.
import type {Method} from "./runner.ts";
import type {EngineeringResult} from "./values.ts";
import type {FitSpanSelection} from "./uxml/edit.ts";

export type CaseContext={
 id:string; name:string;
 reference?:{kind:"benchmark"|"preset";id:string};
 geometry?:{sourceFile?:string;sourceSha256:string;segmentId:string;revision:number};
};
const clean=(v:unknown,max:number)=>typeof v==="string"&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
export function newCaseContext(name=""):CaseContext{
 return {id:"CASE-"+(globalThis.crypto?.randomUUID?.()??(Date.now().toString(36)+"-"+Math.random().toString(36).slice(2))).replace(/-/g,"").slice(0,16).toUpperCase(),name:name.replace(/[\u0000-\u001f\u007f]/g,"").slice(0,120)};
}
export function geometryLineage(span:FitSpanSelection,sourceFile?:string):NonNullable<CaseContext["geometry"]>{
 return {sourceSha256:span.sourceSha256,segmentId:span.segmentId,revision:span.geometryRevision,...(sourceFile?{sourceFile}:{})};
}
export function readCaseContext(raw:unknown):CaseContext|undefined{
 if(raw===undefined)return undefined;
 const c=raw as CaseContext;
 if(!c||!/^CASE-[A-Z0-9]{8,32}$/.test(c.id)||!clean(c.name,120))throw Error("Invalid case identity");
 const ref=c.reference,g=c.geometry;
 if(ref&&(!["benchmark","preset"].includes(ref.kind)||!clean(ref.id,256)||!ref.id.trim()))throw Error("Invalid case reference lineage");
 if(g&&(!/^[a-f0-9]{64}$/.test(g.sourceSha256)||!clean(g.segmentId,512)||!g.segmentId||!Number.isSafeInteger(g.revision)||g.revision<0||g.sourceFile!==undefined&&!clean(g.sourceFile,512)))throw Error("Invalid case geometry lineage");
 return {id:c.id,name:c.name,...(ref?{reference:{kind:ref.kind,id:ref.id}}:{}),...(g?{geometry:{sourceSha256:g.sourceSha256,segmentId:g.segmentId,revision:g.revision,...(g.sourceFile?{sourceFile:g.sourceFile}:{})}}:{})};
}
const lofKey:Partial<Record<Method,string>>={FIT:"governing_lof",FIP_EI:"lof",TW_EI:"lof",AIV:"lof",TRANS:"adjusted_lof",CAV_FLASH:"lof",SBC:"lof"};
export function assessmentPresentation(method:Method,result:EngineeringResult|null){
 const key=lofKey[method],v=key?result?.values[key]:undefined;
 const lof=typeof v==="number"&&Number.isFinite(v)?v:null;
 // Even fixture matches with a null LOF must remain explicitly unassessed.
 return {scope:"SCREENING_OR_BOUNDED_DIAGNOSTIC_ONLY" as const,engineering_qualified:false,
  current_result:!!result,...(method==='CAV_FLASH'?{physical_regime:result?.values.physical_regime??null,physical_disposition:result?.values.disposition??'NOT_ASSESSED',historical_candidate_lof:result?.values.historical_candidate_lof??null}:{}),lof_metric:key??null,lof,lof_status:lof===null?"NOT_ASSESSED" as const:"SCORE_AVAILABLE" as const};
}
export const referenceMatchLabel=(verdict:string)=>verdict==="Pass"?"Match":verdict;
