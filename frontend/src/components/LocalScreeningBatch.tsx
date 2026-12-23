import {thermowellLabel} from "../engineering/thermowellMethod";
import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from "react";
import {beginBrowserRun} from "../engineering/browserRuns";
import {screeningBenchmarks,screeningReceipt,saveJson,type ScreeningReceipt} from "../engineering/localScreeningBatch";
import {benchmarkInputs,describeExpected,referenceDifference,type Benchmark} from "../engineering/benchmarks";
export function LocalScreeningBatch({open,rows,setRows}:{open:(b:Benchmark)=>void;rows:ScreeningReceipt[];setRows:Dispatch<SetStateAction<ScreeningReceipt[]>>}){
 const [busy,setBusy]=useState(false),[status,setStatus]=useState(rows.length===screeningBenchmarks.length?"Reference batch complete":rows.length?"Partial receipts retained; rerun to complete":"Reference cases ready");
 const [showCases,setShowCases]=useState(rows.length>0);
 const worker=useRef<Worker|null>(null),generation=useRef(0);
 const releaseRun=useRef<(()=>void)|null>(null);
 const stop=()=>{generation.current++;worker.current?.terminate();worker.current=null;releaseRun.current?.();releaseRun.current=null;setBusy(false);};
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();releaseRun.current?.();releaseRun.current=null;},[]);
 function run(){
  stop();setRows([]);setShowCases(true);setBusy(true);setStatus("Calculating local reference cases");
  const current=generation.current;let i=0;
  try{
   const w=new Worker(new URL("../engineering/worker.ts",import.meta.url),{type:"module"});worker.current=w;releaseRun.current=beginBrowserRun();
   const next=()=>{if(i===screeningBenchmarks.length){stop();setStatus("Reference batch complete");return;}
     const b=screeningBenchmarks[i];w.postMessage({id:i,method:b.method,values:benchmarkInputs(b)});};
   w.onmessage=e=>{if(current!==generation.current||e.data.id!==i)return;
     const r=screeningReceipt(screeningBenchmarks[i],e.data.result,e.data.error);i++;setRows(old=>[...old,r]);next();};
   w.onerror=e=>{if(current!==generation.current)return;stop();setStatus("Worker failed: "+(e.message||"unknown error"));};
   next();
  }catch(e){stop();setStatus(String(e));}
 }
 return <section className="local-workbench" aria-label="Local screening reference batch">
  <h3>Browser screening reference batch</h3>
  <p>Calculate {screeningBenchmarks.length} frozen FIT, FIP and thermowell reference cases without a backend. Reference comparisons are observations, not plant qualification.</p>
  <div className="local-actions"><button onClick={run} disabled={busy}>Run local reference batch</button>
   <button disabled={!busy} onClick={()=>{stop();setStatus("Cancelled; completed receipts retained");}}>Cancel reference batch</button>
   <button disabled={!rows.length} onClick={()=>saveJson("cfdei-local-reference-batch.json",{schema:"CFDEI-reference-batch/1",total:screeningBenchmarks.length,completed:rows.length,rows})}>Export reference batch JSON</button></div>
  <p role="status" data-batch-status>{status} · {rows.length}/{screeningBenchmarks.length}</p>
  <p data-screen-summary>Assessed: {rows.filter(r=>r.actual!==null&&r.actual!==undefined&&!r.error).length} · Unassessed: {screeningBenchmarks.length-rows.filter(r=>r.actual!==null&&r.actual!==undefined&&!r.error).length} · Basis: frozen EI reference inputs</p>
  <details open={showCases} onToggle={e=>setShowCases(e.currentTarget.open)}><summary>Reference cases ({screeningBenchmarks.length})</summary><div className="reference-results-scroll"><table aria-label="Local reference results"><thead><tr><th>Case</th><th>Metric</th><th>Reference</th><th>Calculated</th><th>Difference</th><th>Decision / basis</th><th>Details</th></tr></thead>
  <tbody>{screeningBenchmarks.map((b,i)=>{const r=rows[i]??screeningReceipt(b);return <tr key={b.id}><td>{b.label}{thermowellLabel(b.method)&&<><br/><small data-tw-method>{thermowellLabel(b.method)}</small></>}</td><td>{r.metric.replace(/_/g," ")}</td><td>{r.reference===undefined?"—":describeExpected(r.reference)}</td><td>{r.error??(r.actual===undefined?"—":describeExpected(r.actual))}</td><td>{r.reference===undefined?"—":referenceDifference(r.reference,r.actual)}</td><td>{r.error?"Unassessed":r.actual===undefined||r.actual===null?"Unassessed":String(r.result?.values.band??r.result?.values.support??"Metric calculated")} · {b.source}</td><td><button onClick={()=>open(b)}>Open {b.id}</button></td></tr>;})}</tbody></table></div></details>
 </section>;
}
