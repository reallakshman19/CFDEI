import {useState,useRef,useEffect} from 'react';
import {beginBrowserRun} from '../engineering/browserRuns';
import type {solveExactPlanarTreeFiles} from '../engineering/diagnostics/sourcePlanarTreeBatch';
type Receipt=Awaited<ReturnType<typeof solveExactPlanarTreeFiles>>;
export default function SourcePlanarTreeDiagnosticPanel(){
 const [source,G]=useState<File|null>(null),[assignment,A]=useState<File|null>(null),[accepted,R]=useState(false),[status,T]=useState('UNASSESSED · choose exact source and separate reviewed assignments'),[running,U]=useState(false),[receipt,S]=useState<Receipt|null>(null);
 const [includeModeShapes,setIncludeModeShapes]=useState(false);
 const generation=useRef(0),worker=useRef<Worker|null>(null),release=useRef<(()=>void)|null>(null);
 const cleanup=()=>{worker.current?.terminate();worker.current=null;release.current?.();release.current=null};
 const stop=(message:string)=>{generation.current++;cleanup();S(null);U(false);T(message)};
 useEffect(()=>()=>{generation.current++;cleanup()},[]);
 const run=()=>{
  stop('Verifying exact source bytes, topology and explicit synthetic assignments; solving coupled planar tree');
  if(!accepted||!source||!assignment){T('UNASSESSED · source, reviewed assignment and explicit consent required');return}
  const token=generation.current;U(true);
  try{const w=new Worker(new URL('../engineering/diagnostics/sourcePlanarTreeBatch.worker.ts',import.meta.url),{type:'module'});worker.current=w;release.current=beginBrowserRun();
   w.onmessage=e=>{if(token!==generation.current||e.data.token!==token)return;cleanup();U(false);if(e.data.error||e.data.receipt?.schema!=='CFDEI-reviewed-source-planar-tree-receipt/1'){S(null);T('UNASSESSED · '+(e.data.error||'Source receipt schema mismatch'));return}S(e.data.receipt);T('REVIEW ONLY · verified source-linked synthetic diagnostic')};
   w.onerror=e=>{if(token===generation.current)stop('UNASSESSED · Worker unavailable: '+e.message)};
   w.postMessage({token,source,assignment,accepted,includeModeShapes});
  }catch(e){stop('UNASSESSED · Worker unavailable: '+String(e))}
 };
 const download=()=>{if(!receipt)return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(receipt)],{type:'application/json'}));a.href=url;a.download='CFDEI-reviewed-source-planar-tree-receipt.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 return <details><summary>R23 · exact authored-source planar tree review and solve (synthetic only)</summary>
 <section aria-label="R23 exact source planar tree">
 <p>Separate exact batch-writer PIPE/TEE source and complete separately reviewed assignment JSON. No default stiffness, fitting equivalence, support engagement, load, direction or operating properties from UXML. This isolated bounded path does not change ordinary UXML import.</p>
 <p>Method: planar Euler-Bernoulli beam finite element diagnostic (not an EI code check or FVM). Evidence authority: exact synthetic source + reviewed dry mechanical inputs; no applicable code edition is certified. Only planar acyclic tree, explicit axial/Euler–Bernoulli bending and consistent mass, no curves, cyclic or 3D geometry, contact, friction, damping or engineering/plant acceptance.</p>
 <div className="local-actions"><label>Exact authored source UXML<input type="file" aria-label="Exact authored source UXML" accept=".uxml" onChange={e=>{stop('STALE · source changed; review required');G(e.target.files?.[0]??null);R(false)}}/></label>
 <label>Reviewed complete planar assignment JSON<input type="file" aria-label="Reviewed complete planar assignment JSON" accept=".json" onChange={e=>{stop('STALE · assignments changed; review required');A(e.target.files?.[0]??null);R(false)}}/></label></div>
 <p><label><input type="checkbox" checked={accepted} onChange={e=>{stop('UNASSESSED · scope review changed');R(e.target.checked)}}/>Review exact source-linked synthetic plan and explicitly supplied assumptions; not actual plant qualification</label></p>
 <p><label><input type="checkbox" checked={includeModeShapes} onChange={e=>{stop("STALE - requested receipt evidence changed; rerun current model");setIncludeModeShapes(e.target.checked)}}/>Include signed mass-normalized mode vectors in receipt (optional)</label> <small>Full node-keyed vectors are for independent MAC/cluster comparison, not vibration amplitudes; default output is unchanged.</small></p>
 <div className="local-actions"><button disabled={!source||!assignment||!accepted||running} onClick={run}>Run exact source tree diagnostic</button><button disabled={!running} onClick={()=>stop('CANCELLED · no receipt adopted')}>Cancel exact source tree diagnostic</button></div>
 <p role="status">{status}</p>
 {receipt&&<section aria-label="Current exact source tree receipt"><p>Source SHA-256: <code>{receipt.sourceSha256}</code></p><p>Topology SHA-256: <code>{receipt.topologySha256}</code></p><p>Review SHA-256: <code>{receipt.reviewSha256}</code></p>
 <p>{receipt.authoredJoints} authored joints, {receipt.physicalNodes} working physical nodes, {receipt.elements} actual source member legs, {receipt.freeDof} free structural DOF, {receipt.fixedDof} fixed; {receipt.sourceSupportRows} exact source station rows, {receipt.groundSpringCount} reviewed active spring stations. Total reviewed dry mass {receipt.totalMassKg.toFixed(3)} kg. Cumulative explicit numeric buffers (not total browser memory or exported JSON size) {receipt.allocatedBytes.toLocaleString('en-US')} bytes; kernel {receipt.elapsedMs.toFixed(1)} ms.</p>
 <table><caption>Signed source-linked physical equilibrium</caption><thead><tr><th>Action</th><th>Applied</th><th>Support reactions</th><th>Normalized closure</th></tr></thead><tbody>{['Fx N','Fy N','Mz N·m'].map((x,i)=><tr key={x}><td>{x}</td><td>{receipt.signedApplied[i].toPrecision(9)}</td><td>{receipt.signedReactions[i].toPrecision(9)}</td><td>{receipt.globalEquilibrium[i].toExponential(3)}</td></tr>)}</tbody></table>
 <p>Static free-DOF residual: {receipt.staticResidual.toExponential(3)}.</p>{receipt.modeCount===3?<table><caption>Source-linked synthetic modal frequencies</caption><thead><tr><th>Mode</th><th>Hz</th><th>Normalized K-M residual</th></tr></thead><tbody>{receipt.modes.map(m=><tr key={m.mode}><td>{m.mode}</td><td>{m.frequencyHz.toPrecision(10)}</td><td>{m.normalizedKMRResidual.toExponential(3)}</td></tr>)}</tbody></table>:<p>Explicit static-only review; modal response not evaluated.</p>}
 {includeModeShapes&&receipt.modeCount===0&&<p>Static-only assignment: mode vectors not applicable.</p>}{receipt.modeShapeEvidence&&<p data-mode-vector-evidence="yes">{receipt.modeShapeEvidence.vectors.length} signed mass-normalized mode vectors, {receipt.modeShapeEvidence.nodeIds.length} exact node IDs; independent comparison required.</p>}
 <ul>{receipt.limitations.map(x=><li key={x}>{x}</li>)}</ul><button onClick={download}>Export exact source tree receipt</button></section>}
 </section></details>
}
