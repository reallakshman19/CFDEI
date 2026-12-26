import {useEffect,useRef,useState} from "react";
import {AIV_SCALE_TIERS,aivScaleInputDigest,traceRoute,type AivScaleInput,type RouteScaleResult} from "../engineering/diagnostics/aivRouteScale";
import {beginBrowserRun} from "../engineering/browserRuns";
type Receipt=RouteScaleResult&{input:AivScaleInput;inputSha256:string};
export default function AivRouteScalePanel(){
 const [n,N]=useState(1000),[reviewed,R]=useState(false),[receipt,S]=useState<Receipt|null>(null),[busy,B]=useState(false),[status,T]=useState("UNASSESSED"),[sourceId,SS]=useState("L1"),[pointId,PS]=useState(""),[trace,TS]=useState<ReturnType<typeof traceRoute>|null>(null);
 const worker=useRef<Worker|null>(null),generation=useRef(0),release=useRef<(()=>void)|null>(null);
 const input:AivScaleInput={fixture:"R23-synthetic-branched-AIV-route",nodes:n,reviewed};
 function stop(msg:string){generation.current++;worker.current?.terminate();worker.current=null;release.current?.();release.current=null;B(false);S(null);TS(null);T(msg);}
 useEffect(()=>()=>{generation.current++;worker.current?.terminate();release.current?.()},[]);
 function run(){stop("Running explicit sparse route inventory");if(!reviewed){T("UNASSESSED · explicit scope review required");return;}const token=generation.current,digest=aivScaleInputDigest(input);B(true);
  try{const w=new Worker(new URL("../engineering/diagnostics/aivRouteScale.worker.ts",import.meta.url),{type:"module"});worker.current=w;release.current=beginBrowserRun();
   w.onmessage=e=>{if(token!==generation.current||e.data.token!==token)return;w.terminate();worker.current=null;release.current?.();release.current=null;B(false);const r=e.data.receipt as Receipt|undefined;if(!r||r.inputSha256!==digest||r.counts.nodes!==n){T("UNASSESSED · "+(e.data.error||"receipt mismatch"));return;}S(r);PS(r.graph.pointIds[0]);SS("L1");T("REVIEW ONLY · current synthetic route evidence");};
   w.onerror=e=>{if(token===generation.current)stop("UNASSESSED · worker error "+e.message)};w.postMessage({token,input});
  }catch(e){stop("UNASSESSED · "+String(e));}
 }
 const current=receipt?.inputSha256===aivScaleInputDigest(input);
 function exportReceipt(){if(!current||!receipt)return;const u=URL.createObjectURL(new Blob([JSON.stringify(receipt)],{type:"application/json"})),a=document.createElement("a");a.href=u;a.download="cfdei-r23-aiv-route-"+n+".json";a.click();setTimeout(()=>URL.revokeObjectURL(u),0);}
 return <details><summary>R23 · explicit branched AIV route scale diagnostic</summary><section aria-label="R23 AIV route scale diagnostic">
 <p>Fixed synthetic comb network with actual XYZ straight centrelines: 2 m header intervals and alternating signed ±3 m branch legs; every leaf has an explicit same-case source inventory. Separate from current authoring/editor and AIV solver envelopes. No attenuation, source sum, acoustic propagation, LOF or plant result.</p>
 <label>Physical node tier<select aria-label="AIV route scale physical nodes" value={n} onChange={e=>{stop("STALE · tier changed");N(Number(e.target.value));R(false)}}>{AIV_SCALE_TIERS.map(v=><option key={v}>{v}</option>)}</select></label>
 <label><input aria-label="Review synthetic AIV route fixture" type="checkbox" checked={reviewed} onChange={e=>{stop("UNASSESSED · review changed");R(e.target.checked)}}/>Review exact synthetic directed routes and source labels</label>
 <div className="local-actions"><button disabled={!reviewed||busy} onClick={run}>Run synthetic AIV route scale</button><button disabled={!busy} onClick={()=>stop("CANCELLED · no receipt adopted")}>Cancel synthetic AIV route scale</button><button disabled={!current||busy} onClick={exportReceipt}>Export AIV route scale receipt</button></div><p role="status">{status}</p>
 {receipt&&current&&<div data-aiv-route-scale-current="yes"><p>{receipt.counts.nodes} explicit XYZ nodes · {receipt.counts.edges} directed straight edges · {receipt.counts.sources} explicit source rows · {receipt.counts.points} assessment points. {receipt.typedBytes} cumulative explicit typed-array bytes (not whole browser memory) · {receipt.edgeVisits} directed edge visits · {receipt.elapsedMs.toFixed(2)} ms worker kernel</p>
 <table aria-label="AIV route scale point summary"><thead><tr><th>Point</th><th>Unique active routes</th><th>Blocked</th><th>Geometric distance bounds m</th><th>State</th></tr></thead><tbody>{receipt.points.map(p=><tr key={p.pointId}><th>{p.pointId}</th><td>{p.activeUniqueRoutes}</td><td>{p.blocked}</td><td>{p.distanceBoundsM?.join(" – ")??"Unassessed"}</td><td>{p.state}</td></tr>)}</tbody></table>
 <label>Trace source leaf ID<input aria-label="AIV route trace source" value={sourceId} onChange={e=>{SS(e.target.value);TS(null)}}/></label><label>Trace target<select aria-label="AIV route trace target" value={pointId} onChange={e=>{PS(e.target.value);TS(null)}}>{receipt.graph.pointIds.map(id=><option key={id}>{id}</option>)}</select></label><button onClick={()=>{try{TS(traceRoute(receipt,sourceId,pointId));T("REVIEW ONLY · current unique signed trace");}catch(e){TS(null);T(String(e))}}}>Trace unique AIV route</button>
 {trace&&<p data-aiv-route-trace>{trace.edgeIds.length} directed edges · {trace.distanceM} m · signed XYZ delta ({trace.signedDeltaM.join(", ")}) m · {trace.edgeIds.slice(0,3).join(" → ")}{trace.edgeIds.length>3?" … "+trace.edgeIds.slice(-2).join(" → "):""}</p>}<ul>{receipt.holds.map(h=><li key={h}>{h}</li>)}</ul></div>}
 </section></details>;
}
