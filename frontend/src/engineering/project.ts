import {buildEvidence} from "./buildEvidence.ts";
import {thermowellLabel} from "./thermowellMethod.ts";
import {csvCell} from './csvSafe.ts';
import {readCatalogEvidence,type FieldEvidence} from '../workspace/catalogEvidence.ts';
import {evidenceCategory,methodBasis,methodLimit} from "./guidedCase.ts";
import {frequencyBasis} from "./workbenchPresentation.ts";
import {assessmentPresentation,geometryLineage,newCaseContext,readCaseContext,referenceMatchLabel,type CaseContext} from "./casePresentation.ts";
import type {FluidAdoption} from "./fluidAdoption.ts";
import {parseModalForm,type ModalForm} from "./modal/scenario.ts";
import type {ModalReceipt} from "./modal/pipeModes.ts";
import type {FitSpanSelection} from "./uxml/edit.ts";
import {benchmarkComparisons,type Benchmark} from "./benchmarks.ts";
import {methods,type Method} from "./runner.ts";
import type {EngineeringResult,FieldValues} from "./values.ts";
export const schemaVersion="CFDEI-local-case/1";
export const methodRevision="IR02-static-r1";
export const methodRevisionFor=(m:Method)=>m==="TRANS"?"IR03-A-transient-domain-r1":["MECH","REC","SBC"].includes(m)?"IR03-B-mechanics-r1":m==="RS"?"CV08-diagnostic-r1":methodRevision;
export type RecordedRun={revision:string;mode:"preview"|"reference"|"unlabelled";completedSeconds:number;elapsedMs?:number};
export type GeometryBinding={span:FitSpanSelection;stale:boolean};
export type LocalDraft={method:Method;inputs:FieldValues;inputOrigin?:string;benchmarkId?:string;runMode?:"preview"|"reference";recordedRun?:RecordedRun;geometryBinding?:GeometryBinding;modalForm?:ModalForm;caseContext?:CaseContext;catalogProvenance?:FieldEvidence[]};
export type LocalProject={build_evidence?:Awaited<ReturnType<typeof buildEvidence>>;run_id?:string;run_state?:"CURRENT"|"HISTORICAL"|"NOT_RUN";schema:string;revision:string;method:Method;inputs:FieldValues;result:EngineeringResult|null;status:string;input_origin?:string;geometry_binding?:GeometryBinding;modal_form?:ModalForm;modal_evidence?:{receipt:ModalReceipt;application:"active"|"not-applied"|"stale"};effective_inputs?:FieldValues;fluid_evidence?:FluidAdoption;error?:string;elapsed_ms?:number;run_mode?:"preview"|"reference";benchmark?:ReturnType<typeof benchmarkEvidence>;case_context?:CaseContext;catalog_provenance?:FieldEvidence[];assessment?:ReturnType<typeof assessmentPresentation>;quantity_basis?:Record<string,string>};
export function project(method:Method,inputs:FieldValues,result:EngineeringResult|null,status:string,error?:string,elapsed_ms?:number,benchmark?:Benchmark,run_mode?:"preview"|"reference"):LocalProject{
 const quantity_basis=Object.fromEntries(Object.keys(result?.values??{}).flatMap(k=>{const basis=frequencyBasis(method,k);return basis?[[k,basis+" (Hz)"]]:[];}));
 return {schema:schemaVersion,revision:methodRevisionFor(method),method,inputs,result,status,error,elapsed_ms,run_mode,...(Object.keys(quantity_basis).length?{quantity_basis}:{}),assessment:assessmentPresentation(method,result),benchmark:benchmark&&benchmarkEvidence(benchmark,result)};
}
function benchmarkEvidence(b:Benchmark,result:EngineeringResult|null) {
 return {id:b.id,source:b.source,edition:b.edition,locator:b.locator,originId:b.originId,reference_inputs:b.inputs,
   comparison_scope:"REFERENCE_REPRODUCTION_ONLY" as const,comparisons:benchmarkComparisons(b,result?.values).map(row=>({...row,reference_match:referenceMatchLabel(row.verdict)}))};
}
function readGeometryBinding(raw:unknown,inputs:FieldValues):GeometryBinding|undefined{
 if(raw===undefined)return undefined;
 const b=raw as GeometryBinding,s=b?.span,sec=s?.section;
 if(!s||typeof b.stale!=="boolean"||typeof s.geometryId!=="string"||!Number.isSafeInteger(s.geometryRevision)||s.geometryRevision<0||typeof s.segmentId!=="string"||!/^([a-f0-9]{64})$/.test(s.sourceSha256??"")||
   ![s.startStationMm,s.endStationMm,s.spanMm,sec?.odMm,sec?.wallMm,sec?.idMm].every(v=>typeof v==="number"&&Number.isFinite(v))||
   s.startStationMm<0||s.endStationMm<=s.startStationMm||Math.abs(s.spanMm-(s.endStationMm-s.startStationMm))>1e-6||sec.odMm<=2*sec.wallMm||sec.wallMm<=0||Math.abs(sec.idMm-(sec.odMm-2*sec.wallMm))>1e-6||!["engineeringGeometry","dimensions"].includes(sec.basis))throw Error("Invalid FIT geometry binding");
 const factor=inputs.units==="US"?.0254:1,spanFactor=inputs.units==="US"?.3048:1;
 const close=(a:number,v:number)=>Number.isFinite(a)&&Math.abs(a-v)<=1e-8*Math.max(1,Math.abs(v));
 const matching=close(Number(inputs.od_m)*factor,sec.odMm/1000)&&close(Number(inputs.wall_m)*factor,sec.wallMm/1000)&&close(Number(inputs.id_m)*factor,sec.idMm/1000)&&close(Number(inputs.span_m)*spanFactor,s.spanMm/1000);
 return {stale:b.stale||!matching,span:{geometryId:s.geometryId,geometryRevision:s.geometryRevision,sourceSha256:s.sourceSha256,segmentId:s.segmentId,startStationMm:s.startStationMm,endStationMm:s.endStationMm,spanMm:s.spanMm,section:{odMm:sec.odMm,wallMm:sec.wallMm,idMm:sec.idMm,basis:sec.basis},...(typeof s.startSupportId==="string"?{startSupportId:s.startSupportId}:{}),...(typeof s.endSupportId==="string"?{endSupportId:s.endSupportId}:{})}};
}
export function readProject(raw:string):LocalDraft{
  const p=JSON.parse(raw);
  if(p?.schema!==schemaVersion||!methods.includes(p.method)||!p.inputs||typeof p.inputs!=="object"||Array.isArray(p.inputs))throw Error("Unsupported case file");
  const entries=Object.entries(p.inputs);
  if(entries.some(([k,x])=>["__proto__","prototype","constructor"].includes(k)||!["string","number"].includes(typeof x) ||(typeof x==="number"&&!Number.isFinite(x))))throw Error("Invalid case input");
  const completed=p.result?.values?.time_s;
  const recordedRun=p.method==="DFG2D"&&typeof completed==="number"&&Number.isFinite(completed)&&completed>=0?{
    revision:typeof p.revision==="string"?p.revision.slice(0,100):"unknown revision",
    mode:(p.run_mode==="preview"||p.run_mode==="reference"?p.run_mode:"unlabelled") as RecordedRun["mode"],
    completedSeconds:completed,elapsedMs:typeof p.elapsed_ms==="number"&&Number.isFinite(p.elapsed_ms)&&p.elapsed_ms>=0?p.elapsed_ms:undefined,
  }:undefined;
  const runMode=p.method==="DFG2D"&&(p.run_mode==="preview"||p.run_mode==="reference")?p.run_mode as LocalDraft["runMode"]:undefined;
  const inputs=Object.fromEntries(entries) as FieldValues;const geometryBinding=p.method==="FIT"?readGeometryBinding(p.geometry_binding,inputs):undefined;
  // Legacy source text is not a case ID. Imported reference comparisons are
  // historical only; keep their lineage without restoring active comparison.
  let caseContext=readCaseContext(p.case_context);
  if(!caseContext&&(typeof p.benchmark?.id==="string"||geometryBinding)){
    caseContext=newCaseContext();
    if(typeof p.benchmark?.id==="string"&&p.benchmark.id.trim()&&p.benchmark.id.length<=256&&!/[\u0000-\u001f\u007f]/.test(p.benchmark.id))caseContext.reference={kind:"benchmark",id:p.benchmark.id};
    if(geometryBinding)caseContext.geometry=geometryLineage(geometryBinding.span);
  }
  if(caseContext&&!caseContext.geometry&&geometryBinding)caseContext={...caseContext,geometry:geometryLineage(geometryBinding.span)};
  const catalogProvenance=["FIT","TW","TW_EI"].includes(p.method)?readCatalogEvidence(p.catalog_provenance,inputs,p.method):undefined;
  return {method:p.method,inputs,...(catalogProvenance?.length?{catalogProvenance}:{}),...(caseContext?{caseContext}:{}),...(p.fluid_evidence?{inputOrigin:"Imported manual inputs; historical fluid overlay not applied"}:{}),...(p.method==="FIT"&&p.modal_form?{modalForm:parseModalForm(p.modal_form)}:{}),...(geometryBinding?{geometryBinding}:{}),...(runMode?{runMode}:{}),...(recordedRun?{recordedRun}:{})};
}
export function resultCsv(p:LocalProject & {input_sha256?:string|null}){
  return [["section","key","value"],["case","method",p.method],["case","revision",p.revision],["case","status",p.status],["case","run_id",p.run_id??""],["case","run_state",p.run_state??(p.result?"HISTORICAL":"NOT_RUN")],["case","input_sha256",p.input_sha256??""],["case","method_class",evidenceCategory[p.method]],["case","method_basis_detail",methodBasis[p.method]],
    ...(thermowellLabel(p.method)?[["case","method_basis",thermowellLabel(p.method)]]:[]),
    ["case","assessment_scope","SCREENING_OR_BOUNDED_DIAGNOSTIC_ONLY"],["case","engineering_qualified",false],
    ["case","screening_assessment",JSON.stringify(assessmentPresentation(p.method,p.result))],
    ...(p.build_evidence?[["case","export_build_evidence",JSON.stringify(p.build_evidence)]]:[]),
    ...(p.case_context?[["case","case_id",p.case_context.id],["case","case_context",JSON.stringify(p.case_context)]]:[]),
    ...(p.run_mode?[["case","run_mode",p.run_mode]]:[]),
    ...Object.entries(p.quantity_basis??{}).map(([k,x])=>["quantity_basis",k,x]),
    ...(p.catalog_provenance?.length?[["case","catalog_provenance",JSON.stringify(p.catalog_provenance)]]:[]),
    ...(p.input_origin?[["case","input_origin",p.input_origin]]:[]),
    ...(p.geometry_binding?[["case","geometry_binding",JSON.stringify(p.geometry_binding)]]:[]),
    ...(p.modal_evidence?[["case","pipe_modal_evidence",JSON.stringify(p.modal_evidence)]]:[]),
    ...(p.fluid_evidence?[["case","fluid_evidence",JSON.stringify(p.fluid_evidence)]]:[]),
    ...(p.effective_inputs?Object.entries(p.effective_inputs).map(([k,x])=>["effective_input",k,x]):[]),
    ...Object.entries(p.inputs).map(([k,x])=>["input",k,x]),
    ...Object.entries(p.result?.values??{}).map(([k,x])=>["result",k,x]),
    ...(p.result?.series??[]).flatMap(s=>s.x.map((x,i)=>["series",s.label,JSON.stringify({x,y:s.y[i]})])),
    ...(p.benchmark?[["benchmark","source",JSON.stringify({...p.benchmark,comparisons:undefined})],
      ...p.benchmark.comparisons.map(row=>["comparison",row.key,JSON.stringify(row)])]:[]),
    ...(p.result?.warnings??[]).map(x=>["warning","",x]),...(p.error?[["error","",p.error]]:[])].map(r=>r.map(csvCell).join(",")).join("\n")+"\n";
}
export function meshCsv(r:EngineeringResult){
  const m=r.mesh;if(!m)throw Error("No mesh calculated");
  return "i,j,x_m,y_m,active,field\n"+m.field.map((v,k)=>[k%m.nx,Math.floor(k/m.nx),(m.origin_x_m??m.lx/m.nx/2)+(k%m.nx)*(m.dx_m??m.lx/m.nx),(m.origin_y_m??m.ly/m.ny/2)+Math.floor(k/m.nx)*(m.dy_m??m.ly/m.ny),m.active[k],v].join(",")).join("\n")+"\n";
}

export async function withDigest(p:LocalProject){
  const canonical=JSON.stringify({method:p.method,revision:p.revision,inputs:Object.fromEntries(Object.entries(p.inputs).sort(([a],[b])=>a.localeCompare(b))),...(p.effective_inputs&&p.modal_evidence?.application==="active"?{effective_inputs:Object.fromEntries(Object.entries(p.effective_inputs).sort(([a],[b])=>a.localeCompare(b))),modal_scenario:p.modal_evidence.receipt.scenario,modal_solver:p.modal_evidence.receipt.solverRevision}:{}),...(p.fluid_evidence?{fluid_evidence:p.fluid_evidence,effective_inputs:Object.fromEntries(Object.entries(p.effective_inputs??{}).sort(([a],[b])=>a.localeCompare(b)))}:{})});
  const bytes=new TextEncoder().encode(canonical);
  const build=p.build_evidence??(!p.result||p.run_state==="HISTORICAL"?{status:"NOT_AVAILABLE" as const,buildVersion:null,workers:[]}:await buildEvidence());
  try{const hash=await crypto.subtle.digest("SHA-256",bytes);
    return withValidation(p,canonical,Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join(""),build);
  }catch{return withValidation(p,canonical,null,build);}
}


// Validation is evidence from the exact calculated benchmark snapshot, not a
// declaration of engineering applicability. Missing quantities remain unassessed.
function withValidation(p:LocalProject,canonical:string,digest:string|null,build:Awaited<ReturnType<typeof buildEvidence>>){
 const methodClass=evidenceCategory[p.method],benchmark=p.benchmark;
 const comparisons=benchmark?.comparisons??[];
 const failures=comparisons.filter(c=>["Outside tolerance","Outside range","Different"].includes(c.verdict)).length;
 const missing=comparisons.filter(c=>["Not run","Unavailable"].includes(c.verdict)).length;
 const matched=comparisons.filter(c=>c.verdict==="Pass"&&c.reference!==null&&c.actual!==null).length;
 const auditUnresolved=p.method==="DFG2D"&&p.result?.values.audit_reference_readiness!==undefined&&p.result.values.audit_reference_readiness!=="READY_FOR_COMPARISON";
 const status=!benchmark?"NO_REFERENCE_SELECTED":!p.result?"NOT_RUN":auditUnresolved?"REFERENCE_INCOMPLETE":failures?"REFERENCE_DISCREPANCY":missing?"REFERENCE_INCOMPLETE":!matched?"UNASSESSED":"REFERENCE_REPRODUCED_WITHIN_DECLARED_SCOPE";
 return {...p,canonical_input:canonical,input_sha256:digest,build_evidence:build,build_evidence_scope:"EXPORT_BUILD_WORKER_ASSET_BYTES_NOT_SOLVER_ATTESTATION",method_class:methodClass,method_basis:methodBasis[p.method],
  validation_record:{schema:"CFDEI-benchmark-validation/1",case_id:p.case_context?.id??null,run_id:p.run_id??null,run_state:p.run_state??(p.result?"HISTORICAL":"NOT_RUN"),input_sha256:digest,method:p.method,method_class:methodClass,method_revision:p.revision,build_evidence:build,build_evidence_scope:"EXPORT_BUILD_WORKER_ASSET_BYTES_NOT_SOLVER_ATTESTATION",
   method_limit:methodLimit[p.method],reference:benchmark??null,status,actual:p.result?.values??null,warnings:p.result?.warnings??[],engineering_qualified:false}};
}
