import {useEffect,useRef,useState,type Dispatch,type SetStateAction} from 'react';
import {BATCH_LIMITS,type BatchPlan,type BatchReceipt,type BatchCase,type BatchSource,parseCsv,planBatch,receipt,batchReceipt,batchCsv,statusSummary,exampleTemplate,metric} from '../engineering/plantBatch';
import type {Workbook} from '../engineering/plantXlsx';
import {fluidClient} from '../engineering/fluidClient';
import {adoptFluid} from '../engineering/fluidAdoption';
import {beginBrowserRun} from '../engineering/browserRuns';
import type {WorkerReply} from '../engineering/workerProtocol';
import {methodLimit,resultLabel} from '../engineering/guidedCase';
export type PlantSession={plan:BatchPlan;rows:BatchReceipt[];status:string};
const fmt=(x:unknown)=>x===null||x===undefined?'Not assessed':typeof x==='number'?x.toPrecision(8):String(x);
function download(name:string,body:string,type:string){const url=URL.createObjectURL(new Blob([body],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const initial=(plan:BatchPlan):PlantSession=>({plan,rows:plan.cases.map(c=>receipt(c)),status:'Imported; review and run explicitly'});
export function PlantBatchPanel({session,setSession,open}:{session:PlantSession|null;setSession:Dispatch<SetStateAction<PlantSession|null>>;open:(c:BatchCase,source:BatchSource)=>void}){
 const [expanded,setExpanded]=useState(Boolean(session)),[error,setError]=useState(''),[busy,setBusy]=useState(false),[reading,setReading]=useState(false),[book,setBook]=useState<{book:Workbook;source:BatchSource}|null>(null),[sheet,setSheet]=useState(''),[filter,setFilter]=useState('ALL'),[offset,setOffset]=useState(0);
 const [confirmFluid,setConfirmFluid]=useState(false);const propertyClient=useRef<ReturnType<typeof fluidClient>|null>(null);
 const generation=useRef(0),worker=useRef<Worker|null>(null),release=useRef<(()=>void)|null>(null),activeRun=useRef<BatchPlan|null>(null);
 function cancelRows(plan:BatchPlan,reason:string){setSession(s=>s&&s.plan===plan?{...s,status:reason,rows:s.rows.map(r=>r.status==='PENDING'?{...r,status:'CANCELLED'}:r)}:s);}
 function stop(reason?:string){generation.current++;propertyClient.current?.close();propertyClient.current=null;worker.current?.terminate();worker.current=null;release.current?.();release.current=null;const plan=activeRun.current;activeRun.current=null;setBusy(false);if(reason&&plan)cancelRows(plan,reason);}
 useEffect(()=>()=>{generation.current++;propertyClient.current?.close();propertyClient.current=null;worker.current?.terminate();release.current?.();if(activeRun.current)cancelRows(activeRun.current,'Interrupted on navigation; completed receipts retained');},[]);
 function install(plan:BatchPlan){setConfirmFluid(false);setSession(initial(plan));setOffset(0);setFilter('ALL');setError('');}
 function beginRead(){stop();const token=++generation.current;setError('');setSession(null);setBook(null);setSheet('');setOffset(0);setReading(true);return token;}
 async function chooseSheet(choice:string,current:{book:Workbook;source:BatchSource}){stop();const token=++generation.current;setSession(null);setError('');setSheet(choice);if(!choice){setReading(false);return;}setReading(true);try{const rows=await current.book.read(choice);if(token===generation.current)install(planBatch({...current.source,sheet:choice},rows));}catch(e){if(token===generation.current)setError(e instanceof Error?e.message:String(e));}finally{if(token===generation.current)setReading(false);}}
 async function read(file:File){const token=beginRead();try{
  if(file.size<=0||file.size>BATCH_LIMITS.fileBytes)throw Error('Choose a nonempty CSV or XLSX no larger than 5 MiB');const extension=file.name.slice(file.name.lastIndexOf('.')+1).toLowerCase();if(extension!=='csv'&&extension!=='xlsx')throw Error('Only .csv and .xlsx are supported');
  const data=await file.arrayBuffer();if(!globalThis.crypto?.subtle)throw Error('Use HTTPS or loopback for verified local import');const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),v=>v.toString(16).padStart(2,'0')).join('');if(token!==generation.current)return;
  const source:BatchSource={filename:file.name,format:extension,sha256:hash,bytes:data.byteLength};
  if(extension==='csv'){install(planBatch(source,parseCsv(new TextDecoder('utf-8',{fatal:true}).decode(data))));return;}
  const {openWorkbook}=await import('../engineering/plantXlsx');const workbook=await openWorkbook(data);if(token!==generation.current)return;const loaded={book:workbook,source};setBook(loaded);
  if(workbook.sheets.length===1){const name=workbook.sheets[0].name;setSheet(name);const rows=await workbook.read(name);if(token===generation.current)install(planBatch({...source,sheet:name},rows));}
 }catch(e){if(token===generation.current)setError(e instanceof Error?e.message:String(e));}finally{if(token===generation.current)setReading(false);}}
 function run(){if(!session||busy||reading||session.plan.cases.some(c=>c.fluidRequest&&!c.error)&&!confirmFluid)return;stop();const plan=session.plan,current=++generation.current;let i=0;const rows=plan.cases.map(c=>receipt(c));setSession({plan,rows:[...rows],status:'Running browser worker'});setBusy(true);setError('');activeRun.current=plan;
  try{const w=new Worker(new URL('../engineering/worker.ts',import.meta.url),{type:'module'});worker.current=w;release.current=beginBrowserRun();
   const update=(status:string)=>setSession(s=>s?.plan===plan?{plan,rows:[...rows],status}:s);
   const next=async()=>{while(current===generation.current){
    while(i<rows.length&&rows[i].status==='INVALID')i++;
    if(i===rows.length){stop();update('Batch complete; unassessed and invalid cases retained');return;}
    let c=plan.cases[i];if(c.fluidRequest){try{
      const client=propertyClient.current??=fluidClient();const r=await client.calculate(c.fluidRequest);
      if(current!==generation.current)return;const adoption=adoptFluid(c.method!,c.inputs,r);
      c={...c,fluidAdoption:adoption,effectiveInputs:{...c.inputs,...adoption.applied},notes:[...c.notes,'Applied explicit local CoolProp pure-fluid properties; original imported values retained.']};rows[i]=receipt(c);
     }catch(e){if(current!==generation.current)return;rows[i]=receipt(c,undefined,e instanceof Error?e.message:String(e));i++;update('Running browser worker');continue;}}
    if(current!==generation.current)return;
    w.postMessage({id:i,method:c.method,values:c.effectiveInputs??c.inputs,telemetry:true});return;
   }};
   w.onmessage=(event:MessageEvent<WorkerReply>)=>{if(current!==generation.current||event.data.id!==i)return;const e=event.data;if(e.type==='completed'||e.type==='failed'){rows[i]=e.type==='completed'?receipt(rows[i].case,e.result,undefined,e.solveMs):receipt(rows[i].case,undefined,e.error,e.solveMs);i++;update('Running browser worker');void next();}};
   w.onerror=e=>{if(current!==generation.current)return;setError(e.message||'Browser worker failed');stop('Worker failed; completed receipts retained');};void next();
  }catch(e){setError(String(e));stop('Worker unavailable; completed receipts retained');}
 }
 const rows=session?.rows??[],counts=statusSummary(rows),visible=rows.filter(r=>filter==='ALL'||r.status===filter),page=visible.slice(offset,offset+50);
 return <details className="local-workbench plant-batch" aria-label="Local plant screening batch" open={expanded} onToggle={e=>setExpanded(e.currentTarget.open)}>
  <summary>Import plant data (local CSV / XLSX)</summary>
  <p>Seven existing screening methods; explicit SI values, no API, login or upload. Manual entries remain the default; explicit pure-fluid requests are supported in method rows. Download the example template, replace the example rows with your own inputs, then select the file. Results are screening only, not engineering qualification.</p>
  <div className="local-actions"><label className="local-file">CSV or XLSX <input aria-label="Import plant CSV or XLSX" type="file" accept=".csv,.xlsx" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void read(f);}}/></label><button onClick={()=>download('cfdei-plant-screening-template.csv',exampleTemplate(),'text/csv;charset=utf-8')}>Download plant template CSV</button><button disabled={busy||(!session&&!book&&!reading)} onClick={()=>{beginRead();setReading(false);}}>Clear plant batch</button></div>
  <details><summary>Input format and limits</summary><p>Method rows: line_id, optional case_id, method, phase, fluid_property_source and the explicit SI input fields for that method. FIT, FIP_EI (gas), TW_EI (single phase), AIV (gas), TRANS (liquid), CAV_FLASH (liquid), SBC. No automatic reference values. Optional method-row columns: property_mode=coolprop-pure, property_fluid, property_temperature_k, property_pressure_mpa_abs (absolute). The row phase must match and a separate confirmation is required before running; supported methods FIT/FIP_EI/TW_EI/AIV/TRANS/CAV_FLASH. Original values are retained; opted-in failures are invalid with no manual fallback. Legacy line lists without method are mapped to FIT and explicitly indicated FIP/AIV/TW cases; no EOS, composition/GVF, or server defaults. TW needs explicitly entered shape, parent schedule and gussets.</p><p>CSV UTF-8 comma-separated, or visible unmerged data-only XLSX worksheet. Choose a sheet if multiple; formula cells (including cached values) are rejected in their row. Text IDs preserve leading zeros; numeric XLSX cells use raw values, not displayed formats. 5 MiB input, 16 MiB expanded workbook, 500 data rows, 128 columns, 2,000 cases. In-memory register only; navigating away during a run cancels remaining cases. Opening a case creates a separate local editable draft; export receipts before closing/reloading.</p></details>
  {book&&<label>Workbook worksheet<select aria-label="Plant workbook worksheet" value={sheet} disabled={busy||reading} onChange={e=>void chooseSheet(e.target.value,book)}><option value="">Choose a visible worksheet</option>{book.book.sheets.map(s=><option key={s.name}>{s.name}</option>)}</select></label>}
  {error&&<p role="alert" data-plant-error>{error}</p>}
  {reading&&<p role="status" data-plant-reading>Reading local file…</p>}
  {session&&<>
   <p data-plant-source><strong>{session.plan.source.filename}</strong>{session.plan.source.sheet?' · sheet '+session.plan.source.sheet:''} · {session.plan.schema} · {session.plan.rows} data rows / {rows.length} cases · SHA256 {session.plan.source.sha256}</p>
   <ul>{session.plan.notes.map((n,i)=><li key={i}>{n}</li>)}</ul>
   {session.plan.cases.some(c=>c.fluidRequest&&!c.error)&&<label><input type="checkbox" checked={confirmFluid} disabled={busy} onChange={e=>setConfirmFluid(e.target.checked)}/> Apply explicitly requested local pure-fluid fields when running this batch; retain original values and reject unsupported states.</label>}
   <div className="local-actions"><button onClick={run} disabled={busy||reading||session.plan.cases.every(c=>Boolean(c.error))||session.plan.cases.some(c=>c.fluidRequest&&!c.error)&&!confirmFluid}>Run plant batch locally</button><button disabled={!busy} onClick={()=>stop('Cancelled; completed receipts retained')}>Cancel plant batch</button><button disabled={busy} onClick={()=>download('cfdei-plant-batch.json',JSON.stringify(batchReceipt(session.plan,rows),null,2),'application/json')}>Export plant batch JSON</button><button disabled={busy} onClick={()=>download('cfdei-plant-batch-results.csv',batchCsv(session.plan,rows),'text/csv;charset=utf-8')}>Export plant batch CSV</button></div>
   <p role="status" data-plant-status>{session.status} · {rows.length-counts.PENDING-counts.CANCELLED}/{rows.length} reviewed or calculated</p>
   <progress aria-label="Plant batch completed cases" max={rows.length} value={rows.length-counts.PENDING-counts.CANCELLED}/>
   <p data-plant-summary>{Object.entries(counts).map(([s,n])=>`${s}: ${n}`).join(' · ')}</p>
   <p>ASSESSED means the method-specific metric is available, not safe/qualified. PARTIAL has limited results but no governing metric; INVALID indicates input/model error; remaining cases are never assigned a zero score.</p>
   <div className="local-actions"><label>Filter status<select aria-label="Plant batch status filter" value={filter} onChange={e=>{setFilter(e.target.value);setOffset(0);}}>{['ALL',...Object.keys(counts)].map(s=><option key={s}>{s}</option>)}</select></label><button disabled={offset===0} onClick={()=>setOffset(Math.max(0,offset-50))}>Previous 50</button><button disabled={offset+50>=visible.length} onClick={()=>setOffset(offset+50)}>Next 50</button><span>{visible.length?offset+1:0}–{Math.min(offset+50,visible.length)} of {visible.length}</span></div>
   <div className="reference-results-scroll"><table aria-label="Local plant batch results"><thead><tr><th>Source row / case</th><th>Line</th><th>Method</th><th>Status</th><th>Screening metric</th><th>Review / draft</th></tr></thead><tbody>{page.map((r,i)=><tr key={r.case.id+'-'+r.case.row+'-'+i} data-plant-row={r.case.id} data-plant-row-status={r.status}><td>{r.case.row} · {r.case.id}</td><td>{r.case.lineId}</td><td>{r.case.method??'Unknown'}</td><td>{r.status}</td><td>{r.case.method?resultLabel(metric[r.case.method])+': '+fmt(r.result?.values[metric[r.case.method]]):'—'}</td><td><details><summary>Review inputs and warnings</summary><p>{r.case.propertySource}</p>{r.case.method&&<p>{methodLimit[r.case.method]}</p>}{r.error&&<p>{r.error}</p>}<ul>{[...r.case.notes,...(r.result?.warnings??[])].map((w,j)=><li key={j}>{w}</li>)}</ul><pre>{JSON.stringify(r.case.inputs,null,2)}</pre>{r.case.fluidRequest&&<pre>{JSON.stringify({requested:r.case.fluidRequest,adoption:r.case.fluidAdoption,effectiveInputs:r.case.effectiveInputs},null,2)}</pre>}<pre>{JSON.stringify(r.result?.values??{},null,2)}</pre></details><button disabled={busy||!r.case.method||Boolean(r.case.error)} onClick={()=>open(r.case,session.plan.source)}>Open plant case {r.case.id}</button></td></tr>)}</tbody></table></div>
  </>}
 </details>;
}
export default PlantBatchPanel;
