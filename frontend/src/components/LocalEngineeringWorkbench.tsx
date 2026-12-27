import {useDesktopWorkspace} from './DesktopWorkspace';
import {useLocalInventory,useResultHub} from './ResultHubContext';
import {lazy,Suspense,useEffect,useMemo,useRef,useState,useId} from "react";
import {usePreparedCaseExport} from "../hooks/usePreparedCaseExport";
import {beginBrowserRun} from "../engineering/browserRuns";
import {validGraphNumerics} from "../engineering/branchedAcoustic";
import {eiFip} from "../engineering/eiFip";
import {validTransientResult} from "../engineering/localEiScreening";
import {methods,type Method} from "../engineering/runner";
import {methodBasis,inputGroup,evidenceCategory,methodLimit} from "../engineering/guidedCase";
import {dfgCellCounts,dfgPlan,readDfgInputs} from "../engineering/dfgFlow";
import type {WorkerReply} from "../engineering/workerProtocol";
import {convertFitUnits} from "../engineering/fit";
import {profiles} from "../engineering/profiles";
import {project,readProject,resultCsv,meshCsv,methodRevision,type LocalDraft,type LocalProject,type GeometryBinding} from "../engineering/project";
import {type EngineeringResult,type FieldValues} from "../engineering/values";
import {GeometrySupports} from "./GeometrySupports";
import {FitScalarCanvas} from "./FitScalarCanvas";
import {FitModalPanel} from "./FitModalDisclosure";
import {parseModalForm,buildModalScenario,modalSpanBasis,currentReceipt,type ModalForm} from "../engineering/modal/scenario";
import type {ModalReceipt} from "../engineering/modal/pipeModes";
const SupportReferencePanel=lazy(()=>import("./SupportReferencePanel").then(m=>({default:m.SupportReferencePanel})));
import type {ImportedGeometry} from "../engineering/uxml/parse";
import type {FitSpanSelection} from "../engineering/uxml/edit";
import {LocalResult} from "./LocalResult";
import {benchmarks,benchmarkInputs,type Benchmark} from "../engineering/benchmarks";
import {FluidPropertyPanel} from "./FluidPropertyPanel";
import {FLUID_METHODS,type FluidAdoption} from "../engineering/fluidAdoption";
import {BenchmarkComparison} from "./BenchmarkComparison";
import {CaseDecision,CaseProvenance} from "./CaseReviewSummary";
import {fieldRequirement,namedErrorField,inputDisplayUnit,displayUnitLabel,displayValue} from "../engineering/workbenchPresentation";
const WaveSpeedReviewPanel=lazy(()=>import("./WaveSpeedReviewPanel").then(m=>({default:m.WaveSpeedReviewPanel})));
const SourcePropertyReviewPanel=lazy(()=>import("./SourcePropertyReviewPanel").then(m=>({default:m.SourcePropertyReviewPanel})));
import type {SourcePropertyReview,SourcePropertyKind} from "../engineering/sourcePropertyReview";
const SharedInputReviewPanel=lazy(()=>import("./SharedInputReviewPanel").then(m=>({default:m.SharedInputReviewPanel})));
import type {SharedInputSource} from "../engineering/sharedInputReview";
import {CalculationInputChecks} from "./CalculationInputChecks";
import {DisplayNumberInput} from "./DisplayNumberInput";
import {geometryLineage,newCaseContext,readCaseContext,type CaseContext} from "../engineering/casePresentation";
import type {Catalog} from "../workspace/catalog";
import {readCatalogEvidence,type FieldEvidence} from "../workspace/catalogEvidence";
import type {VisualMethod} from "./MethodVisualCanvas";
const MethodVisualCanvas=lazy(()=>import("./MethodVisualCanvas"));
const visualMethods:readonly Method[]=["FIP_EI","FIP","BRANCH_ACOUSTIC","TW_EI","TW","SBC","AIV","TRANS","CAV_FLASH","FIT_SUPPORT","FLOW2D","DFG2D","ACOUSTIC2D"];
const CatalogSchedulePanel=lazy(()=>import("./CatalogSchedulePanel"));
const TwParentCatalogPanel=lazy(()=>import("./TwParentCatalogPanel"));
const storage="cfdei-local-project-v1";
function download(filename:string,content:string,type:string){
 const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=url;a.download=filename;a.hidden=true;document.body.append(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);}
}
type Scope={id:string;title:string;methods:readonly Method[];cases:readonly Benchmark[]};
import {checkedEngineeringResult,safeEngineeringResult,NUMERICAL_RESULT_REVISION} from "../engineering/numericalResult.ts";
type Snapshot={revision:string;method:Method;inputs:FieldValues;result:EngineeringResult|null;numericalContract?:typeof NUMERICAL_RESULT_REVISION;
 selectedBenchmark:string;loadedId?:string;status:string;mode?:"preview"|"reference";recordedRun?:LocalDraft["recordedRun"];historySource?:"Imported"|"Recorded"|"Saved";inputOrigin?:string;geometryBinding?:GeometryBinding;fitFrequencyManual?:boolean;modalForm?:ModalForm;modalApplied?:boolean;fluidApplied?:boolean;sourceReviewApplied?:boolean;caseContext?:CaseContext;catalogProvenance?:FieldEvidence[]};
const interrupted="Previous browser run interrupted; inputs retained";
function contextFromDraft(saved:CaseContext|undefined,benchmarkId?:string,binding?:GeometryBinding):CaseContext{
 let c:CaseContext|undefined;try{c=readCaseContext(saved);}catch{/* Retain inputs, not invalid UI metadata. */}
 c=c??newCaseContext();
 return {...c,...(!c.reference&&benchmarkId?{reference:{kind:"benchmark" as const,id:benchmarkId}}:{}),
   ...(!c.geometry&&binding?{geometry:geometryLineage(binding.span)}:{})};
}
function readDraft(scope:Scope|undefined,method:Method|null):Snapshot|null{
 if(!method)return null;
 try {
   const value=JSON.parse(localStorage.getItem("cfdei-draft/"+(scope?.id??"all")+"/"+method)??"null") as Snapshot|null;
   if(value?.catalogProvenance)try{value.catalogProvenance=readCatalogEvidence(value.catalogProvenance,value.inputs,method);}catch{value.catalogProvenance=undefined;value.result=null;value.status="Stored catalog metadata invalid; inputs retained for review";}
   if(value?.result&&(method==="BRANCH_ACOUSTIC"||method==="FIP_EI")){
    let valid=false;
    try{valid=method==="BRANCH_ACOUSTIC"?validGraphNumerics(value.result,Number(value.inputs.modes),Number(value.inputs.tolerance)):JSON.stringify(value.result.values)===JSON.stringify(eiFip(value.inputs).values);}catch{/* Invalid prior EI domain or numerical result. */}
    if(!valid){value.result=null;value.status="Prior FIP result not current under R01 safeguards; inputs retained, recalculate.";}
   }
   if(value?.result&&method==="TRANS"&&!validTransientResult(value.inputs,value.result)){value.result=null;value.status="Prior transient result not current under R03 phase guard; inputs retained, recalculate."; }
   if(value?.result&&(value.numericalContract!==NUMERICAL_RESULT_REVISION||!safeEngineeringResult(value.result))){value.result=null;value.status="Prior numerical result not current under IR04 safeguards; inputs retained, recalculate.";}
   return value?.revision===methodRevision&&value.method===method&&value.inputs&&typeof value.inputs==="object"?value:null;
 }catch{return null;}
}
const FitCaseRegister=lazy(()=>import("./FitCaseRegister").then(m=>({default:m.FitCaseRegister})));
export function LocalEngineeringWorkbench({draft,temporaryDraft=false,scope,entryFocus,openNative,hasEntryImport,onCaseChange,openResults,sharedGeometry,onSharedGeometryChange,sharedFitObservation,namedWorkspace=false,catalog,transferSource,onSessionDraft,getSessionDraft}:{draft?:LocalDraft|null;temporaryDraft?:boolean;scope?:Scope;entryFocus?:"benchmark"|"inputs";openNative?:()=>void;hasEntryImport?:boolean;onCaseChange?:(p:LocalProject|null)=>void;openResults?:()=>void;sharedGeometry?:ImportedGeometry|null;onSharedGeometryChange?:(next:ImportedGeometry)=>void;sharedFitObservation?:LocalProject["modal_evidence"];namedWorkspace?:boolean;catalog?:Catalog|null;transferSource?:SharedInputSource|null;onSessionDraft?:(p:LocalProject|null,protectedSession:boolean)=>void;getSessionDraft?:(m:Method)=>LocalDraft|undefined}){
 const desktop=useDesktopWorkspace();
 const allowed=scope?.methods??methods, cases=scope?.cases??benchmarks;
 const savedKey=scope?storage+"/"+scope.id:storage;
 const [initialMethod]=useState<Method|null>(()=>{
   if(draft)return draft.method;
   if((entryFocus==="inputs"||namedWorkspace)&&scope)return scope.methods[0]??null;
   try {
     const stored=localStorage.getItem("cfdei-method/"+(scope?.id??"all")) as Method|null;
     if(stored&&allowed.includes(stored))return stored;
   }catch{/* Storage is optional. */}
   return scope?.methods[0]??null;
 });
 const [initial]=useState(()=>draft||entryFocus==="inputs"||namedWorkspace?null:readDraft(scope,initialMethod));
 // A fresh entry is a temporary workspace. Only Save case replaces the
 // existing autosave slot; abandoning the panel leaves the previous draft intact.
 const [temporary,setTemporary]=useState(Boolean(temporaryDraft||!draft&&entryFocus==="inputs"));
 const [confirmReplace,setConfirmReplace]=useState(false);
 const [previousSource,setPreviousSource]=useState<SharedInputSource|null>(transferSource??null);
 const [method,setMethod]=useState<Method|null>(initialMethod),[values,setValues]=useState<FieldValues>(initial?.inputs??draft?.inputs??{});
 const [caseContext,setCaseContext]=useState<CaseContext>(()=>contextFromDraft(initial?.caseContext??draft?.caseContext,initial?.loadedId??draft?.benchmarkId,initial?.geometryBinding??draft?.geometryBinding));
 const [catalogState,setCatalogState]=useState<{caseId:string;rows:FieldEvidence[]}>(()=>({caseId:caseContext.id,rows:initial?.catalogProvenance??draft?.catalogProvenance??[]}));
 const catalogEvidence=catalogState.caseId===caseContext.id?readCatalogEvidence(catalogState.rows,values,method)??[]:[];
 const [geometryBinding,setGeometryBinding]=useState<GeometryBinding|undefined>(initial?.geometryBinding??draft?.geometryBinding);
 const [modalForm,setModalForm]=useState<ModalForm>(()=>parseModalForm(initial?.modalForm??draft?.modalForm));
 const [modalSession,setModalSession]=useState(0);
 const [modalReceipt,setModalReceipt]=useState<ModalReceipt|null>(null),[modalApplied,setModalApplied]=useState(false),[modalBusy,setModalBusy]=useState(false);
 const modalBasis=useMemo(()=>{try{return modalSpanBasis(values,geometryBinding,sharedGeometry?.draft,modalForm);}catch{return null;}},[values,geometryBinding,sharedGeometry,modalForm]);
 const modalBuild=useMemo(()=>{if(method!=="FIT"||!hasEntryImport)return {scenario:null,error:"FIT only"};try{return {scenario:buildModalScenario(values,geometryBinding,sharedGeometry?.draft,modalForm),error:""};}catch(e){return {scenario:null,error:e instanceof Error?e.message:String(e)};}},[method,hasEntryImport,values,geometryBinding,sharedGeometry,modalForm]);
 const modalCurrent=currentReceipt(modalReceipt,modalBuild.scenario);
 const activeModal=Boolean(modalApplied&&modalCurrent);
 const [fluidAdoption,setFluidAdoption]=useState<FluidAdoption|null>(null),[fluidEpoch,setFluidEpoch]=useState(0);
 const [propertyReviews,setPropertyReviews]=useState<SourcePropertyReview[]>([]);
 const reviewedOverlay=Object.assign({},...propertyReviews.map(r=>r.applied));
 const effectiveValues:FieldValues={...values,...fluidAdoption?.applied,...reviewedOverlay,...(activeModal?{fn_hz:modalReceipt!.solution!.modeHz,fn_rpm:undefined}:{})};
 const [fitFrequencyManual,setFitFrequencyManual]=useState(initial?.fitFrequencyManual??Boolean(draft));
 const actualInventoryResult=useRef<EngineeringResult|null>(null);
 const [result,setResult]=useState<EngineeringResult|null>(initial?.geometryBinding?.stale||initial?.modalApplied||initial?.fluidApplied||initial?.sourceReviewApplied?null:initial?.result??null);
 const [status,setStatus]=useState((initial?.sourceReviewApplied?"Saved source-property proposal needs fresh review and explicit apply":initial?.fluidApplied?"Saved fluid adoption needs fresh calculation and explicit apply":initial?.modalApplied?"Saved modal application needs a fresh modal run and explicit adoption":initial?.status)??(draft?"Inputs loaded; recompute to verify":initialMethod?"Enter inputs":"Choose a method"));
 const [running,setRunning]=useState(false);
 const [progress,setProgress]=useState<{completed:number;total:number}|null>(null);
 const [timing,setTiming]=useState<{startup?:number;solve?:number;render?:number}>({});
 const [renderStarted,setRenderStarted]=useState<number|null>(null);
 const [mode,setMode]=useState<"preview"|"reference">(draft?.runMode??initial?.mode??"reference");
 const [history,setHistory]=useState<LocalDraft["recordedRun"]>(draft?.recordedRun??initial?.recordedRun);
 const [historySource,setHistorySource]=useState<"Imported"|"Recorded"|"Saved">(draft?"Imported":initial?.historySource??"Recorded");
 const [inputOrigin,setInputOrigin]=useState(initial?.inputOrigin??draft?.inputOrigin??(draft?.benchmarkId?"Reference benchmark":draft?"Imported evidence":"Manual entry"));
 const [error,setError]=useState(""),[elapsed,setElapsed]=useState<number|undefined>();
 const [benchmarkSearch,setBenchmarkSearch]=useState("");
 const [benchmarkOpen,setBenchmarkOpen]=useState(entryFocus==="benchmark");
 const [engineeringUnits,setEngineeringUnits]=useState(()=>{try{return localStorage.getItem("cfdei-engineering-display-units")==="yes"}catch{return false}});
 const [selectedBenchmark,setSelectedBenchmark]=useState(initial?.selectedBenchmark??draft?.benchmarkId??"");
 const [loadedBenchmark,setLoadedBenchmark]=useState<Benchmark|null>(()=>cases.find(b=>b.id===(initial?.loadedId??draft?.benchmarkId))??null);
 useEffect(()=>{
   if(!method||temporary||namedWorkspace)return;
   const persistResult=method==="DFG2D"||fluidAdoption||propertyReviews.length||modalApplied&&!modalCurrent?null:result;
   const snapshot:Snapshot={revision:methodRevision,method,inputs:values,result:persistResult?safeEngineeringResult(persistResult):null,numericalContract:NUMERICAL_RESULT_REVISION,selectedBenchmark,
     loadedId:loadedBenchmark?.id,mode,inputOrigin,caseContext,catalogProvenance:catalogEvidence,geometryBinding,fitFrequencyManual,fluidApplied:Boolean(fluidAdoption),sourceReviewApplied:propertyReviews.length>0,modalForm:method==="FIT"?modalForm:undefined,modalApplied:method==="FIT"?activeModal:undefined,recordedRun:method==="DFG2D"&&result?
       {revision:methodRevision,mode,completedSeconds:Number(result.values.time_s),elapsedMs:elapsed}:history,
     historySource:method==="DFG2D"&&result?"Recorded":historySource,
     status:running?interrupted:persistResult?"Calculated":
       result?"Inputs retained; calculate to refresh":status};
   try {
     localStorage.setItem("cfdei-draft/"+(scope?.id??"all")+"/"+method,JSON.stringify(snapshot));
     localStorage.setItem("cfdei-method/"+(scope?.id??"all"),method);
   }catch{/* An open panel still works when the browser disallows persistence. */}
 },[scope,method,values,result,selectedBenchmark,loadedBenchmark,status,running,mode,temporary,history,historySource,elapsed,inputOrigin,geometryBinding,fitFrequencyManual,modalForm,activeModal,modalApplied,modalCurrent,fluidAdoption,propertyReviews,caseContext,catalogState,namedWorkspace]);
 const benchmarkControl=useRef<HTMLSelectElement>(null),methodControl=useRef<HTMLSelectElement>(null);
 const fieldId=useId();
 const calculateControl=useRef<HTMLButtonElement>(null),restoreCalculateFocus=useRef(false);
 useEffect(()=>{
   if(entryFocus==="benchmark")benchmarkControl.current?.focus();
   if(entryFocus==="inputs")methodControl.current?.focus();
 },[entryFocus]);
 const worker=useRef<Worker|null>(null),generation=useRef(0),started=useRef(0),busy=useRef(false);
 const releaseRun=useRef<(()=>void)|null>(null);
 const terminate=()=>{generation.current++;worker.current?.terminate();worker.current=null;busy.current=false;releaseRun.current?.();releaseRun.current=null;setRunning(false);setProgress(null);};
 function invalidateAppliedModal(message:string){
   if(modalApplied){if(busy.current)terminate();else generation.current++;setModalApplied(false);setResult(null);setElapsed(undefined);setTiming({});setRenderStarted(null);setStatus(message);}
 }
 function resetModal(next?:ModalForm){setModalSession(x=>x+1);setModalForm(parseModalForm(next));setModalReceipt(null);setModalApplied(false);setModalBusy(false);}
 useEffect(()=>{if(modalApplied&&!modalCurrent)invalidateAppliedModal("Model frequency stale; calculate with manual/measured frequency or rerun modal scenario");},[modalApplied,modalCurrent]);
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();worker.current=null;busy.current=false;releaseRun.current?.();releaseRun.current=null;},[]);
 useEffect(()=>{
   if(!result||renderStarted===null)return;
   let second=0;
   const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{
     setTiming(t=>({...t,render:performance.now()-renderStarted}));
   });});
   return ()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);};
 },[result,renderStarted]);
 function invalidatePropertyResult(message:string){if(busy.current)terminate();else generation.current++;setResult(null);setLoadedBenchmark(null);setElapsed(undefined);setTiming({});setRenderStarted(null);setHistory(undefined);setStatus(message);}
 function removeReview(kind:SourcePropertyKind){setPropertyReviews(r=>r.filter(x=>x.kind!==kind));invalidatePropertyResult("Reviewed property removed; manual inputs retained");}
 function removeFluid(){setPropertyReviews(prev=>prev.filter(r=>r.kind!=="gamma"));if(busy.current)terminate();else generation.current++;setFluidAdoption(null);setResult(null);setElapsed(undefined);setTiming({});setRenderStarted(null);setStatus("Fluid adoption removed; retained manual inputs require recalculation");}
 function edit(next:FieldValues,keepGeometry=false){setPropertyReviews([]);setCatalogState(c=>({...c,rows:readCatalogEvidence(c.rows,next,method)??[]}));setFluidAdoption(null);setFluidEpoch(x=>x+1);if(method==="FIT"&&(next.fn_hz!==values.fn_hz||next.fn_rpm!==values.fn_rpm)){setFitFrequencyManual(true);setModalApplied(false);}
   if(method==="FIT"&&!keepGeometry&&["od_m","wall_m","id_m","span_m"].some(k=>next[k]!==values[k])){setModalApplied(false);setModalForm(f=>({...f,engaged:false,materialReview:f.materialReview?{...f.materialReview,state:"HISTORICAL"}:undefined,revision:f.revision+1}));}const manualGeometry=Boolean(geometryBinding&&!geometryBinding.stale&&!keepGeometry&&["od_m","wall_m","id_m","span_m"].some(k=>next[k]!==values[k]));if(manualGeometry)setGeometryBinding(undefined);setInputOrigin(v=>manualGeometry?"Manual geometry (edited after UXML)":v.startsWith("Edited ")?v:v.startsWith("Local plant batch ")?"Edited "+v:"Edited "+v.toLowerCase());setConfirmReplace(false);setLoadedBenchmark(null);const wasRunning=busy.current;if(wasRunning)terminate();else generation.current++;
   setValues(next);setResult(null);setError("");setElapsed(undefined);setTiming({});setRenderStarted(null);setHistory(undefined);
   setStatus(wasRunning?"Run cancelled after input edit; calculate to refresh":"Inputs edited; run to refresh");
 }
 function choose(m:Method|null){
   if(method&&m!==method)setPreviousSource({method,caseId:caseContext.id,name:caseContext.name,inputs:{...values},origin:inputOrigin});
   if(temporary||namedWorkspace){
    onSessionDraft?.(p,true);
    const kept=m?getSessionDraft?.(m):undefined;
    if(kept){
     const cx=contextFromDraft(kept.caseContext,kept.benchmarkId,kept.geometryBinding);
     setMethod(m);edit(kept.inputs);setCaseContext(cx);setCatalogState({caseId:cx.id,rows:kept.catalogProvenance??[]});resetModal(kept.modalForm);setGeometryBinding(kept.geometryBinding);setFitFrequencyManual(true);setInputOrigin(kept.inputOrigin??"Retained session draft");setSelectedBenchmark(kept.benchmarkId??"");setLoadedBenchmark(cases.find(b=>b.id===kept.benchmarkId)??null);setMode(kept.runMode??"reference");setStatus("Unsaved workspace inputs restored; calculate to verify");return;
    }
   }
   const previous=temporary||namedWorkspace?null:readDraft(scope,m);
   setMethod(m);edit(previous?.inputs??{});const cx=contextFromDraft(previous?.caseContext,previous?.loadedId,previous?.geometryBinding);setCaseContext(cx);setCatalogState({caseId:cx.id,rows:previous?.catalogProvenance??[]});resetModal(previous?.modalForm);setGeometryBinding(previous?.geometryBinding);setFitFrequencyManual(previous?.fitFrequencyManual??false);setInputOrigin(previous?.inputOrigin??"Manual entry");
   setSelectedBenchmark(previous?.selectedBenchmark??"");setBenchmarkSearch("");
   setLoadedBenchmark(cases.find(b=>b.id===previous?.loadedId)??null);
   setResult(previous?.geometryBinding?.stale||previous?.modalApplied||previous?.fluidApplied||previous?.sourceReviewApplied?null:previous?.result??null);setMode(previous?.mode??"reference");setHistory(previous?.recordedRun);setHistorySource(previous?.historySource??"Recorded");
   setStatus(previous?.fluidApplied?"Saved fluid adoption needs fresh calculation and explicit apply":previous?.modalApplied?"Saved modal application needs fresh run and adoption":previous?.status??(m?"Enter inputs":"Choose a method"));
 }
 const benchmarkTerm=benchmarkSearch.trim().toLowerCase();
 const visibleCases=cases.filter(b=>allowed.includes(b.method));
 const exactBenchmark=visibleCases.find(b=>b.id.toLowerCase()===benchmarkTerm);
 const matchingCases=exactBenchmark?[exactBenchmark]:visibleCases.filter(b=>!benchmarkTerm||[b.id,b.label,b.method,b.source,b.edition,b.locator].join(" ").toLowerCase().includes(benchmarkTerm));
 function loadBenchmark(){const b=matchingCases.find(x=>x.id===selectedBenchmark);if(!b)return;setMethod(b.method);edit(benchmarkInputs(b));setCaseContext({...newCaseContext(),reference:{kind:"benchmark",id:b.id}});resetModal();setGeometryBinding(undefined);setFitFrequencyManual(false);setInputOrigin("Reference benchmark");setMode("reference");setLoadedBenchmark(b);setStatus("Benchmark inputs loaded; calculate to compare");}
 const plan=(()=>{
   if(method!=="DFG2D")return null;
   try{return dfgPlan(readDfgInputs(values));}catch{return null;}
 })();
 const dfgNx=plan?.nx,dfgNy=plan?.ny,dfgDx=plan?.dx,dfgD=Number(values.diameter_m);
 const dfgCounts=useMemo(()=>dfgNx&&dfgNy&&dfgDx?dfgCellCounts(dfgNx,dfgNy,dfgDx,dfgD):null,[dfgNx,dfgNy,dfgDx,dfgD]);
 function loadPreview(){
   // A visible, editable case, never a hidden override of a reference run.
   if(!plan||plan.steps<1)return;
   const stepLimit=Math.min(plan.steps,120,Math.max(1,Math.floor(2e6/(plan.nx*plan.ny))));
   const duration=Math.min(Number(values.duration_s),(stepLimit-.5)*plan.dt);
   edit({...values,duration_s:duration,sample_start_s:0,sample_interval_s:Math.min(Number(values.sample_interval_s),duration)});
   setMode("preview");setStatus("Short preview inputs loaded; explicitly run to calculate");
 }
 function solve(){
   if(!method||geometryBinding?.stale||modalBusy)return;restoreCalculateFocus.current=document.activeElement===calculateControl.current;if(busy.current)terminate();else generation.current++;
   setResult(null);setError("");setTiming({});setElapsed(undefined);setRenderStarted(null);setProgress(null);setRunning(true);
   setStatus("Starting local worker");started.current=performance.now();
   const id=generation.current;
   try{
     const w=worker.current??new Worker(new URL("../engineering/worker.ts",import.meta.url),{type:"module"});worker.current=w;busy.current=true;
     releaseRun.current=beginBrowserRun();
     w.onmessage=(e:MessageEvent<WorkerReply>)=>{
       const msg=e.data;
       if(msg.id!==id||id!==generation.current)return;
       if(msg.type==="started"){
         setTiming({startup:performance.now()-started.current});
         setStatus("Running local worker");return;
       }
       if(msg.type==="progress"){setProgress(msg);return;}
       setElapsed(performance.now()-started.current);
       setTiming(t=>({...t,solve:msg.solveMs}));
       setProgress(null);setRunning(false);busy.current=false;releaseRun.current?.();releaseRun.current=null;
       if(msg.type==="failed"){setError(msg.error);setStatus("Review input");}
       else {try{const verified=checkedEngineeringResult(msg.result);setRenderStarted(performance.now());actualInventoryResult.current=verified;setResult(verified);setStatus("Calculated");}catch(err){actualInventoryResult.current=null;setResult(null);setError(err instanceof Error?err.message:String(err));setStatus("Review input");}}
     };
     w.onerror=e=>{if(id!==generation.current)return;terminate();setError(e.message||"Worker execution failed");setStatus("Worker error");};
     w.postMessage({id,method,values:effectiveValues,telemetry:true});
   }catch(e){terminate();setError(String(e));setStatus("Worker error");}
 }
 const unitRoundTrip=useRef<{caseId:string;system:string;before:FieldValues;after:string}|null>(null);
 function switchUnits(to:string){
   try{
    const previous=unitRoundTrip.current,system=values.units==="US"?"US":"SI",target=to==="US"?"US":"SI";
    // Only recover the exact preceding entered values when every converted
    // field and the case identity are unchanged. Any real edit invalidates it.
    const next=previous&&previous.caseId===caseContext.id&&previous.system===target&&previous.after===JSON.stringify(values)?{...previous.before,units:to}:convertFitUnits(values,to);
    unitRoundTrip.current=system===target?null:{caseId:caseContext.id,system,before:{...values},after:JSON.stringify(next)};
    edit(next,true);
   }catch(e){setError(e instanceof Error?e.message:String(e));}
 }
 function restorePreviousDraft(){
   const prior=readDraft(scope,method);
   if(!prior){setStatus("No previous method draft");return;}
   edit(prior.inputs);const cx=contextFromDraft(prior.caseContext,prior.loadedId,prior.geometryBinding);setCaseContext(cx);setCatalogState({caseId:cx.id,rows:prior.catalogProvenance??[]});resetModal(prior.modalForm);setGeometryBinding(prior.geometryBinding);setFitFrequencyManual(prior.fitFrequencyManual??false);setInputOrigin(prior.inputOrigin??"Saved draft");setMode(prior.mode??"reference");setHistory(prior.recordedRun);setHistorySource(prior.historySource??"Recorded");
   setSelectedBenchmark(prior.selectedBenchmark);setLoadedBenchmark(cases.find(b=>b.id===prior.loadedId)??null);
   setStatus("Previous draft restored; calculate to verify");
 }
 function restore(raw:string,source:"Imported"|"Saved"="Imported"){try{const p=readProject(raw);if(!allowed.includes(p.method))throw Error("Open this case in its mechanism or All methods");setSelectedBenchmark("");setMethod(p.method);edit(p.inputs);const cx=contextFromDraft(p.caseContext,undefined,p.geometryBinding);setCaseContext(cx);setCatalogState({caseId:cx.id,rows:p.catalogProvenance??[]});resetModal(p.modalForm);setGeometryBinding(p.geometryBinding);setFitFrequencyManual(true);setInputOrigin(p.inputOrigin??(source==="Saved"?"Saved draft":"Imported evidence"));setHistory(p.recordedRun);setHistorySource(source);setMode(p.runMode??"reference");setStatus(p.inputOrigin?.includes("fluid overlay")?"Imported manual values only; fresh property calculation and apply required":"Inputs loaded; recompute to verify");}catch(e){setError(String(e));}}
 const fieldLabel=(label:string)=>method==="FIT"&&values.units==="US"?label.replace("(m)","(in)").replace("span (in)","span (ft)").replace("kg/m³","lb/ft³").replace("kg/s","lb/s").replace("Pa·s","cP").replace("m/s","ft/s"):label;
 const visible=(key:string)=>{
   if(method==="FIT"&&/^(gas|liquid)_(mass|density)/.test(key))return values.phase==="multiphase";
   if(method==="FLOW2D"&&["radius_m","center_x_m","center_y_m"].includes(key))return values.geometry==="cylinder";
   if(method==="TW"&&["root_translation_n_m","root_rotation_nm_rad"].includes(key))return values.mounting==="springs";
   if(method==="TW"&&key==="sensor_point_location_m")return values.sensor_point_mass_kg!==undefined&&values.sensor_point_mass_kg!=="";
   if(method==="TRANS"&&["reach_m","ramp_s","duration_s"].includes(key))return values.event==="reservoir_ramp";
   if(method==="TRANS"&&["initial_p_gauge_pa","reference_pa"].includes(key))return values.pressure_basis==="gauge"||String(values[key]??"").trim()!=="";
   if(method==="TRANS"&&key==="initial_p_abs_pa")return values.pressure_basis!=="gauge"||String(values[key]??"").trim()!=="";
   if(method==="AIV"&&key==="reference_pa")return values.pressure_basis==="gauge";
   if(key==="reduced_length_m")return values.geometry==="stepped"||values.shape==="stepped";
   if(method==="FIP"&&["source_pressure_pa","attenuation_np_m","forced_termination"].includes(key))return values.forcing_hz!==undefined&&values.forcing_hz!=="";
   if(method==="FIP"&&["termination_r","termination_x"].includes(key))return values.forcing_hz!==undefined&&values.forcing_hz!==""&&values.forced_termination==="impedance";
   return true;
 };
 const inputFields=method?profiles[method].fields.filter(f=>visible(f.key)):[];
 const phaseGuardFields=new Set(["phase","pressure_basis","initial_p_abs_pa","initial_p_gauge_pa","reference_pa","temperature_k","p_vapor_pa","pressure_uncertainty_pa","phase_property_basis"]);
 const formGroup=(key:string)=>method==="SBC"&&["young_pa","density_kg_m3"].includes(key)?"Material and structural properties":method==="TRANS"?key==="event"?"Model":phaseGuardFields.has(key)?"Optional phase-domain check":inputGroup(key):inputGroup(key);
 const groups=method==="TRANS"?["Model","Geometry","Fluid and operating conditions","Method options","Optional phase-domain check"]:method==="SBC"?["Geometry","Material and structural properties","Fluid and operating conditions","Method options"]:["Geometry","Fluid and operating conditions","Method options"];
 // Structured messages from the existing validators name known, visible fields only.
 const errorField=namedErrorField(error,inputFields);
 const visibleResult=modalApplied&&!modalCurrent?null:result;
 const p=useMemo(()=>method?{...project(method,values,visibleResult,status,error,elapsed,loadedBenchmark??undefined,method==="DFG2D"?mode:undefined),input_origin:inputOrigin,case_context:caseContext,...((method==="FIT"||method==="TW"||method==="TW_EI"||method==="SBC")&&catalogEvidence.length?{catalog_provenance:catalogEvidence}:{}),geometry_binding:method==="FIT"?geometryBinding:undefined,
   ...(method==="FIT"&&hasEntryImport?{modal_form:modalForm,...(modalReceipt?{modal_evidence:{receipt:modalReceipt,application:activeModal?"active" as const:modalCurrent?"not-applied" as const:"stale" as const}}:{}),}:{}),...(fluidAdoption?{fluid_evidence:fluidAdoption}:{}),...(propertyReviews.length?{source_property_evidence:propertyReviews}:{}),...((activeModal||fluidAdoption||propertyReviews.length)?{effective_inputs:effectiveValues}:{})}:null,[method,values,visibleResult,status,error,elapsed,loadedBenchmark,mode,inputOrigin,geometryBinding,hasEntryImport,modalForm,modalReceipt,activeModal,modalCurrent,fluidAdoption,propertyReviews,caseContext,catalogState,namedWorkspace]);

 const preparedExport=usePreparedCaseExport(p);
 const scrollToReview=(id:string)=>{const target=document.getElementById(id);if(target){target.scrollIntoView({block:"start"});target.focus({preventScroll:true});}};
 const openModalReview=()=>{const node=document.getElementById(fieldId+"-modal")?.querySelector("details");if(node)node.open=true;scrollToReview(fieldId+"-modal");};
 const modalAdoptionLabel=activeModal?"Model frequency adopted":modalReceipt?.status==="completed"?(modalCurrent?"Modal evidence not adopted":"Modal evidence stale / not applied"):"No adopted model frequency";

 useLocalInventory(p,sharedGeometry,Boolean(hasEntryImport),Boolean(visibleResult&&visibleResult===actualInventoryResult.current));
 const {nav}=useResultHub();const lastInventoryNav=useRef(0);useEffect(()=>{if(!nav||!p||nav.documentId!==p.case_context?.id||nav.selection||lastInventoryNav.current===nav.sequence)return;lastInventoryNav.current=nav.sequence;requestAnimationFrame(()=>{if(nav.method==="FIT_MODAL")openModalReview();else scrollToReview(fieldId+"-result");});},[nav,p?.case_context?.id,fieldId]);
 useEffect(()=>{onCaseChange?.(p);},[onCaseChange,p]);
 useEffect(()=>{onSessionDraft?.(p,temporary||namedWorkspace);},[onSessionDraft,p,temporary,namedWorkspace]);
 useEffect(()=>{if(errorField)document.getElementById(fieldId+"-"+errorField)?.focus();},[errorField,error,fieldId]);
 useEffect(()=>{if(!running&&restoreCalculateFocus.current){restoreCalculateFocus.current=false;if(!errorField&&document.activeElement===document.body)calculateControl.current?.focus();}},[running,errorField]);
 function saveCase(replace=false){
   try{
     if(!p||namedWorkspace)return;
     if(temporary&&!replace&&(Object.values(readDraft(scope,method)?.inputs??{}).some(v=>v!==undefined&&v!=="")||localStorage.getItem(savedKey))){setConfirmReplace(true);return;}
     localStorage.setItem(savedKey,JSON.stringify(p));setTemporary(false);setConfirmReplace(false);setStatus("Case saved on this device");
   }catch(e){setError(String(e));}
 }
 const fitCanvas=method==="FIT"&&hasEntryImport;
 const methodCanvas=Boolean(method&&hasEntryImport&&visualMethods.includes(method));
 const geometryCanvas=fitCanvas?<div className="fit-canvas-pane">      {geometryBinding&&<div className="geometry-binding" data-geometry-binding={geometryBinding.stale?"stale":"current"}>
        <strong>{geometryBinding.stale?"Imported geometry changed: reapply span before Calculate":"Applied UXML span · explicit screening assumption"}</strong>
        <p>{geometryBinding.span.segmentId} · revision {geometryBinding.span.geometryRevision} · {geometryBinding.span.spanMm.toFixed(3)} mm</p>
        {geometryBinding.stale&&<button onClick={()=>{invalidateAppliedModal("Geometry source changed; model frequency removed");setModalForm(f=>({...f,engaged:false,revision:f.revision+1}));setGeometryBinding(undefined);setInputOrigin("Manual geometry (former imported scalar values)");setStatus("Manual geometry selected; review dimensions and calculate");}}>Use retained scalar geometry manually</button>}
      </div>}
      <GeometrySupports namedWorkspace={namedWorkspace} caseId={caseContext.id} scalarCanvas={<FitScalarCanvas key={caseContext.id} values={values} engineeringUnits={engineeringUnits} sourceBound={!!geometryBinding} activeAdoption={!!fluidAdoption||activeModal} onEdit={edit} onInspect={key=>document.getElementById(fieldId+"-"+key)?.focus()}/>} initialGeometry={sharedGeometry} onSharedGeometryChange={onSharedGeometryChange} onGeometryChange={(id,revision)=>{
        if(geometryBinding&&(geometryBinding.span.geometryId!==id||geometryBinding.span.geometryRevision!==revision)){edit(values,true);setModalApplied(false);setModalForm(f=>({...f,engaged:false,revision:f.revision+1}));setGeometryBinding({...geometryBinding,stale:true});setStatus("Geometry changed; reapply a qualified FIT span");}
      }} onApply={span=>{
        setModalApplied(false);setModalForm(f=>({...f,engaged:false,revision:f.revision+1}));const odM=span.section.odMm/1000,wallM=span.section.wallMm/1000;
        const geometry=convertFitUnits({units:"SI",od_m:odM,wall_m:wallM,id_m:odM-2*wallM,span_m:span.spanMm/1000},values.units==="US"?"US":"SI");
        const clearReferenceFrequency=!fitFrequencyManual&&/reference|benchmark/i.test(inputOrigin)&&(values.fn_hz!==undefined||values.fn_rpm!==undefined);
        edit({...values,...geometry,...(clearReferenceFrequency?{fn_hz:undefined,fn_rpm:undefined}:{})},true);
        if(clearReferenceFrequency)setFitFrequencyManual(false);
        setGeometryBinding({span,stale:false});setCaseContext(c=>({...c,geometry:geometryLineage(span,sharedGeometry?.draft.source.sha256===span.sourceSha256?sharedGeometry.draft.source.fileName:undefined)}));setInputOrigin("Imported UXML · explicitly applied scalar span");setStatus(clearReferenceFrequency?"Geometry applied; unrelated reference frequency cleared; enter justified Hz if available":"Geometry applied; calculate to verify");
      }}/>
</div>:null;
 const openSourceReview=()=>{const node=document.getElementById(fieldId+"-source-props");const details=node?.querySelector("details");if(details)details.open=true;scrollToReview(fieldId+"-source-props");};
 const openFluidReview=()=>{const node=document.getElementById(fieldId+"-fluid");const details=node?.querySelector("details");if(details)details.open=true;scrollToReview(fieldId+"-fluid");};
 return <section className="local-workbench" onKeyDown={e=>{if(e.ctrlKey&&e.key==="Enter"&&e.target instanceof HTMLElement&&e.target.hasAttribute("data-field")&&calculateControl.current&&!calculateControl.current.disabled){e.preventDefault();calculateControl.current.click();}}}>
  <div className="case-selectors r13-method-header"><h2>{scope?.title??"Advanced Diagnostics · all methods"}</h2><label><span className="method-label">Method</span><select ref={methodControl} aria-label="Local method" value={method??""} onChange={e=>choose(e.target.value as Method||null)}>{!scope&&<option value="">Choose method</option>}{allowed.map(m=><option key={m} value={m}>{profiles[m].title}</option>)}</select></label>
  <details className="benchmark-chooser" open={benchmarkOpen} onToggle={e=>setBenchmarkOpen(e.currentTarget.open)}><summary>Frozen reference benchmarks</summary><div className="benchmark-controls benchmark-search"><label>Find reference benchmark<input aria-label="Search reference benchmarks" value={benchmarkSearch} placeholder="Name, ID or source" onChange={e=>{setBenchmarkSearch(e.target.value);setSelectedBenchmark("");}}/></label><label>Benchmark<select ref={benchmarkControl} aria-label="Local benchmark" value={selectedBenchmark} onChange={e=>setSelectedBenchmark(e.target.value)}><option value="">Choose a benchmark</option>{allowed.filter(m=>matchingCases.some(b=>b.method===m)).map(m=><optgroup key={m} label={profiles[m].title}>{matchingCases.filter(b=>b.method===m).map(b=><option key={b.id} value={b.id} title={b.source}>{b.label} · {b.id}</option>)}</optgroup>)}</select></label><button onClick={loadBenchmark} disabled={!matchingCases.some(b=>b.id===selectedBenchmark)}>Load benchmark</button>{benchmarkSearch&&<p data-benchmark-search-count>{matchingCases.length} matching reference cases</p>}{matchingCases.some(b=>b.id===selectedBenchmark)&&<p className="field-hint" data-selected-benchmark-source>Selected source: {matchingCases.find(b=>b.id===selectedBenchmark)?.source}. Load explicitly to reproduce the reference.</p>}</div></details></div>

  {method&&p&&<div className="case-action-row" data-uxg-anchor="review" tabIndex={-1} aria-label="Current case controls">
    <div className="case-identity-row"><div><strong data-workbench-case-id>{caseContext.id}</strong><span className="case-tag">{profiles[method].title}</span></div>
      <label className="case-name-field">Case name<input aria-label="Case name" maxLength={120} placeholder="Optional engineer name" value={caseContext.name} onChange={e=>setCaseContext(c=>({...c,name:e.target.value.replace(/[\u0000-\u001f\u007f]/g,"")}))}/></label>
      <span className="case-lineage-brief" data-workbench-reference>{caseContext.reference?"Reference lineage: "+caseContext.reference.id:"No reference lineage"} · {loadedBenchmark?"comparison active":"no active comparison"}</span>
    </div>
    <div className="local-actions case-action-buttons"><button ref={calculateControl} disabled={running||modalBusy||Boolean(geometryBinding?.stale)} onClick={solve}>{method==="DFG2D"?(mode==="preview"?"Run DFG preview":"Run DFG reference"):"Calculate locally"}</button>
      <button disabled={!running} onClick={()=>{terminate();setStatus("Cancelled; inputs retained");}}>Cancel worker</button>
      {!namedWorkspace?<button onClick={()=>saveCase()}>Save case</button>:<span>Named case: save revisions from Offline projects and catalogs</span>}<button className="case-jump" onClick={()=>{const first=document.getElementById(fieldId+"-inputs")?.querySelector<HTMLElement>("[data-field]");first?.scrollIntoView({block:"center"});first?.focus({preventScroll:true});}}>Jump to inputs</button>{visibleResult&&<button className="case-jump" onClick={()=>scrollToReview(fieldId+"-result")}>Jump to current result</button>}{openResults&&<button onClick={openResults}>View local result</button>}{method==="FIT"&&hasEntryImport&&<><button onClick={()=>document.getElementById("uxml-import")?.focus()}>Open UXML geometry</button><button onClick={openModalReview}>Review modal model</button><button onClick={openFluidReview}>Review fluid properties</button></>}
      {confirmReplace&&<div role="group" aria-label="Replace previous case">
        <p>A previous draft or saved case exists for this workbench. Replace it with this case?</p>
        <button onClick={()=>saveCase(true)}>Replace previous case</button>
        <button onClick={()=>setConfirmReplace(false)}>Keep editing</button>
      </div>}
    </div>
  <div className="case-status-line"><p role="status" data-local-status>{status}{elapsed===undefined?"":" · "+elapsed.toFixed(1)+" ms"}</p><CaseDecision p={p} compact/>{method==="SBC"&&visibleResult&&visibleResult.values.lof!=null&&visibleResult.values.first_rayleigh_hz==null&&<strong className="case-risk" data-sbc-partial>EI score only · cantilever not assessed</strong>}{method==="SBC"&&visibleResult&&visibleResult.values.lof==null&&visibleResult.values.first_rayleigh_hz!=null&&<strong className="case-risk" data-sbc-partial>Nominal cantilever only · EI score not assessed</strong>}{method==="AIV"&&visibleResult&&visibleResult.values.source_pwl_db==null&&<strong className="case-risk" data-aiv-partial>Pressure review only · sound power not assessed</strong>}</div>
  <div className="case-warning-links">
    {geometryBinding&&<span data-case-geometry-state>{geometryBinding.stale?"Stale UXML span":"Applied UXML span"} · {caseContext.geometry?.sourceFile??"Source digest bound"} · rev {geometryBinding.span.geometryRevision}</span>}
    {geometryBinding?.stale&&<strong className="case-risk">Geometry stale: reapply selected span</strong>}
    {method==="FIT"&&hasEntryImport&&<><span data-case-modal-state>{modalAdoptionLabel}</span>{modalBasis&&modalBasis.span.lengthM/modalBasis.sectionSI.odM<10&&<button className="case-warning-link" onClick={openModalReview}>Short span L/OD &lt; 10 · review warning</button>}{modalForm.rows.length>0&&!modalBuild.scenario&&<button className="case-warning-link" onClick={openModalReview}>Modal review blocked · see reason</button>}</>}
    {!!visibleResult?.warnings.length&&<button className="case-warning-link" onClick={()=>scrollToReview(fieldId+"-result")}>Review {visibleResult.warnings.length} calculation warning{visibleResult.warnings.length===1?"":"s"}</button>}
  </div>
  {running&&<p>Changing inputs, method or mechanism cancels this run. Inputs are retained where browser storage is available.</p>}
  {progress&&<p><progress aria-label="Completed DFG steps" value={progress.completed} max={progress.total}/> {progress.completed.toLocaleString("en-US")} / {progress.total.toLocaleString("en-US")} steps</p>}
      {error&&<p className="validation-summary">{errorField?<a href={"#"+fieldId+"-"+errorField} onClick={e=>{e.preventDefault();document.getElementById(fieldId+"-"+errorField)?.focus();}}>Review {inputFields.find(f=>f.key===errorField)?.label}: {error}</a>:<span role="alert">{error}. Edit or save/export as entered.</span>}</p>}
    </div>}
  <div className="local-actions">{!hasEntryImport&&<label className="local-file">Import case JSON<input type="file" accept=".json,application/json" onChange={async e=>{const file=e.target.files?.[0];if(file)restore(await file.text());e.target.value="";}}/></label>}
    {!namedWorkspace&&<button onClick={()=>{try{const raw=localStorage.getItem(savedKey);if(raw)restore(raw,"Saved");else restorePreviousDraft();}catch(e){setError(String(e));}}}>Restore saved case</button>}{temporary&&!namedWorkspace&&<button onClick={restorePreviousDraft}>Restore previous draft</button>}{method&&<><button onClick={()=>{edit({...profiles[method].reference});setCaseContext({...newCaseContext(),reference:{kind:"preset",id:method}});resetModal();setGeometryBinding(undefined);setFitFrequencyManual(false);setInputOrigin("Reference preset");setMode("reference");setStatus(method==="CAV_FLASH"?"Illustrative new case; fluid and valve source not established":"Reference inputs loaded explicitly");}} title="Editable method example, separate from the selected frozen benchmark">Use editable example</button><button onClick={()=>{edit({});setCaseContext(newCaseContext());resetModal();setGeometryBinding(undefined);}}>Clear inputs</button><label className="engineering-unit-toggle"><input type="checkbox" checked={engineeringUnits} onChange={e=>{setEngineeringUnits(e.target.checked);try{localStorage.setItem("cfdei-engineering-display-units",e.target.checked?"yes":"no")}catch{}}}/> Engineering display units (where supported)</label></>}</div>
  {method&&<>
    {temporary&&!namedWorkspace&&<p>Temporary case. Leaving before Save case keeps the previous draft. Save case replaces the saved case and current method draft.</p>}
    <div data-uxg-anchor="model" tabIndex={-1} className={fitCanvas?"fit-workspace-grid":methodCanvas?"r15-workspace-grid":"case-input-workspace"} data-fit-workspace={fitCanvas?"yes":undefined} data-method-workspace={methodCanvas?method:undefined}>
    {geometryCanvas}
    {methodCanvas&&<Suspense fallback={<div className="r15-visual-pane" role="status">Loading method schematic…</div>}><MethodVisualCanvas key={method+":"+caseContext.id} method={method as VisualMethod} fields={inputFields} values={values} engineeringUnits={engineeringUnits} result={visibleResult} runMode={method==="DFG2D"?mode:undefined} hasAdoption={Boolean(fluidAdoption)||propertyReviews.length>0} effectiveOverlay={{...fluidAdoption?.applied,...reviewedOverlay}} onEdit={edit} onInspect={key=>document.getElementById(fieldId+"-"+key)?.focus()} onReviewParentCatalog={catalog&&(method==="TW"||method==="TW_EI")?()=>{const area=document.getElementById(fieldId+"-catalog");const details=area?.querySelector("details");if(details)details.open=true;area?.scrollIntoView({block:"start"});area?.querySelector<HTMLInputElement>('[aria-label="Find thermowell parent catalog schedule"]')?.focus({preventScroll:true});}:undefined}/></Suspense>}
    <div data-uxg-anchor="operating" tabIndex={-1} id={fieldId+"-inputs"} className={fitCanvas||methodCanvas?"fit-input-inspector":undefined}>
    {(fitCanvas||methodCanvas)&&<div className="inspector-heading"><h3>Exact case inputs</h3><p>Manual entry · existing solver requirements. Ctrl+Enter calculates from an exact input.</p>{fitCanvas&&!catalog&&<details className="ta-catalog-help"><summary>No nominal pipe catalog selected</summary><p>Open Offline projects and catalogs to select a source-qualified NPS / schedule pack. Manual dimensions remain available.</p></details>}{fitCanvas&&catalog&&<button onClick={()=>{const area=document.getElementById(fieldId+"-catalog");const details=area?.querySelector("details");if(details)details.open=true;area?.scrollIntoView({block:"start"});}}>Review selected catalog dimensions</button>}</div>}
    {previousSource&&<Suspense fallback={<p role="status">Preparing compatible input review…</p>}><SharedInputReviewPanel key={previousSource.caseId+previousSource.method+method} source={previousSource} method={method} values={values} onApply={(next,label)=>{const geometryChanged=["od_m","wall_m","id_m","span_m"].some(k=>next[k]!==values[k]);edit(next);if(geometryChanged)setCaseContext(c=>({...c,geometry:undefined}));setInputOrigin(label);setStatus("Reviewed compatible inputs applied explicitly; calculate to verify");}}/></Suspense>}
    <CalculationInputChecks method={method} fields={inputFields} values={values} effective={effectiveValues} onFocus={key=>{const e=document.getElementById(fieldId+"-"+key);e?.scrollIntoView({block:"nearest"});e?.focus({preventScroll:true});}}/>
    {groups.map(group=>{
      const fields=inputFields.filter(f=>formGroup(f.key)===group);
      return fields.length>0&&<fieldset key={group} className="case-fields">
        <legend>{group}</legend>{method==="SBC"&&group==="Geometry"&&<p className="field-hint">Complete the seven cantilever inputs together or leave all blank for EI-only screening. A signed zero force is valid.</p>}<div className="local-fields">{fields.map(f=>{
          const invalid=errorField===f.key,req=fieldRequirement(method,f,values),displayUnit=engineeringUnits?inputDisplayUnit(method,f.key,values):undefined;
          const text=displayUnit?displayUnitLabel(fieldLabel(f.label.replace(", optional","")),displayUnit):fieldLabel(f.label.replace(", optional",""));
          const helpId=fieldId+"-help-"+f.key,errorId=fieldId+"-error-"+f.key;
          const a11y={id:fieldId+"-"+f.key,"aria-label":text,"aria-invalid":invalid||undefined,"aria-describedby":[req.hint?helpId:"",invalid?errorId:""].filter(Boolean).join(" ")||undefined};
          const sourceAdopted=propertyReviews.some(r=>Object.prototype.hasOwnProperty.call(r.applied,f.key)),adopted=fluidAdoption&&Object.prototype.hasOwnProperty.call(fluidAdoption.applied,f.key),modelApplied=activeModal&&["fn_hz","fn_rpm"].includes(f.key);
          const effective=effectiveValues[f.key],shown=displayUnit?displayValue(effective,displayUnit):String(effective??"not used");
          const editField=(v:string)=>edit({...values,[f.key]:v});
          return <label key={f.key} className={f.wide?"local-wide":""}><span>{text} <small className="field-requirement" data-requirement={req.kind}>{req.kind}</small></span>
            {f.options?<select {...a11y} data-field={f.key} value={values[f.key]??""} onChange={e=>method==="FIT"&&f.key==="units"?switchUnits(e.target.value):editField(e.target.value)}><option value="">{method==="FIT"&&f.key==="units"?"Choose (blank calculates in SI; select explicitly for helpers)":"Choose"}</option>{f.options.map(x=><option key={x}>{x}</option>)}</select>:
            f.wide?<textarea {...a11y} data-field={f.key} value={values[f.key]??""} onChange={e=>editField(e.target.value)}/>:
            displayUnit?<DisplayNumberInput key={f.key+displayUnit.symbol} {...a11y} data-field={f.key} value={values[f.key]} unit={displayUnit} onEdit={editField}/>:
            <input {...a11y} data-field={f.key} inputMode={["source","phase_property_basis"].includes(f.key)?"text":"decimal"} value={values[f.key]??""} onChange={e=>editField(e.target.value)}/>}
            {req.hint&&<small className="field-hint" id={helpId}>{req.hint}</small>}
            {f.key==="reference_pa"&&values.pressure_basis==="gauge"&&<button type="button" onClick={e=>{e.preventDefault();editField("101325")}}>Use 101325 Pa (standard atmosphere; confirm datum)</button>}
            {method==="CAV_FLASH"&&f.key==="valve_fl"&&String(values.valve_fl??"").trim()!==""&&!propertyReviews.some(r=>r.kind==="valve")&&<small className="field-hint" data-fl-source-missing>Recovery-factor source not recorded. Review the actual valve datasheet in Reviewed source-property proposals; candidate score remains non-governing. <button type="button" onClick={e=>{e.preventDefault();openSourceReview()}}>Review recovery factor source</button></small>}
            {method==="CAV_FLASH"&&f.key==="p_vapor_pa"&&<button type="button" onClick={e=>{e.preventDefault();openFluidReview()}}>Lookup vapor pressure from reviewed fluid state</button>}
            {method==="FIP"&&f.key==="throat_m"&&Number(values.diameter_m)>0&&<button type="button" onClick={e=>{e.preventDefault();editField(String(values.diameter_m))}}>Use branch ID (no restriction; confirm)</button>}
            {method==="TW"&&f.key==="elements"&&<button type="button" onClick={e=>{e.preventDefault();const ref=profiles.TW.reference;edit({...values,elements:ref.elements,tolerance:ref.tolerance,iterations:ref.iterations})}}>Use editable example numerical settings (16 / 1e−7 / 100)</button>}
            {method==="TW"&&f.key==="tolerance"&&<small className="field-hint">Tighter tolerance is not automatically higher accuracy. Review mesh convergence; the editable example uses 1e−7.</small>}
            {method==="TW"&&["sensor_mass_kg_m","added_mass_kg_m"].includes(f.key)&&<button type="button" onClick={e=>{e.preventDefault();editField("0")}}>Confirm explicit zero</button>}
            {displayUnit&&<small className="field-hint">Stored: {values[f.key]??"—"} {displayUnit.canonical}</small>}
            {(sourceAdopted||adopted||modelApplied)&&<small className="effective-field" data-effective-field={f.key}>Effective: {shown}{displayUnit?" "+displayUnit.symbol:""} · {sourceAdopted?"reviewed source-property proposal":adopted?"reviewed pure-fluid property":"adopted FIT structural mode"}. Editable field retains manual value; editing removes adoption.</small>}
            {invalid&&<span id={errorId} role="alert">{error.replace(f.key,text)}</span>}
          </label>;
        })}</div>
      </fieldset>;
    })}</div></div>

    {method==="SBC"&&!catalog&&<p className="field-hint">Select a source-qualified catalogue pack in Offline projects and catalogs to review NPS / schedule dimensions. Manual values remain available.</p>}
    {(method==="FIT"||method==="SBC")&&catalog&&<div className="r14-catalog-review" id={fieldId+"-catalog"}><Suspense fallback={<p>Loading catalog preview…</p>}><CatalogSchedulePanel key={catalog.sha256+caseContext.id} pack={catalog} method={method} values={values} clearReferenceFrequency={method==="FIT"&&!fitFrequencyManual&&/reference|benchmark/i.test(inputOrigin)&&(values.fn_hz!==undefined||values.fn_rpm!==undefined)} onApply={(next,evidence)=>{edit(next);setGeometryBinding(undefined);setCaseContext(c=>({...c,geometry:undefined}));setModalApplied(false);setModalForm(f=>({...f,engaged:false,revision:f.revision+1}));setCatalogState({caseId:caseContext.id,rows:evidence});setInputOrigin("Explicit catalog schedule · review source properties");setStatus("Catalog dimensions applied explicitly; calculate to verify");}}/></Suspense></div>}
    {(method==="TW"||method==="TW_EI")&&catalog&&<div className="r14-catalog-review" id={fieldId+"-catalog"}><Suspense fallback={<p>Loading nominal parent context…</p>}><TwParentCatalogPanel key={catalog.sha256+caseContext.id+method} pack={catalog} method={method} values={values} onApply={(next,evidence)=>{edit(next);setCatalogState({caseId:caseContext.id,rows:evidence});setInputOrigin("Explicit nominal parent catalog context · not plant geometry");setStatus("Nominal parent context applied explicitly; calculate to verify");}}/></Suspense></div>}
    {(method==="FIT"||method==="TW"||method==="TW_EI"||method==="SBC")&&catalogEvidence.length>0&&<details className="r14-catalog-review"><summary>Catalog field provenance ({catalogEvidence.length}) · recorded, not independently authenticated</summary><ul>{catalogEvidence.map(e=><li key={e.field}>{e.field} · {e.state} · {e.packId} {e.packVersion} / {e.rowId} · {e.basis} · {e.sources.map(s=>s.title+" "+s.locator).join("; ")}</li>)}</ul></details>}
    {method==="CAV_FLASH"&&/reference|example/i.test(inputOrigin)&&<p className="field-hint">Editable illustrative pressure-station example only; no actual fluid, operating temperature or valve datasheet is inferred.</p>}
    <p className="case-basis"><strong>{evidenceCategory[method]} · {methodBasis[method]}</strong> · {profiles[method].description} <span className="input-origin">Inputs: {inputOrigin}</span></p>
    <p className="method-note">{methodLimit[method]} Field badges explain the selected basis; existing worker validation determines assessed, unassessed or invalid results.</p>
    {p&&<details className="case-provenance-details"><summary>Case identity, input source and reference lineage</summary><CaseProvenance p={p} showInputBasis={false}/></details>}
    {method==="FIT"&&hasEntryImport&&<>
      <div id={fieldId+"-modal"} className="case-review-target" tabIndex={-1}><FitModalPanel key={modalSession} declaredBulkDensity={method==="FIT"&&["gas","liquid"].includes(String(values.phase))&&Number(values.density_kg_m3)>0?Number(values.density_kg_m3)*(values.units==="US"?16.01846337396:1):undefined} form={modalForm} engineeringUnits={engineeringUnits} basis={modalBasis} scenario={modalBuild.scenario} scenarioError={modalBuild.error} receipt={modalReceipt} current={modalCurrent} applied={activeModal} fitRunning={running}
        onForm={next=>{invalidateAppliedModal("Modal scenario edited; model frequency removed. Recalculate FIT or rerun modes");setModalForm(next);}}
        onReceipt={next=>{invalidateAppliedModal("Modal rerun supersedes earlier evidence; model frequency removed");setModalReceipt(next);}}
        onBusy={setModalBusy}
        onApply={()=>{if(!modalCurrent||running||modalBusy)return;setModalApplied(true);setLoadedBenchmark(null);setResult(null);setElapsed(undefined);setTiming({});setRenderStarted(null);setStatus("Model frequency explicitly applied; calculate FIT to verify eligibility");}}
        onRemove={()=>invalidateAppliedModal("Model frequency removed; calculate with retained manual/measured input")}/></div>
      {activeModal&&<p className="engineering-receipt" data-fit-model-frequency={modalReceipt!.solution!.modeHz}>Effective FIT frequency: {modalReceipt!.solution!.modeHz.toPrecision(7)} Hz · verified pipe modal run. Manual Hz/rpm fields are retained but not used while model adoption is active.</p>}
    </>}
    {hasEntryImport&&method!=="FIT"&&["FIT_SUPPORT","FIP_EI","FIP","BRANCH_ACOUSTIC","TW_EI","TW","SBC","AIV","TRANS","CAV_FLASH"].includes(method)&&<Suspense fallback={<p role="status">Loading shared source reference…</p>}><SupportReferencePanel namedWorkspace={namedWorkspace} geometry={sharedGeometry??null} onChange={onSharedGeometryChange} modalEvidence={sharedFitObservation} method={method}/></Suspense>}
    {FLUID_METHODS.includes(method)&&<div id={fieldId+"-fluid"} className="case-review-target" tabIndex={-1}><FluidPropertyPanel key={fluidEpoch} method={method} engineeringUnits={engineeringUnits} values={values} active={fluidAdoption} disabled={running||modalBusy} onApply={a=>{if(busy.current||modalBusy)return;setPropertyReviews(prev=>prev.filter(r=>r.kind!=="gamma"));setFluidAdoption(a);setLoadedBenchmark(null);setResult(null);setElapsed(undefined);setTiming({});setRenderStarted(null);setHistory(undefined);setStatus("Reviewed pure-fluid properties applied; calculate locally to use them");}} onRemove={removeFluid}/></div>}
    {["TW","TW_EI","SBC","AIV","CAV_FLASH"].includes(method)&&<div id={fieldId+"-source-props"} className="case-review-target" tabIndex={-1}><Suspense fallback={<p role="status">Preparing source property review…</p>}><SourcePropertyReviewPanel key={caseContext.id+":"+method} method={method} values={effectiveValues} active={propertyReviews} fitMain={previousSource?.fitMain} disabled={running||modalBusy||(method==="AIV"&&Boolean(fluidAdoption)&&fluidAdoption?.receipt.input.fluid!=="Methane")} onApply={r=>{if(busy.current||modalBusy||(method==="AIV"&&fluidAdoption&&fluidAdoption.receipt.input.fluid!=="Methane"))return;setPropertyReviews(prev=>[...prev.filter(x=>x.kind!==r.kind),{...r,manual:Object.fromEntries(Object.keys(r.applied).map(k=>[k,values[k]??""]))}]);invalidatePropertyResult("Reviewed source property applied explicitly; calculate to verify");}} onRemove={removeReview}/></Suspense></div>}
    {method==="TRANS"&&<Suspense fallback={<p role="status">Preparing wave-speed review…</p>}><WaveSpeedReviewPanel values={values} activeFluid={Boolean(fluidAdoption)} onApply={(wave,basis)=>{edit({...values,wave_speed_m_s:wave});setInputOrigin(basis);setStatus("Reviewed wave-speed estimate applied; calculate to verify");}}/></Suspense>}
    {fluidAdoption&&<p className="engineering-receipt" data-fluid-active>Active pure-fluid property overlay: {fluidAdoption.receipt.input.fluid} · {fluidAdoption.receipt.input.T_K} K · {fluidAdoption.receipt.input.P_MPa_abs} MPa abs. Manual input fields are retained; effective fields: {Object.entries(fluidAdoption.applied).map(([k,v])=>k+" = "+(typeof v==="number"?v.toPrecision(8):v)).join("; ")}. Editing any case input removes this overlay.</p>}
    {method==="DFG2D"&&<section aria-label="DFG run plan">
      <h3>DFG run plan</h3>
      {plan?<p data-dfg-plan>Grid {plan.nx} × {plan.ny} · time step {plan.dt.toPrecision(6)} s · {plan.steps.toLocaleString("en-US")} steps · {plan.cellSteps.toLocaleString("en-US")} cell-steps</p>:
        <p>Enter valid DFG inputs to see the grid, time step and work estimate.</p>}
      {dfgCounts&&<p data-dfg-cells>Configured grid: <span data-dfg-active={dfgCounts.active}>{dfgCounts.active.toLocaleString("en-US")}</span> active, <span data-dfg-solid={dfgCounts.solid}>{dfgCounts.solid.toLocaleString("en-US")}</span> solid cells.</p>}
      <p>This estimates work, not wall time. Long reference cases can take hours; the batch CLI is an alternative.</p>
      <p><code>node --experimental-strip-types scripts/run-dfg-matrix.mjs receipt.jsonl &lt;Re&gt; &lt;cells/D&gt; &lt;lattice speed&gt;</code></p>
      <button disabled={!plan||running} onClick={loadPreview}>Load short preview</button>
      {mode==="preview"&&<p>Diagnostic preview; not a benchmark verdict. Reload reference inputs for the full run.</p>}
    </section>}
  </>}
  {timing.solve!==undefined&&<p data-run-timing>
    Dispatch to worker: {timing.startup?.toFixed(1)??"unavailable"} ms · Solve: {timing.solve.toFixed(1)} ms
    {timing.render!==undefined&&" · Result to render frame: "+timing.render.toFixed(1)+" ms"}
  </p>}
  {history&&<p>{historySource} history (not rerun): {history.revision} · {history.mode} · {history.completedSeconds} s completed
    {history.elapsedMs!==undefined&&" · "+history.elapsedMs.toFixed(1)+" ms recorded elapsed"}</p>}
  {result&&method==="DFG2D"&&<p data-dfg-receipt>{mode==="preview"?"Diagnostic preview":"Reference run"} · server-free · {methodRevision} · requested {values.duration_s} s · completed {result.values.time_s} s · {result.values.steps} steps</p>}
  {!method&&<p role="status" data-local-status>{status}</p>}
  {loadedBenchmark&&mode!=="preview"&&<BenchmarkComparison benchmark={loadedBenchmark} result={visibleResult}/>}
  {visibleResult&&method&&<section className="case-review-target" id={fieldId+"-result"} tabIndex={-1}><LocalResult result={visibleResult} method={method} hideMesh={methodCanvas&&["FLOW2D","DFG2D","ACOUSTIC2D"].includes(method)}/></section>}
    {desktop&&method==="FIT"&&<Suspense fallback={<p role="status">Loading FIV register…</p>}><FitCaseRegister context={caseContext} fields={inputFields.map(f=>({...f,label:fieldLabel(f.label)}))} values={values} effective={effectiveValues} requirements={k=>fieldRequirement(method,inputFields.find(f=>f.key===k)!,values)} catalog={catalogEvidence} origin={inputOrigin} result={visibleResult} focus={k=>{const e=document.getElementById(fieldId+"-"+k);e?.scrollIntoView({block:"nearest"});e?.focus({preventScroll:true})}}/></Suspense>}
  {method&&<section aria-label="Case files"><h3>Case files</h3><div className="local-actions">
      <button disabled={!preparedExport.value} onClick={()=>{if(preparedExport.value)download("cfdei-local-case.json",JSON.stringify(preparedExport.value,null,2),"application/json");}}>Export JSON</button>{preparedExport.error&&<span role="alert">Case JSON preparation failed: {preparedExport.error}</span>}
      <button disabled={!visibleResult} onClick={()=>p&&visibleResult&&download("cfdei-local-result.csv",resultCsv(p),"text/csv")}>Export CSV</button>
      {!visibleResult&&<button onClick={()=>p&&download("cfdei-local-draft-or-error.csv",resultCsv(p),"text/csv")}>Export draft/error CSV</button>}
      {result?.mesh&&<button onClick={()=>download("cfdei-local-mesh.csv",meshCsv(result),"text/csv")}>Export mesh CSV</button>}</div>
  </section>}
  {openNative&&<p><button onClick={openNative}>Open native case builder</button> · OpenFOAM / preCICE · Native worker</p>}
 </section>;
}
