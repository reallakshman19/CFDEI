import {useEffect,useRef,useState} from 'react';
import {LARGE_AUTHOR_TIERS,LARGE_AUTHOR_MAX_UXML_BYTES,type LargeAuthorRecipe} from '../engineering/uxml/largeAuthoringRecipe';
import type {LargeAuthoringReceipt} from '../engineering/diagnostics/largeAuthoring';
import {beginBrowserRun} from '../engineering/browserRuns';
type Actual={receipt:LargeAuthoringReceipt;xml:Blob;draft:Blob};
function download(blob:Blob,name:string){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)}
export default function LargeAuthoringPanel(){
 const [tier,Tier]=useState<LargeAuthorRecipe['targetJoints']>(1000),[basis,Basis]=useState('Independent frozen synthetic authoring geometry'),[reviewed,Reviewed]=useState(false),[running,Running]=useState(false),[status,Status]=useState('UNASSESSED · explicit batch review required'),[actual,ActualReceipt]=useState<Actual|null>(null),[source,Source]=useState<File|null>(null);
 const worker=useRef<Worker|null>(null),gen=useRef(0),release=useRef<(()=>void)|null>(null);
 const releaseRun=()=>{release.current?.();release.current=null};
 const stop=(message:string)=>{gen.current++;worker.current?.terminate();worker.current=null;releaseRun();Running(false);ActualReceipt(null);Status(message)};
 useEffect(()=>()=>{gen.current++;worker.current?.terminate();releaseRun()},[]);
 const input:LargeAuthorRecipe={schema:'CFDEI-large-authoring-recipe/1',targetJoints:tier,reviewed,basis};
 const run=(verification:boolean)=>{
  stop(verification?'Verifying separate source bytes against exact batch recipe…':'Authoring exact source geometry and independent readback…');
  if(!reviewed||basis.trim().length<8){Status('UNASSESSED · review and explicit basis required');return}
  if(verification&&(!source||!source.name.toLowerCase().endsWith('.uxml')||source.size>LARGE_AUTHOR_MAX_UXML_BYTES)){Status('UNASSESSED · select nonempty exact recipe UXML within 64 MiB');return}
  const token=gen.current;Running(true);
  try {
   const w=new Worker(new URL('../engineering/diagnostics/largeAuthoring.worker.ts',import.meta.url),{type:'module'});worker.current=w;release.current=beginBrowserRun();
   w.onmessage=(e:MessageEvent)=>{if(gen.current!==token||e.data.token!==token)return;w.terminate();worker.current=null;releaseRun();Running(false);const m=e.data;
    if(m.error||m.receipt?.schema!=='CFDEI-large-authoring-receipt/1'||JSON.stringify(m.receipt.recipe)!==JSON.stringify(input)||m.receipt.solverAdoption!=='NOT_AUTHORIZED'||m.receipt.engineeringQualified!==false||m.receipt.authorJoints!==tier||!(m.xml instanceof Blob)||m.xml.size!==m.receipt.sourceBytes||!(m.draft instanceof Blob)){ActualReceipt(null);Status('UNASSESSED · '+(m.error??'Invalid batch receipt identity'));return}
    ActualReceipt({receipt:m.receipt,xml:m.xml,draft:m.draft});Status(verification?'REVIEW ONLY · byte-exact source verified':'REVIEW ONLY · current exact synthetic source');};
   w.onerror=e=>{if(token===gen.current)stop('UNASSESSED · worker error: '+e.message)};
   w.postMessage({token,input,...(verification?{verifyFile:source}:{})});
  }catch(e){stop('UNASSESSED · worker unavailable: '+String(e))}
 };
 const current=actual&&JSON.stringify(actual.receipt.recipe)===JSON.stringify(input)?actual:null,base='CFDEI-R23-authored-'+tier;
 return <section className="engineering-receipt" aria-label="R23 separate large authored batch diagnostic" data-r23-large-authoring>
  <h3>Separate large authored batch · exact source geometry</h3>
  <p>Generate a fixed source-independent branched PIPE and explicit TEE layout, exact support stations and a newly authored UXML. This is not interactive 10,000-joint CAD, full sparse piping analysis or a mechanism result. Normal authoring (1,000 joints / 1,500 components), normal 10 MiB UXML import and all solver envelopes remain unchanged.</p>
  <p>Fixed synthetic dry steel profile OD 168.3 mm / wall 7.11 mm / density 7,850 kg/m³; tees use explicit synthetic declared mass 12.5 kg each (not manufacturer data). Support mass is unknown and excluded.</p>
  <label>Actual authored joint count<select aria-label="R23 large authored joint count" value={tier} onChange={e=>{stop('STALE · tier changed');Tier(Number(e.target.value) as LargeAuthorRecipe['targetJoints']);Reviewed(false);Source(null)}}>{LARGE_AUTHOR_TIERS.map(n=><option key={n} value={n}>{n.toLocaleString('en-US')}</option>)}</select></label>
  <label>Independent synthetic batch basis<input aria-label="R23 large authoring basis" value={basis} maxLength={240} onChange={e=>{stop('STALE · basis changed');Basis(e.target.value);Reviewed(false)}}/></label>
  <label><input aria-label="Review R23 large authoring recipe" type="checkbox" checked={reviewed} onChange={e=>{stop('UNASSESSED · review changed');Reviewed(e.target.checked)}}/> Explicitly review the fixed synthetic authoring recipe and separate geometry-only scope.</label>
  <div className="local-actions"><button disabled={!reviewed||running||basis.trim().length<8} onClick={()=>run(false)}>Generate large authored UXML</button><button disabled={!running} onClick={()=>stop('CANCELLED · no receipt retained')}>Cancel large authoring</button></div>
  <label>Verify only exact batch UXML, max 64 MiB<input type="file" accept=".uxml" aria-label="Verify R23 exact batch UXML" onChange={e=>{stop('UNASSESSED · exact source selection changed');Source(e.target.files?.[0]??null)}}/></label>
  <button disabled={!reviewed||running||!source} onClick={()=>run(true)}>Verify exact batch UXML readback</button>
  <p role="status">{status}</p>
  {current&&<section aria-label="R23 current large authored geometry receipt"><p>{current.receipt.authorJoints.toLocaleString('en-US')} authored joints · {current.receipt.pipeComponents} pipes · {current.receipt.teeComponents} tees · {current.receipt.supportRows} exact support stations · {current.receipt.workingNodes} physical working nodes · {current.receipt.workingEdges} reaches · {current.receipt.connectedGroups} connected group.</p><p>{current.receipt.sourceBytes.toLocaleString('en-US')} UXML bytes · {current.receipt.sourceLinks} reciprocal links · {current.receipt.nominalDryPipePlusDeclaredTeeMassKg.toFixed(3)} kg nominal dry straight pipes plus declared synthetic tee mass. Byte-exact readback verified. Engineering release withheld.</p><p>Source SHA256 <code>{current.receipt.sourceSha256}</code></p>
  <button onClick={()=>download(current.xml,base+'.uxml')}>Export large authored UXML</button><button onClick={()=>download(current.draft,base+'-draft.json')}>Export large authored draft JSON</button><button onClick={()=>download(new Blob([JSON.stringify(input,null,2)],{type:'application/json'}),base+'-recipe.json')}>Export large authoring recipe JSON</button><button onClick={()=>download(new Blob([JSON.stringify(current.receipt,null,2)],{type:'application/json'}),base+'-receipt.json')}>Export large authoring receipt JSON</button>
  </section>}
 </section>;
}
