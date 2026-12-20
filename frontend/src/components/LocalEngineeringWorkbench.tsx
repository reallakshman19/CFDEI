import {useEffect,useRef,useState} from "react";
import {methods,type Method} from "../engineering/runner";
import {profiles} from "../engineering/profiles";
import {project,readProject,resultCsv,meshCsv,withDigest,type LocalDraft} from "../engineering/project";
import {type EngineeringResult,type FieldValues} from "../engineering/values";
import {LocalResult} from "./LocalResult";
import {benchmarks,benchmarkInputs,describeExpected,referenceDifference,type Benchmark} from "../engineering/benchmarks";
const storage="cfdei-local-project-v1";
function download(filename:string,content:string,type:string){
 const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function LocalEngineeringWorkbench({draft}:{draft?:LocalDraft|null}){
 const [method,setMethod]=useState<Method|null>(draft?.method??null),[values,setValues]=useState<FieldValues>(draft?.inputs??{});
 const [result,setResult]=useState<EngineeringResult|null>(null),[status,setStatus]=useState(draft?"Imported screening inputs; complete or save draft":"Choose a method");
 const [error,setError]=useState(""),[elapsed,setElapsed]=useState<number|undefined>();
 const [selectedBenchmark,setSelectedBenchmark]=useState(draft?.benchmarkId??""),[loadedBenchmark,setLoadedBenchmark]=useState<Benchmark|null>(()=>benchmarks.find(b=>b.id===draft?.benchmarkId)??null);
 const worker=useRef<Worker|null>(null),generation=useRef(0),started=useRef(0),busy=useRef(false);
 const terminate=()=>{generation.current++;worker.current?.terminate();worker.current=null;busy.current=false;};
 useEffect(()=>()=>{worker.current?.terminate();},[]);
 function edit(next:FieldValues){setLoadedBenchmark(null);if(busy.current)terminate();else generation.current++;setValues(next);setResult(null);setError("");setElapsed(undefined);setStatus("Inputs edited; run to refresh");}
 function choose(m:Method|null){setSelectedBenchmark("");setMethod(m);edit({});setStatus(m?"Enter inputs":"Choose a method");}
 function loadBenchmark(){const b=benchmarks.find(x=>x.id===selectedBenchmark);if(!b)return;setMethod(b.method);edit(benchmarkInputs(b));setLoadedBenchmark(b);setStatus("Benchmark inputs loaded; calculate to compare");}
 function solve(){
   if(!method)return;if(busy.current)terminate();else generation.current++;setResult(null);setError("");setStatus("Running local worker");started.current=performance.now();
   const id=generation.current;
   try{
     const w=worker.current??new Worker(new URL("../engineering/worker.ts",import.meta.url),{type:"module"});worker.current=w;busy.current=true;
     w.onmessage=e=>{if(e.data.id!==generation.current)return;setElapsed(performance.now()-started.current);
       if(e.data.error){setError(e.data.error);setStatus("Review input");}else{setResult(e.data.result);setStatus("Calculated");}busy.current=false;};
     w.onerror=e=>{if(id!==generation.current)return;setError(e.message||"Worker execution failed");setStatus("Worker error");w.terminate();worker.current=null;busy.current=false;};
     w.postMessage({id,method,values});
   }catch(e){terminate();setError(String(e));setStatus("Worker error");}
 }
 function restore(raw:string){try{const p=readProject(raw);setSelectedBenchmark("");setMethod(p.method);edit(p.inputs);setStatus("Inputs loaded; recompute to verify");}catch(e){setError(String(e));}}
 const fieldLabel=(label:string)=>method==="FIT"&&values.units==="US"?label.replace("(m)","(in)").replace("span (in)","span (ft)").replace("kg/m³","lb/ft³").replace("kg/s","lb/s").replace("Pa·s","cP").replace("m/s","ft/s"):label;
 const visible=(key:string)=>{
   if(method==="FIT"&&/^(gas|liquid)_(mass|density)/.test(key))return values.phase==="multiphase";
   if(method==="FLOW2D"&&["radius_m","center_x_m","center_y_m"].includes(key))return values.geometry==="cylinder";
   if(method==="TW"&&["root_translation_n_m","root_rotation_nm_rad"].includes(key))return values.mounting==="springs";
   if(method==="TW"&&key==="sensor_point_location_m")return values.sensor_point_mass_kg!==undefined&&values.sensor_point_mass_kg!=="";
   if(key==="reduced_length_m")return values.geometry==="stepped"||values.shape==="stepped";
   if(method==="FIP"&&["source_pressure_pa","attenuation_np_m","forced_termination"].includes(key))return values.forcing_hz!==undefined&&values.forcing_hz!=="";
   if(method==="FIP"&&["termination_r","termination_x"].includes(key))return values.forced_termination==="impedance";
   return true;
 };
 const p=method?project(method,values,result,status,error,elapsed):null;
 return <section className="local-workbench">
  <h2>Local engineering workbench</h2><p>Runs in this browser without API or login. Native CFD/FSI remains a separate solver path.</p>
  <label>Method<select aria-label="Local method" value={method??""} onChange={e=>choose(e.target.value as Method||null)}><option value="">Choose method</option>{methods.map(m=><option key={m} value={m}>{profiles[m].title}</option>)}</select></label>
  <div className="benchmark-controls"><label>Benchmark<select aria-label="Local benchmark" value={selectedBenchmark} onChange={e=>setSelectedBenchmark(e.target.value)}><option value="">Choose a benchmark</option>{methods.map(m=><optgroup key={m} label={profiles[m].title}>{benchmarks.filter(b=>b.method===m).map(b=><option key={b.id} value={b.id}>{b.label}</option>)}</optgroup>)}</select></label><button onClick={loadBenchmark} disabled={!selectedBenchmark}>Load benchmark</button></div>
  {loadedBenchmark&&<div className="benchmark-note" data-benchmark-loaded><strong>{loadedBenchmark.label}</strong><p>{loadedBenchmark.source}. Inputs are editable; editing clears the reference comparison.</p>{loadedBenchmark.note&&<p>{loadedBenchmark.note}</p>}<table aria-label="Benchmark comparison"><thead><tr><th>Metric</th><th>Reference</th><th>Calculated</th><th>Difference</th></tr></thead><tbody>{Object.entries(loadedBenchmark.expected).map(([k,v])=><tr key={k}><td>{k.replace(/_/g," ")}</td><td>{describeExpected(v)}</td><td>{result?describeExpected(result.values[k]??null):"—"}</td><td>{result?referenceDifference(v,result.values[k]):"—"}</td></tr>)}</tbody></table></div>}
  <div className="local-actions"><label className="local-file">Import case JSON<input type="file" accept=".json,application/json" onChange={async e=>{const file=e.target.files?.[0];if(file)restore(await file.text());e.target.value="";}}/></label>
    <button onClick={()=>{try{const raw=localStorage.getItem(storage);if(raw)restore(raw);else setStatus("No saved local case");}catch(e){setError(String(e));}}}>Restore saved case</button></div>
  {method&&<>
    <p>{profiles[method].description}</p>
    <div className="local-actions"><button onClick={()=>{edit({...profiles[method].reference});setStatus("Reference inputs loaded explicitly");}}>Load reference case</button><button onClick={()=>edit({})}>Clear inputs</button></div>
    <div className="local-fields">{profiles[method].fields.filter(f=>visible(f.key)).map(f=><label key={f.key} className={f.wide?"local-wide":""}>{fieldLabel(f.label)}{f.optional?" (optional)":""}
      {f.options?<select aria-label={fieldLabel(f.label)} data-field={f.key} value={values[f.key]??""} onChange={e=>edit(f.key==="units"?{units:e.target.value}:{...values,[f.key]:e.target.value})}><option value="">Choose</option>{f.options.map(x=><option key={x}>{x}</option>)}</select>:
      f.wide?<textarea data-field={f.key} value={values[f.key]??""} onChange={e=>edit({...values,[f.key]:e.target.value})}/>:
      <input data-field={f.key} inputMode={f.key==="source"?"text":"decimal"} value={values[f.key]??""} onChange={e=>edit({...values,[f.key]:e.target.value})}/>}</label>)}</div>
    <div className="local-actions"><button onClick={solve}>Calculate locally</button><button onClick={()=>{terminate();setStatus("Cancelled; inputs retained");}}>Cancel worker</button>
      <button onClick={()=>{try{localStorage.setItem(storage,JSON.stringify(p));setStatus("Case saved on this device");}catch(e){setError(String(e));}}}>Save case</button>
      <button onClick={async()=>{if(p)download("cfdei-local-case.json",JSON.stringify(await withDigest(p),null,2),"application/json");}}>Export JSON</button>
      <button onClick={()=>p&&download("cfdei-local-result.csv",resultCsv(p),"text/csv")}>Export CSV</button>
      {result?.mesh&&<button onClick={()=>download("cfdei-local-mesh.csv",meshCsv(result),"text/csv")}>Export mesh CSV</button>}</div>
  </>}
  <p role="status" data-local-status>{status}{elapsed===undefined?"":" · "+elapsed.toFixed(1)+" ms"}</p>
  {error&&<p role="alert">{error}. Edit the case or save/export it as entered.</p>}
  {result&&<LocalResult result={result}/>}
 </section>;
}
