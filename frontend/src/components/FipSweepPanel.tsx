import {useEffect,useRef,useState} from "react";
import {fipKey,makeFipReceipt,type FipDraft,type FipMethod,type Receipt} from "../workspace/fipNetwork";
import {planFipSweep,type SweepAxis} from "../workspace/fipSweep";
import {fipClasses} from "../workspace/fipNetworkBenchmarks";
import {beginBrowserRun} from "../engineering/browserRuns";
import type {WorkerReply,WorkerRequest} from "../engineering/workerProtocol";
type Row={value:number;receipt:Receipt};
type Result={schema:string;baseKey:string;axis:SweepAxis;method:FipMethod;method_class:string;rows:Row[];engineeringQualified:false};
export default function FipSweepPanel({draft,method,locked}:{draft:FipDraft;method:FipMethod;locked:boolean}){
 const [axis,A]=useState<SweepAxis>("length"),[raw,V]=useState(""),[result,R]=useState<Result|null>(null),[error,E]=useState(""),[busy,B]=useState(false);
 const worker=useRef<Worker|null>(null),release=useRef<(()=>void)|null>(null),gen=useRef(0),key=fipKey(draft),latest=useRef(key);latest.current=key;
 const stop=()=>{gen.current++;worker.current?.terminate();worker.current=null;release.current?.();release.current=null;B(false)};
 useEffect(()=>()=>{gen.current++;worker.current?.terminate();release.current?.()},[]);
 useEffect(()=>{if(worker.current)stop()},[key,method]);
 function run(){
  try{const plan=planFipSweep(draft,method,axis,raw),g=++gen.current;R(null);E("");B(true);release.current=beginBrowserRun();
   const w=new Worker(new URL("../engineering/worker.ts",import.meta.url),{type:"module"});worker.current=w;const rows:Row[]=[];
   const fail=(s:string)=>{E(s);stop()};
   const next=()=>{const c=plan.candidates[rows.length];if(!c){R({schema:"CFDEI-fip-sweep/1",baseKey:plan.baseKey,axis,method,method_class:fipClasses[method],rows,engineeringQualified:false});stop();return}const rq:WorkerRequest={id:rows.length+1,method:c.request.method,values:c.request.values,telemetry:true};w.postMessage(rq)};
   w.onmessage=async(e:MessageEvent<WorkerReply>)=>{if(gen.current!==g||latest.current!==plan.baseKey||e.data.id!==rows.length+1)return;if(e.data.type==="failed"){fail(e.data.error);return}if(e.data.type==="completed")try{const c=plan.candidates[rows.length],receipt=await makeFipReceipt(c.draft,c.request,e.data.result);if(gen.current!==g||latest.current!==plan.baseKey)return;rows.push({value:c.value,receipt});next()}catch(e){fail(String(e))}};
   w.onerror=e=>fail(e.message);next();
  }catch(e){E(String(e));stop()}
 }
 const current=result?.baseKey===key&&result.method===method?result:null;
 return <details className="local-card"><summary>Branch sensitivity · actual local Worker study</summary><p>One reviewed branch; independent length or EI velocity candidates. Does not edit the parent case or qualify the design. All other declared inputs are retained.</p><fieldset disabled={locked||busy} className="v2-source-fields"><label>Sweep quantity<select aria-label="FIP sweep quantity" value={axis} onChange={e=>{A(e.target.value as SweepAxis);R(null)}}><option value="length">Branch length (m)</option><option value="velocity">EI velocity (m/s)</option></select></label><label>2–12 distinct comma-separated SI values<input aria-label="FIP sweep values" value={raw} onChange={e=>{V(e.target.value);R(null)}}/></label></fieldset><button disabled={locked||busy} onClick={run}>Run FIP sensitivity study</button><button disabled={!busy} onClick={stop}>Cancel FIP sensitivity study</button>{error&&<p role="alert">{error}</p>}{busy&&<p role="status">Running independent candidate requests…</p>}
 {current&&<section data-cv04-sweep="current"><p>{current.method_class} · {current.rows.length} actual runs</p><table aria-label="FIP sensitivity results"><thead><tr><th>{axis}</th><th>First acoustic frequency Hz</th><th>LOF</th><th>Input digest</th></tr></thead><tbody>{current.rows.map(r=><tr key={r.value}><td>{r.value}</td><td>{String(r.receipt.result.values.mode_1_hz??r.receipt.result.values.acoustic_hz??"Unassessed")}</td><td>{r.receipt.lof??"Unassessed"}</td><td>{r.receipt.inputSha256.slice(0,12)}</td></tr>)}</tbody></table><button onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(current,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download="cfdei-fip-sensitivity.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),0)}}>Export FIP sensitivity JSON</button></section>}</details>
}
