import {useEffect,useMemo,useRef,useState} from 'react';
import {beginBrowserRun} from '../engineering/browserRuns';
import {dynamicInputKey,dynamicScope,readDynamicRequest,type DynamicResult,type DynamicRequest} from '../engineering/dynamicResponse';
import {saveDynamicReceiptArchive} from '../workspace/referenceDiagnosticArchive';
import {exampleDynamicMatrix,makeDynamicReceipt,type DynamicReceipt} from '../workspace/dynamicMatrixCase';
type Kind=DynamicRequest['request']['kind'];
const modes:Kind[]=['static','harmonic','base-motion','psd','time-harmonic','time-history'];
const err=(x:unknown)=>x instanceof Error?x.message:String(x);
const download=(name:string,data:unknown)=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),0)};
export default function DynamicMatrixDiagnosticPanel(){
 const [input,I]=useState(''),[kind,K]=useState<Kind>('harmonic'),[review,R]=useState(false),[receipt,S]=useState<DynamicReceipt|null>(null),[busy,B]=useState(false),[message,M]=useState(''),[error,E]=useState('');
 const worker=useRef<Worker|null>(null),release=useRef<(()=>void)|null>(null),generation=useRef(0);
 const ready=useMemo(()=>{try{
  if(!review)return {request:null,error:'Review the explicit current matrix, DOF axes, damping and load basis.'};
  if(new TextEncoder().encode(input).byteLength>2e6)throw Error('Matrix document exceeds 2 MB bound');
  const raw=JSON.parse(input);const q=readDynamicRequest({...raw,reviewed:true});return {request:q,error:''}
 }catch(e){return {request:null,error:err(e)}}},[input,review]);
 const active=receipt&&ready.request&&receipt.canonicalInput===dynamicInputKey(ready.request)?receipt:null;
 const stop=()=>{generation.current++;worker.current?.terminate();worker.current=null;release.current?.();release.current=null;B(false)};
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();release.current?.()},[]);
 const edit=(text:string)=>{stop();I(text);R(false);S(null);E('');M('Input changed. Previous result discarded; review again.')};
 const run=()=>{
  if(!ready.request||busy)return;
  stop();const id=++generation.current,request=ready.request;S(null);E('');B(true);M('Running independent bounded matrix diagnostic in a local Worker');
  try{
   const w=new Worker(new URL('../engineering/dynamicResponseWorker.ts',import.meta.url),{type:'module'});worker.current=w;release.current=beginBrowserRun();
   const finish=()=>{if(generation.current!==id)return;w.terminate();worker.current=null;release.current?.();release.current=null;B(false)};
   w.onmessage=async(e:MessageEvent<{id:number;type:'completed';result:DynamicResult}|{id:number;type:'failed';error:string}>)=>{
    if(generation.current!==id||e.data.id!==id)return;
    if(e.data.type==='failed'){E(e.data.error);M('No result adopted');finish();return;}
    try{const r=await makeDynamicReceipt(request,e.data.result);if(generation.current===id){S(r);M('Current diagnostic-only receipt; load adoption not authorized')}}
    catch(error){if(generation.current===id){E(err(error));M('No result adopted')}}
    finally{finish()}
   };
   w.onerror=e=>{if(generation.current===id){E(e.message||'Worker failed');M('No result adopted');finish()}};
   w.postMessage({id,request});
  }catch(e){stop();E(err(e));M('No result adopted')}
 };
 return <section className="local-workbench" aria-label="Independent dynamic matrix diagnostic" data-r09-matrix-panel>
 <h3>Reviewed matrix dynamics · R09 bounded diagnostic</h3><p>{dynamicScope}. The existing mechanical excitation reference is unchanged. No source geometry or operating state inferred. This is not connected to FIT or MECH/REC/RS engineering results.</p>
 <fieldset className="v2-source-fields"><legend>Source-independent matrix case</legend><label>Synthetic demonstration<select aria-label="R09 example mode" value={kind} onChange={e=>K(e.target.value as Kind)}>{modes.map(k=><option key={k}>{k}</option>)}</select></label><button onClick={()=>edit(JSON.stringify({...exampleDynamicMatrix(kind),reviewed:false},null,2))}>Load synthetic R09 example</button>
 <label className="local-file">Import matrix draft<input aria-label="Import R09 matrix draft" type="file" accept=".json,application/json" onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;stop();R(false);S(null);E('');try{if(f.size>2e6)throw Error('Matrix document exceeds bound');const x=JSON.parse(await f.text());const valid=readDynamicRequest({...x,reviewed:true});edit(JSON.stringify({...valid,reviewed:false},null,2))}catch(error){E(err(error));M('Import refused; prior draft retained without result')}}}/></label>
 <button disabled={!input.trim()} onClick={()=>{try{const raw=JSON.parse(input);const q=readDynamicRequest({...raw,reviewed:true});download('cfdei-r09-matrix-draft.json',{...q,reviewed:false})}catch(e){E(err(e))}}}>Export matrix draft only</button></fieldset>
 <p>JSON case fields: explicit SI kg, N/m and Ns/m matrices; ordered global translational DOF axes; peak [real, imaginary] force and pressure phasors or one-sided force cross PSD in N²/Hz; source/operating review basis. Numerical gates enforce constrained DOFs, explicit damping, Hermitian PSD and time refinement. Ground support actions require a reconciled collinear spring/damper model.</p>
 <label>Explicit matrix and load JSON<textarea aria-label="R09 matrix input JSON" value={input} onChange={e=>edit(e.target.value)} rows={18} spellCheck={false} style={{display:'block',width:'100%',fontFamily:'monospace',boxSizing:'border-box'}}/></label>
 <label><input type="checkbox" aria-label="Review R09 current matrix" checked={review} onChange={e=>{stop();R(e.target.checked);S(null);E('');M('')}}/> Review current matrices, DOF axes, source/load and damping basis (not engineering qualification)</label>
 <p role="status" data-r09-eligibility>{ready.error||'Explicit bounded reviewed diagnostic request ready.'}</p>
 <div className="local-actions"><button disabled={busy||!ready.request} onClick={run}>Run R09 matrix diagnostic</button><button disabled={!busy} onClick={()=>{stop();S(null);M('Cancelled; no result adopted')}}>Cancel matrix Worker</button><button disabled={!active} onClick={()=>active&&download('cfdei-r09-matrix-receipt.json',active)}>Export current matrix receipt</button><button disabled={!active||busy} onClick={()=>{if(active)void saveDynamicReceiptArchive(active).then(()=>M('Saved historical R09 diagnostic for Results & exports. No live case or load adoption.')).catch(e=>E(err(e)))}}>Save R09 receipt for Results &amp; exports</button></div>
 {error&&<p role="alert" data-r09-error>{error}</p>}{message&&<p role="status">{message}</p>}
 {active&&<section className="v5-result" data-r09-current="yes"><h4>Diagnostic only · {active.result.kind}</h4><p>No engineering qualification, stress, fatigue or load adoption. Input SHA256 {active.inputSha256}; result SHA256 {active.outputSha256}.</p><pre className="r15-json" style={{maxHeight:420,overflow:'auto'}} data-r09-result>{JSON.stringify(active.result.data,null,2)}</pre></section>}
 </section>;
}
