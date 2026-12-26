import {useEffect,useRef,useState} from 'react';
import {TREE_TIERS,treeDigest,type TreeInput,type SparseTreeReceipt} from '../engineering/diagnostics/sparseTreeFrame';
import {beginBrowserRun} from '../engineering/browserRuns';
export default function SparseTreeDiagnosticPanel(){
 const [n,N]=useState<number>(1000),[reviewed,R]=useState(false),[receipt,S]=useState<SparseTreeReceipt|null>(null),[status,T]=useState('UNASSESSED · review synthetic fixture'),[running,U]=useState(false);
 const worker=useRef<Worker|null>(null),generation=useRef(0),release=useRef<(()=>void)|null>(null);
 const releaseRun=()=>{release.current?.();release.current=null};
 const stop=(message:string)=>{generation.current++;worker.current?.terminate();worker.current=null;releaseRun();S(null);U(false);T(message)};
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();releaseRun()},[]);
 const input:TreeInput={freeDof:n,reviewed,fixture:'R23-planar-branched-tree'};
 const run=()=>{
  stop('Running coupled synthetic planar tree');if(!reviewed){T('UNASSESSED · explicit review required');return}
  const token=generation.current,source=treeDigest(input);U(true);
  try{const w=new Worker(new URL('../engineering/diagnostics/sparseTreeFrame.worker.ts',import.meta.url),{type:'module'});worker.current=w;release.current=beginBrowserRun();
   w.onmessage=e=>{if(token!==generation.current||e.data.token!==token)return;w.terminate();worker.current=null;releaseRun();U(false);if(e.data.error||e.data.receipt?.sourceDigest!==source||e.data.receipt?.freeDof!==n){S(null);T('UNASSESSED · '+(e.data.error||'Receipt source/tier mismatch'));return}S(e.data.receipt);T('REVIEW ONLY · current coupled synthetic result')};
   w.onerror=e=>{if(token!==generation.current)return;stop('UNASSESSED · worker refused or failed: '+e.message)};
   w.postMessage({token,input});
  }catch(e){stop('UNASSESSED · worker unavailable: '+String(e))}
 };
 const exportReceipt=()=>{if(!receipt||receipt.sourceDigest!==treeDigest(input))return;const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:'application/json'}));a.href=url;a.download='CFDEI-R23-planar-tree-'+n+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
 return <details><summary>R23 · coupled planar branched sparse-frame diagnostic</summary>
 <section aria-label="R23 coupled planar sparse frame">
 <p>Fixed generated synthetic branching backbone, 3 global DOFs/node (X, Y, rotation Z), axial and Euler–Bernoulli bending, consistent wet mass, exact bilateral axial support springs. The free-DOF stiffness graph is connected. No general cyclic or 3D solve, no imported/authored geometry, no active plant data.</p>
 <p>Fixture: OD 168.3 mm, wall 7.11 mm, E 200 GPa, metal 7850 kg/m³, water 998 kg/m³. Explicit 100 MN/m axial springs and fixed Y/rotation at repeating backbone supports. Actual linear static and first-three modal results for this synthetic tree only.</p>
 <label>Tree free structural DOF<select value={n} aria-label="Tree free structural DOF" onChange={e=>{stop('STALE · tier changed; review required');N(Number(e.target.value));R(false)}}>{TREE_TIERS.map(k=><option key={k} value={k}>{k.toLocaleString('en-US')}</option>)}</select></label>
 <p><label><input type="checkbox" checked={reviewed} onChange={e=>{stop('UNASSESSED · review changed');R(e.target.checked)}}/>Review fixed synthetic sparse-tree assumptions</label></p>
 <div className="local-actions"><button disabled={!reviewed||running} onClick={run}>Run coupled tree diagnostic</button><button disabled={!running} onClick={()=>stop('CANCELLED · no receipt adopted')}>Cancel coupled tree diagnostic</button></div>
 <p role="status">{status}</p>
 {receipt&&<section aria-label="Current coupled tree receipt"><p>{receipt.physicalNodes} generated physical nodes; {receipt.elements} beam members; {receipt.freeDof} free / {receipt.fixedDof} fixed structural DOF; {receipt.axialGroundSpringCount} axial springs; connected free stiffness graph. Total wet mass {receipt.totalMassKg.toFixed(4)} kg.</p>
 <p>Neighboring module displacement transfer under unit +X: {(receipt.crossModuleProbe.ratio*100).toPrecision(4)}%. Kernel time {receipt.elapsedMs.toFixed(3)} ms; cumulative typed buffers {receipt.allocatedBytes.toLocaleString('en-US')} bytes.</p>
 <table><caption>Signed physical force and moment equilibrium</caption><thead><tr><th>Action</th><th>Applied</th><th>Support reaction</th><th>Normalized closure</th></tr></thead><tbody>{['Fx N','Fy N','Mz N·m'].map((k,i)=><tr key={k}><td>{k}</td><td>{receipt.signedApplied[i].toPrecision(9)}</td><td>{receipt.signedReactions[i].toPrecision(9)}</td><td>{receipt.globalEquilibrium[i].toExponential(3)}</td></tr>)}</tbody></table>
 <p>Static free-DOF residual {receipt.staticResidual.toExponential(3)}; compliance {receipt.staticCompliance.toPrecision(9)} J.</p>
 <table><caption>Coupled tree modal frequencies and K-M residual</caption><thead><tr><th>Mode</th><th>Frequency Hz</th><th>Normalized residual</th><th>Iterations</th></tr></thead><tbody>{receipt.modes.map(m=><tr key={m.mode}><td>{m.mode}</td><td>{m.frequencyHz.toPrecision(10)}</td><td>{m.normalizedKMRResidual.toExponential(3)}</td><td>{m.iterations}</td></tr>)}</tbody></table>
 <ul>{receipt.limitations.map(x=><li key={x}>{x}</li>)}</ul><button onClick={exportReceipt}>Export coupled tree receipt</button></section>}
 </section></details>
}
