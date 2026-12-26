import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {SCALE_TIERS,scaleDigest,type ScaleInput,type UniformScaleReceipt} from '../engineering/diagnostics/uniformScale';
import {beginBrowserRun} from '../engineering/browserRuns';
const LargeAuthoringPanel=lazy(()=>import("./LargeAuthoringPanel"));
export default function UniformScaleDiagnosticPanel(){
 const [largeOpen,LargeOpen]=useState(false);
 const [n,N]=useState<number>(1000),[reviewed,R]=useState(false),[receipt,S]=useState<UniformScaleReceipt|null>(null),[status,T]=useState('UNASSESSED · review synthetic fixture'),[running,U]=useState(false);
 const worker=useRef<Worker|null>(null),generation=useRef(0),release=useRef<(()=>void)|null>(null);
 const releaseRun=()=>{release.current?.();release.current=null};
 const stop=(message:string)=>{generation.current++;worker.current?.terminate();worker.current=null;releaseRun();S(null);U(false);T(message)};
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();releaseRun()},[]);
 const input:ScaleInput={freeDof:n,reviewed,fixture:'R23-synthetic-uniform-pinned'};
 const run=()=>{
  stop('Running synthetic discrete sine eigenvalue diagnostic');if(!reviewed){T('UNASSESSED · explicit review required');return}
  const token=generation.current,source=scaleDigest(input);U(true);
  try{
   const w=new Worker(new URL('../engineering/diagnostics/uniformScale.worker.ts',import.meta.url),{type:'module'});worker.current=w;release.current=beginBrowserRun();
   w.onmessage=e=>{if(token!==generation.current||e.data.token!==token)return;w.terminate();worker.current=null;releaseRun();U(false);if(e.data.error||e.data.receipt?.sourceDigest!==source||e.data.receipt?.freeScalarDof!==n){S(null);T('UNASSESSED · '+(e.data.error||'Receipt source/tier mismatch'));return}S(e.data.receipt);T('REVIEW ONLY · current synthetic result')};
   w.onerror=e=>{if(token!==generation.current)return;w.terminate();worker.current=null;releaseRun();U(false);S(null);T('UNASSESSED · worker refused or failed: '+e.message)};
   w.postMessage({token,input});
  }catch(e){stop('UNASSESSED · worker unavailable: '+String(e))}
 };
 const exportReceipt=()=>{if(!receipt||receipt.sourceDigest!==scaleDigest(input))return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}));a.href=url;a.download='CFDEI-R23-uniform-scale-'+n+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 return <details><summary>R23 · bounded scalable synthetic modal diagnostic (not full model solve)</summary>
 <section aria-label="R23 scalable synthetic modal diagnostic">
 <p>One independent 20 m simply-supported uniform water-filled pipe fixture, OD 168.3 mm, wall 7.11 mm, E 200 GPa, metal 7850 kg/m³, fluid 998 kg/m³. One transverse scalar DOF per interior node. Not your authored geometry or a general sparse frame solver.</p>
 <p>Normal interactive authoring limit remains 1,000 exact joints. A separate synthetic batch authoring diagnostic is available below; neither diagnostic qualifies general full-network solutions. The modal diagnostic's analysis-node count is not the authored joint count.</p>
 <label>Diagnostic free scalar DOF<select aria-label="Diagnostic free scalar DOF" value={n} onChange={e=>{stop('STALE · tier changed; review required');N(Number(e.target.value));R(false)}}>{SCALE_TIERS.map(k=><option key={k} value={k}>{k.toLocaleString('en-US')}</option>)}</select></label>
 <p><label><input type="checkbox" checked={reviewed} onChange={e=>{stop('UNASSESSED · review changed');R(e.target.checked)}}/>Review fixed synthetic fixture and one-plane simply-supported assumptions</label></p>
 <div className="local-actions"><button disabled={!reviewed||running} onClick={run}>Run synthetic scale diagnostic</button><button disabled={!running} onClick={()=>stop('CANCELLED · no receipt adopted')}>Cancel synthetic scale diagnostic</button></div>
 <p role="status">{status}</p>
 {receipt&&<section aria-label="R23 current synthetic receipt"><p>{receipt.physicalSpanCount} synthetic physical span; {receipt.analysisNodes} analysis nodes; {receipt.freeScalarDof} free scalar DOF; {receipt.constrainedScalarDof} constrained; mesh {receipt.meshStepM.toPrecision(6)} m. Typed eigenvector buffers {receipt.allocatedBytes} bytes. Kernel {receipt.elapsedMs.toFixed(3)} ms.</p>
 <table><caption>Synthetic discrete sine frequencies</caption><thead><tr><th>Mode</th><th>Hz</th><th>Laplacian residual</th></tr></thead><tbody>{receipt.modes.map(m=><tr key={m.mode}><td>{m.mode}</td><td>{m.frequencyHz.toPrecision(10)}</td><td>{m.relativeLaplacianResidual.toExponential(3)}</td></tr>)}</tbody></table>
 <ul>{receipt.limitations.map(x=><li key={x}>{x}</li>)}</ul><button onClick={exportReceipt}>Export synthetic scale receipt</button></section>}
 <button aria-expanded={largeOpen} onClick={()=>LargeOpen(v=>!v)}>{largeOpen?"Hide separate large authoring":"Open separate large authoring"}</button>{largeOpen&&<Suspense fallback={<p>Loading separate batch authoring…</p>}><LargeAuthoringPanel/></Suspense>}
 </section></details>;
}
