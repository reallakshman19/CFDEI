import {useEffect,useMemo,useRef,useState} from "react";
import {beginBrowserRun} from "../engineering/browserRuns";
import {methods,type Method} from "../engineering/runner";
import {methodBasis,inputGroup} from "../engineering/guidedCase";
import {dfgCellCounts,dfgPlan,readDfgInputs} from "../engineering/dfgFlow";
import type {WorkerReply} from "../engineering/workerProtocol";
import {convertFitUnits} from "../engineering/fit";
import {profiles} from "../engineering/profiles";
import {project,readProject,resultCsv,meshCsv,withDigest,methodRevision,type LocalDraft} from "../engineering/project";
import {type EngineeringResult,type FieldValues} from "../engineering/values";
import {LocalResult} from "./LocalResult";
import {benchmarks,benchmarkInputs,type Benchmark} from "../engineering/benchmarks";
import {BenchmarkComparison} from "./BenchmarkComparison";
const storage="cfdei-local-project-v1";
function download(filename:string,content:string,type:string){
 const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
type Scope={id:string;title:string;methods:readonly Method[];cases:readonly Benchmark[]};
type Snapshot={revision:string;method:Method;inputs:FieldValues;result:EngineeringResult|null;
 selectedBenchmark:string;loadedId?:string;status:string;mode?:"preview"|"reference";recordedRun?:LocalDraft["recordedRun"];historySource?:"Imported"|"Recorded"|"Saved"};
const interrupted="Previous browser run interrupted; inputs retained";
function readDraft(scope:Scope|undefined,method:Method|null):Snapshot|null{
 if(!method)return null;
 try {
   const value=JSON.parse(localStorage.getItem("cfdei-draft/"+(scope?.id??"all")+"/"+method)??"null") as Snapshot|null;
   return value?.revision===methodRevision&&value.method===method&&value.inputs&&typeof value.inputs==="object"?value:null;
 }catch{return null;}
}
export function LocalEngineeringWorkbench({draft,scope,entryFocus,openNative,hasEntryImport}:{draft?:LocalDraft|null;scope?:Scope;entryFocus?:"benchmark"|"inputs";openNative?:()=>void;hasEntryImport?:boolean}){
 const allowed=scope?.methods??methods, cases=scope?.cases??benchmarks;
 const savedKey=scope?storage+"/"+scope.id:storage;
 const [initialMethod]=useState<Method|null>(()=>{
   if(draft)return draft.method;
   if(entryFocus==="inputs"&&scope)return scope.methods[0]??null;
   try {
     const stored=localStorage.getItem("cfdei-method/"+(scope?.id??"all")) as Method|null;
     if(stored&&allowed.includes(stored))return stored;
   }catch{/* Storage is optional. */}
   return scope?.methods[0]??null;
 });
 const [initial]=useState(()=>draft||entryFocus==="inputs"?null:readDraft(scope,initialMethod));
 // A fresh entry is a temporary workspace. Only Save case replaces the
 // existing autosave slot; abandoning the panel leaves the previous draft intact.
 const [temporary,setTemporary]=useState(Boolean(!draft&&entryFocus==="inputs"));
 const [confirmReplace,setConfirmReplace]=useState(false);
 const [method,setMethod]=useState<Method|null>(initialMethod),[values,setValues]=useState<FieldValues>(initial?.inputs??draft?.inputs??{});
 const [result,setResult]=useState<EngineeringResult|null>(initial?.result??null);
 const [status,setStatus]=useState(initial?.status??(draft?"Inputs loaded; recompute to verify":initialMethod?"Enter inputs":"Choose a method"));
 const [running,setRunning]=useState(false);
 const [progress,setProgress]=useState<{completed:number;total:number}|null>(null);
 const [timing,setTiming]=useState<{startup?:number;solve?:number;render?:number}>({});
 const [renderStarted,setRenderStarted]=useState<number|null>(null);
 const [mode,setMode]=useState<"preview"|"reference">(draft?.runMode??initial?.mode??"reference");
 const [history,setHistory]=useState<LocalDraft["recordedRun"]>(draft?.recordedRun??initial?.recordedRun);
 const [historySource,setHistorySource]=useState<"Imported"|"Recorded"|"Saved">(draft?"Imported":initial?.historySource??"Recorded");
 const [error,setError]=useState(""),[elapsed,setElapsed]=useState<number|undefined>();
 const [selectedBenchmark,setSelectedBenchmark]=useState(initial?.selectedBenchmark??draft?.benchmarkId??"");
 const [loadedBenchmark,setLoadedBenchmark]=useState<Benchmark|null>(()=>cases.find(b=>b.id===(initial?.loadedId??draft?.benchmarkId))??null);
 useEffect(()=>{
   if(!method||temporary)return;
   const persistResult=method==="DFG2D"?null:result;
   const snapshot:Snapshot={revision:methodRevision,method,inputs:values,result:persistResult,selectedBenchmark,
     loadedId:loadedBenchmark?.id,mode,recordedRun:method==="DFG2D"&&result?
       {revision:methodRevision,mode,completedSeconds:Number(result.values.time_s),elapsedMs:elapsed}:history,
     historySource:method==="DFG2D"&&result?"Recorded":historySource,
     status:running?interrupted:persistResult?"Calculated":
       result?"Inputs retained; calculate to refresh":status};
   try {
     localStorage.setItem("cfdei-draft/"+(scope?.id??"all")+"/"+method,JSON.stringify(snapshot));
     localStorage.setItem("cfdei-method/"+(scope?.id??"all"),method);
   }catch{/* An open panel still works when the browser disallows persistence. */}
 },[scope,method,values,result,selectedBenchmark,loadedBenchmark,status,running,mode,temporary,history,historySource,elapsed]);
 const benchmarkControl=useRef<HTMLSelectElement>(null),methodControl=useRef<HTMLSelectElement>(null);
 useEffect(()=>{
   if(entryFocus==="benchmark")benchmarkControl.current?.focus();
   if(entryFocus==="inputs")methodControl.current?.focus();
 },[entryFocus]);
 const worker=useRef<Worker|null>(null),generation=useRef(0),started=useRef(0),busy=useRef(false);
 const releaseRun=useRef<(()=>void)|null>(null);
 const terminate=()=>{generation.current++;worker.current?.terminate();worker.current=null;busy.current=false;releaseRun.current?.();releaseRun.current=null;setRunning(false);setProgress(null);};
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();worker.current=null;busy.current=false;releaseRun.current?.();releaseRun.current=null;},[]);
 useEffect(()=>{
   if(!result||renderStarted===null)return;
   let second=0;
   const first=requestAnimationFrame(()=>{second=requestAnimationFrame(()=>{
     setTiming(t=>({...t,render:performance.now()-renderStarted}));
   });});
   return ()=>{cancelAnimationFrame(first);cancelAnimationFrame(second);};
 },[result,renderStarted]);
 function edit(next:FieldValues){setConfirmReplace(false);setLoadedBenchmark(null);const wasRunning=busy.current;if(wasRunning)terminate();else generation.current++;
   setValues(next);setResult(null);setError("");setElapsed(undefined);setTiming({});setRenderStarted(null);setHistory(undefined);
   setStatus(wasRunning?"Run cancelled after input edit; calculate to refresh":"Inputs edited; run to refresh");
 }
 function choose(m:Method|null){
   const previous=temporary?null:readDraft(scope,m);
   setMethod(m);edit(previous?.inputs??{});
   setSelectedBenchmark(previous?.selectedBenchmark??"");
   setLoadedBenchmark(cases.find(b=>b.id===previous?.loadedId)??null);
   setResult(previous?.result??null);setMode(previous?.mode??"reference");setHistory(previous?.recordedRun);setHistorySource(previous?.historySource??"Recorded");
   setStatus(previous?.status??(m?"Enter inputs":"Choose a method"));
 }
 function loadBenchmark(){const b=cases.find(x=>x.id===selectedBenchmark);if(!b)return;setMethod(b.method);edit(benchmarkInputs(b));setMode("reference");setLoadedBenchmark(b);setStatus("Benchmark inputs loaded; calculate to compare");}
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
   if(!method)return;if(busy.current)terminate();else generation.current++;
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
       else {setRenderStarted(performance.now());setResult(msg.result);setStatus("Calculated");}
     };
     w.onerror=e=>{if(id!==generation.current)return;terminate();setError(e.message||"Worker execution failed");setStatus("Worker error");};
     w.postMessage({id,method,values,telemetry:true});
   }catch(e){terminate();setError(String(e));setStatus("Worker error");}
 }
 function switchUnits(to:string){
   try{edit(convertFitUnits(values,to));}catch(e){setError(e instanceof Error?e.message:String(e));}
 }
 function restorePreviousDraft(){
   const prior=readDraft(scope,method);
   if(!prior){setStatus("No previous method draft");return;}
   edit(prior.inputs);setMode(prior.mode??"reference");setHistory(prior.recordedRun);setHistorySource(prior.historySource??"Recorded");
   setSelectedBenchmark(prior.selectedBenchmark);setLoadedBenchmark(cases.find(b=>b.id===prior.loadedId)??null);
   setStatus("Previous draft restored; calculate to verify");
 }
 function restore(raw:string,source:"Imported"|"Saved"="Imported"){try{const p=readProject(raw);if(!allowed.includes(p.method))throw Error("Open this case in its mechanism or All methods");setSelectedBenchmark("");setMethod(p.method);edit(p.inputs);setHistory(p.recordedRun);setHistorySource(source);setMode(p.runMode??"reference");setStatus("Inputs loaded; recompute to verify");}catch(e){setError(String(e));}}
 const fieldLabel=(label:string)=>method==="FIT"&&values.units==="US"?label.replace("(m)","(in)").replace("span (in)","span (ft)").replace("kg/m³","lb/ft³").replace("kg/s","lb/s").replace("Pa·s","cP").replace("m/s","ft/s"):label;
 const visible=(key:string)=>{
   if(method==="FIT"&&/^(gas|liquid)_(mass|density)/.test(key))return values.phase==="multiphase";
   if(method==="FLOW2D"&&["radius_m","center_x_m","center_y_m"].includes(key))return values.geometry==="cylinder";
   if(method==="TW"&&["root_translation_n_m","root_rotation_nm_rad"].includes(key))return values.mounting==="springs";
   if(method==="TW"&&key==="sensor_point_location_m")return values.sensor_point_mass_kg!==undefined&&values.sensor_point_mass_kg!=="";
   if(method==="TRANS"&&["reach_m","ramp_s","duration_s","initial_p_abs_pa"].includes(key))return values.event==="reservoir_ramp";
   if(method==="AIV"&&key==="reference_pa")return values.pressure_basis==="gauge";
   if(key==="reduced_length_m")return values.geometry==="stepped"||values.shape==="stepped";
   if(method==="FIP"&&["source_pressure_pa","attenuation_np_m","forced_termination"].includes(key))return values.forcing_hz!==undefined&&values.forcing_hz!=="";
   if(method==="FIP"&&["termination_r","termination_x"].includes(key))return values.forced_termination==="impedance";
   return true;
 };
 const inputFields=method?profiles[method].fields.filter(f=>visible(f.key)):[];
 // Structured messages from the existing validators name known, visible fields only.
 const errorField=inputFields.find(f=>error.startsWith(f.key+" ")||error.startsWith("Select "+f.key+" ")||error==="Select "+f.key)?.key;
 const p=method?project(method,values,result,status,error,elapsed,loadedBenchmark??undefined,method==="DFG2D"?mode:undefined):null;
 function saveCase(replace=false){
   try{
     if(!p)return;
     if(temporary&&!replace&&(readDraft(scope,method)||localStorage.getItem(savedKey))){setConfirmReplace(true);return;}
     localStorage.setItem(savedKey,JSON.stringify(p));setTemporary(false);setConfirmReplace(false);setStatus("Case saved on this device");
   }catch(e){setError(String(e));}
 }
 return <section className="local-workbench">
  <h2>{scope?.title??"Local engineering workbench"}</h2><p>Runs in this browser without API or login.</p>
  <label>Method<select ref={methodControl} aria-label="Local method" value={method??""} onChange={e=>choose(e.target.value as Method||null)}>{!scope&&<option value="">Choose method</option>}{allowed.map(m=><option key={m} value={m}>{profiles[m].title}</option>)}</select></label>
  <div className="benchmark-controls"><label>Benchmark<select ref={benchmarkControl} aria-label="Local benchmark" value={selectedBenchmark} onChange={e=>setSelectedBenchmark(e.target.value)}><option value="">Choose a benchmark</option>{allowed.filter(m=>cases.some(b=>b.method===m)).map(m=><optgroup key={m} label={profiles[m].title}>{cases.filter(b=>b.method===m).map(b=><option key={b.id} value={b.id}>{b.label}</option>)}</optgroup>)}</select></label><button onClick={loadBenchmark} disabled={!selectedBenchmark}>Load benchmark</button></div>
  {loadedBenchmark&&mode!=="preview"&&<BenchmarkComparison benchmark={loadedBenchmark} result={result}/>}
  <div className="local-actions">{!hasEntryImport&&<label className="local-file">Import case JSON<input type="file" accept=".json,application/json" onChange={async e=>{const file=e.target.files?.[0];if(file)restore(await file.text());e.target.value="";}}/></label>}
    <button onClick={()=>{try{const raw=localStorage.getItem(savedKey);if(raw)restore(raw,"Saved");else restorePreviousDraft();}catch(e){setError(String(e));}}}>Restore saved case</button>{temporary&&<button onClick={restorePreviousDraft}>Restore previous draft</button>}</div>
  {method&&<>
    {temporary&&<p>Temporary case. Leaving before Save case keeps the previous draft. Save case replaces the saved case and current method draft.</p>}
    <p className="case-basis"><strong>{methodBasis[method]} · Browser</strong> · {profiles[method].description}</p>
    <div className="local-actions"><button onClick={()=>{edit({...profiles[method].reference});setMode("reference");setStatus("Reference inputs loaded explicitly");}}>Load reference case</button><button onClick={()=>edit({})}>Clear inputs</button></div>
    {(["Geometry","Fluid and operating conditions","Method options"] as const).map(group=>{
      const fields=inputFields.filter(f=>inputGroup(f.key)===group);
      return fields.length>0&&<fieldset key={group} className="case-fields">
        <legend>{group}</legend><div className="local-fields">{fields.map(f=>{
          const invalid=errorField===f.key;
          const a11y={"aria-invalid":invalid||undefined,"aria-describedby":invalid?"local-field-error":undefined};
          return <label key={f.key} className={f.wide?"local-wide":""}>{fieldLabel(f.label)}{f.optional?" (optional)":""}
            {f.options?<select {...a11y} aria-label={fieldLabel(f.label)} data-field={f.key} value={values[f.key]??""} onChange={e=>method==="FIT"&&f.key==="units"?switchUnits(e.target.value):edit({...values,[f.key]:e.target.value})}><option value="">Choose</option>{f.options.map(x=><option key={x}>{x}</option>)}</select>:
            f.wide?<textarea {...a11y} data-field={f.key} value={values[f.key]??""} onChange={e=>edit({...values,[f.key]:e.target.value})}/>:
            <input {...a11y} data-field={f.key} inputMode={f.key==="source"?"text":"decimal"} value={values[f.key]??""} onChange={e=>edit({...values,[f.key]:e.target.value})}/>}
            {invalid&&<span id="local-field-error" role="alert">{error.replace(f.key,fieldLabel(f.label))}</span>}
          </label>;
        })}</div>
      </fieldset>;
    })}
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
    <div className="local-actions"><button disabled={running} onClick={solve}>{method==="DFG2D"?(mode==="preview"?"Run DFG preview":"Run DFG reference"):"Calculate locally"}</button>
      <button disabled={!running} onClick={()=>{terminate();setStatus("Cancelled; inputs retained");}}>Cancel worker</button>
      <button onClick={()=>saveCase()}>Save case</button>
      {confirmReplace&&<div role="group" aria-label="Replace previous case">
        <p>A previous draft or saved case exists for this workbench. Replace it with this case?</p>
        <button onClick={()=>saveCase(true)}>Replace previous case</button>
        <button onClick={()=>setConfirmReplace(false)}>Keep editing</button>
      </div>}
    </div>
  </>}
  <p role="status" data-local-status>{status}{elapsed===undefined?"":" · "+elapsed.toFixed(1)+" ms"}</p>
  {running&&<p>Changing inputs, method or tab cancels this run. Inputs are retained where browser storage is available.</p>}
  {progress&&<p><progress aria-label="Completed DFG steps" value={progress.completed} max={progress.total}/> {progress.completed.toLocaleString("en-US")} / {progress.total.toLocaleString("en-US")} steps</p>}
  {timing.solve!==undefined&&<p data-run-timing>
    Dispatch to worker: {timing.startup?.toFixed(1)??"unavailable"} ms · Solve: {timing.solve.toFixed(1)} ms
    {timing.render!==undefined&&" · Result to render frame: "+timing.render.toFixed(1)+" ms"}
  </p>}
  {history&&<p>{historySource} history (not rerun): {history.revision} · {history.mode} · {history.completedSeconds} s completed
    {history.elapsedMs!==undefined&&" · "+history.elapsedMs.toFixed(1)+" ms recorded elapsed"}</p>}
  {result&&method==="DFG2D"&&<p data-dfg-receipt>{mode==="preview"?"Diagnostic preview":"Reference run"} · server-free · {methodRevision} · requested {values.duration_s} s · completed {result.values.time_s} s · {result.values.steps} steps</p>}
  {error&&!errorField&&<p role="alert">{error}. Edit the case or save/export it as entered.</p>}
  {result&&method&&<LocalResult result={result} method={method}/>}
  {method&&<section aria-label="Case files"><h3>Case files</h3><div className="local-actions">
      <button onClick={async()=>{if(p)download("cfdei-local-case.json",JSON.stringify(await withDigest(p),null,2),"application/json");}}>Export JSON</button>
      <button onClick={()=>p&&download("cfdei-local-result.csv",resultCsv(p),"text/csv")}>Export CSV</button>
      {result?.mesh&&<button onClick={()=>download("cfdei-local-mesh.csv",meshCsv(result),"text/csv")}>Export mesh CSV</button>}</div>
  </section>}
  {openNative&&<p><button onClick={openNative}>Open native case builder</button> · OpenFOAM / preCICE · Native worker</p>}
 </section>;
}
