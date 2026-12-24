import {useEffect,useRef,useState} from "react";
import type {FieldValues,EngineeringResult} from "../engineering/values";
import {beginBrowserRun} from "../engineering/browserRuns";
import type {WorkerReply,WorkerRequest} from "../engineering/workerProtocol";
import {sha256} from "../workspace/flareNetwork";
import {fingerprint} from "../workspace/acousticVisual";
import {twStudyPlan,type TwAxis,type TwMethod} from "../workspace/twStudy";
type Row={value:number;input:FieldValues;canonicalInput:string;inputSha256:string;result:EngineeringResult};
type RecordStudy={schema:string;method:TwMethod;method_class:string;axis:TwAxis;baseKey:string;base:FieldValues;rows:Row[];engineeringQualified:false};
const fmt=(x:unknown)=>typeof x==="number"?Number(x.toPrecision(8)).toString():String(x??"Unassessed");
export default function TwStudyPanel({method,values,locked}:{method:TwMethod;values:FieldValues;locked:boolean}){
 const [axis,A]=useState<TwAxis>("length_m"),[raw,V]=useState(""),[busy,B]=useState(false),[result,R]=useState<RecordStudy|null>(null),[error,E]=useState("");
 const key=fingerprint(values),latest=useRef(key);latest.current=key;
 const g=useRef(0),worker=useRef<Worker|null>(null),release=useRef<(()=>void)|null>(null);
 function stop(){g.current++;worker.current?.terminate();worker.current=null;release.current?.();release.current=null;B(false)}
 useEffect(()=>()=>{g.current++;worker.current?.terminate();release.current?.()},[]);
 useEffect(()=>{if(worker.current)stop();R(null)},[key,method]);
 function run(){try{const plan=twStudyPlan(method,values,axis,raw),generation=++g.current;R(null);E("");B(true);release.current=beginBrowserRun();const w=new Worker(new URL("../engineering/worker.ts",import.meta.url),{type:"module"});worker.current=w;const rows:Row[]=[];
 const fail=(e:string)=>{E(e);stop()};
 const next=()=>{const c=plan.candidates[rows.length];if(!c){R({schema:"CFDEI-tw-sensitivity/1",method,method_class:method==="TW"?"FEA · Euler–Bernoulli beam":"Empirical historical EI T4 screening",axis,baseKey:key,base:plan.base,rows,engineeringQualified:false});stop();return}const rq:WorkerRequest={id:rows.length+1,method,values:c.input,telemetry:true};w.postMessage(rq)};
 w.onmessage=async(e:MessageEvent<WorkerReply>)=>{if(g.current!==generation||latest.current!==key||e.data.id!==rows.length+1)return;if(e.data.type==="failed"){fail(e.data.error);return}if(e.data.type==="completed")try{const c=plan.candidates[rows.length],canonicalInput=JSON.stringify({method,input:c.input}),inputSha256=await sha256(canonicalInput);if(g.current!==generation||latest.current!==key)return;rows.push({...c,canonicalInput,inputSha256,result:e.data.result});next()}catch(e){fail(String(e))}};w.onerror=e=>fail(e.message);next();
 }catch(e){E(String(e));stop()}}
 const current=result&&result.method===method&&result.baseKey===key;
 return <details className="engineering-receipt" data-cv06-tw-study><summary>Thermowell sensitivity · actual local Worker</summary><p>Compare explicit insertion lengths, {method==="TW"?"distributed added mass or shedding velocity":"or flow velocities"}. No parent edits, pressure/fillet-fatigue/ASME approval, or optimized selection.</p>{locked&&<p>Finish current canvas edit or detach adopted input evidence first.</p>}
 <fieldset className="v2-source-fields" disabled={locked||busy}><label>Study quantity<select aria-label="Thermowell sweep axis" value={axis} onChange={e=>{A(e.target.value as TwAxis);R(null)}}><option value="length_m">Insertion length m</option>{method==="TW"&&<option value="added_mass_kg_m">Distributed added mass kg/m</option>}<option value="velocity_m_s">Flow velocity m/s</option></select></label><label>Explicit 2–12 SI values<input aria-label="Thermowell sweep values" value={raw} onChange={e=>{V(e.target.value);R(null)}}/></label></fieldset><button disabled={locked||busy} onClick={run}>Run thermowell sensitivity</button><button disabled={!busy} onClick={stop}>Cancel thermowell sensitivity</button>{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Actual independent candidates running…</p>}
 {current&&<div data-cv06-tw-study-current><table aria-label="Thermowell sensitivity results"><thead><tr><th>Candidate</th><th>Dry Hz</th><th>{method==="TW"?"Mode Hz":"Mounted Hz"}</th><th>Shedding Hz</th><th>Ratio</th><th>LOF</th><th>Digest</th></tr></thead><tbody>{result.rows.map(r=><tr key={r.value}><td>{r.value}</td><td>{fmt(r.result.values.dry_frequency_hz??r.result.values.dry_structural_hz)}</td><td>{fmt(r.result.values.fundamental_hz??r.result.values.mounted_frequency_hz)}</td><td>{fmt(r.result.values.shedding_hz)}</td><td>{fmt(r.result.values.frequency_ratio)}</td><td>{fmt(r.result.values.lof)}</td><td>{r.inputSha256.slice(0,12)}</td></tr>)}</tbody></table><button onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(result,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="cfdei-thermowell-sensitivity.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),0)}}>Export thermowell sensitivity JSON</button></div>}</details>
}
