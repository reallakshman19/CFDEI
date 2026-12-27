import {materialData} from "../engineering/sourcePropertyReview";
import {lazy,Suspense,useEffect,useRef,useState} from "react";
const FitRestraintCanvas=lazy(()=>import("./FitRestraintCanvas").then(m=>({default:m.FitRestraintCanvas})));
import {DisplayNumberInput} from "./DisplayNumberInput";
import {beginBrowserRun} from "../engineering/browserRuns";
import {PIPE_MODAL_REVISION,RESIDUAL_LIMIT,type ModalReceipt,type ModalScenario} from "../engineering/modal/pipeModes";
import {blankModalRow,eligibleModalRows,modalScenarioKey,type ModalForm,type ModalRowForm,type ModalSpanBasis} from "../engineering/modal/scenario";
import {quantityLabel} from "../engineering/geometry/supportMapping";
import type {ModalWorkerReply,ModalWorkerRequest} from "../engineering/modal/modalWorkerProtocol";
type Props={form:ModalForm;declaredBulkDensity?:number;engineeringUnits?:boolean;onForm:(form:ModalForm)=>void;basis:ModalSpanBasis|null;scenario:ModalScenario|null;scenarioError:string;
 receipt:ModalReceipt|null;current:boolean;applied:boolean;onReceipt:(receipt:ModalReceipt|null)=>void;onBusy:(busy:boolean)=>void;fitRunning:boolean;onApply:()=>void;onRemove:()=>void};
const fmt=(n:number)=>Number(n.toPrecision(7)).toString();
const vec=(n:{x:number;y:number;z:number})=>[n.x,n.y,n.z].map(fmt).join(", ");
function download(receipt:ModalReceipt){const url=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download="cfdei-fit-modal-receipt.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
export function FitModalPanel({form,declaredBulkDensity,engineeringUnits=false,onForm,basis,scenario,scenarioError,receipt,current,applied,onReceipt,onBusy,fitRunning,onApply,onRemove}:Props){
 const [canvasOpened,setCanvasOpened]=useState(false),[graphicPreview,setGraphicPreview]=useState(false);
 const [materialT,MT]=useState(""),[materialConfirm,MC]=useState(false);
 const [state,setState]=useState<"idle"|"queued"|"running"|"cancelled"|"completed"|"unassessed">("idle"),[progress,setProgress]=useState<{completed:number;total:number}|null>(null),[applyConfirmed,setApplyConfirmed]=useState(false);
 const active=useRef<{worker:Worker;release:()=>void;request:ModalWorkerRequest}|null>(null),seq=useRef(0);
 const key=scenario?modalScenarioKey(scenario):"",latest=useRef(key);latest.current=key;
 const running=state==="queued"||state==="running",rows=basis?eligibleModalRows(basis):[];
 function stop(reason:string,keepReceipt:boolean){
  const run=active.current;if(!run)return;active.current=null;run.worker.terminate();run.release();onBusy(false);setProgress(null);setState("cancelled");setApplyConfirmed(false);
  if(keepReceipt)onReceipt({schema:"CFDEI-pipe-modal-receipt/1",...run.request,solverRevision:PIPE_MODAL_REVISION,status:"cancelled",reason});
 }
 useEffect(()=>{if(active.current&&active.current.request.scenarioKey!==key)stop("Scenario changed; late result discarded",true);setApplyConfirmed(false);},[key]);
 useEffect(()=>()=>{const p=active.current;active.current=null;p?.worker.terminate();p?.release();},[]);
 function change(patch:Partial<ModalForm>){if(active.current)stop("Scenario edited; inputs retained",true);onForm({...form,engaged:false,...((patch.young!==undefined||patch.metalDensity!==undefined)&&!patch.materialReview?{materialReview:undefined}:{}),...patch,revision:form.revision+1});setApplyConfirmed(false);if(!active.current)setState("idle");}
 function rowChange(i:number,patch:Partial<ModalRowForm>){change({rows:form.rows.map((r,j)=>j===i?{...r,...patch}:r)});}
 function preset(kind:"pins"|"cantilever"){
  if(!basis)return;
  const id="r"+(form.revision+1),start:ModalRowForm={...blankModalRow(id+"a"),condition:kind==="pins"?"pin":"clamp",station:"0"};
  const end:ModalRowForm={...blankModalRow(id+"b"),condition:"pin",station:String(basis.span.lengthM)};
  change({rows:kind==="pins"?[start,end]:[start],engaged:false});
 }
 function start(){
  if(!scenario||!key||fitRunning||active.current)return;
  const runId="modal-"+Date.now()+"-"+(++seq.current)+"-"+(globalThis.crypto?.randomUUID?.()??Math.random().toString(36).slice(2));
  const request:ModalWorkerRequest={runId,scenario,scenarioKey:key};
  onReceipt(null);setApplyConfirmed(false);setState("queued");setProgress(null);
  let worker:Worker;
  try{worker=new Worker(new URL("../engineering/modal/modalWorker.ts",import.meta.url),{type:"module"});}
  catch(e){setState("unassessed");onReceipt({schema:"CFDEI-pipe-modal-receipt/1",...request,solverRevision:PIPE_MODAL_REVISION,status:"unassessed",reason:String(e)});return;}
  const release=beginBrowserRun();active.current={worker,release,request};onBusy(true);
  function finish(r:ModalReceipt){
   if(active.current?.request.runId!==runId)return;
   active.current=null;worker.terminate();release();onBusy(false);setProgress(null);setApplyConfirmed(false);
   if(latest.current!==key){setState("cancelled");return;}
   setState(r.status);onReceipt(r);
  }
  worker.onmessage=(e:MessageEvent<ModalWorkerReply>)=>{
   if(e.data.runId!==runId||active.current?.request.runId!==runId)return;
   if(latest.current!==key){stop("Scenario changed; late result discarded",true);return;}
   if(e.data.type==="started")setState("running");
   else if(e.data.type==="progress"){setState("running");setProgress(e.data);}
   else finish(e.data.receipt);
  };
  worker.onerror=e=>finish({schema:"CFDEI-pipe-modal-receipt/1",...request,solverRevision:PIPE_MODAL_REVISION,status:"unassessed",reason:e.message||"Modal worker error"});
  worker.postMessage(request);
 }
 const sol=receipt?.solution,last=sol?.mesh[sol.mesh.length-1],receiptState=receipt?.status==="completed"?(current?"current":"stale"):receipt?.status;
 const shownState=running?state:receiptState==="current"?"completed":receiptState==="stale"?"stale":receiptState??state;
 function vectorFields(field:"tangent"|"plane",label:string){
  return <div className="uxml-vector">{["X","Y","Z"].map((axis,i)=><label key={axis}>{label} {axis}<input aria-label={label+" "+axis} inputMode="decimal" value={form[field][i]} onChange={e=>change({[field]:form[field].map((v,j)=>j===i?e.target.value:v)})}/></label>)}</div>;
 }
 return <details className="connected-section fit-modal" aria-label="FIT pipe-span modal solver" onToggle={e=>{if(e.currentTarget.open)setCanvasOpened(true);}}>
  <summary>Pipe-span modal solver (local FIT)</summary>
  <h3>First natural frequency · one bending plane</h3>
  <p>A separate browser numerical model, not an EI screening or coupled CFD/FSI result. Use a uniform straight circular span and explicit equivalent bilateral operating restraints. Source graphics never supply boundary conditions automatically.</p>
  <p data-modal-basis>{basis?<>Span {fmt(basis.span.lengthM)} m · OD {fmt(basis.sectionSI.odM)} m · wall {fmt(basis.sectionSI.wallM)} m · {basis.selected?"UXML "+basis.span.segmentId+" · revision "+basis.geometryRevision:"manual FIT scalar geometry"} · tangent ({vec(basis.span.tangent)})</>:"Enter FIT scalar geometry or apply a qualified UXML span, then select an explicit basis."}</p>
  {basis&&basis.span.lengthM/basis.sectionSI.odM<10&&<p data-modal-short-span className="modal-warning"><strong>Short span: L/OD = {fmt(basis.span.lengthM/basis.sectionSI.odM)} (&lt;10).</strong> Euler–Bernoulli omits shear deformation and rotary inertia and may overpredict frequency. Adjacent spans, bends and restraint compliance are not modelled. This is a bounded isolated-span estimate, not a plant modal result.</p>}
  {canvasOpened&&<Suspense fallback={<p>Preparing graphical restraint editor…</p>}><FitRestraintCanvas form={form} basis={basis} receipt={receipt} current={current} onRows={rows=>change({rows})} onPreviewChange={setGraphicPreview}/></Suspense>}
  {!basis?.selected&&<>{vectorFields("tangent","Manual tangent")}<div className="local-actions">{["X","Y","Z"].map((a,i)=><button key={a} onClick={()=>change({tangent:[0,1,2].map(j=>i===j?"1":"0")})}>Manual pipe tangent +{a}</button>)}</div></>}
  <p>Selected plane means the transverse displacement direction; explicitly choose a nonzero vector perpendicular to the pipe tangent.</p>
  {vectorFields("plane","Modal transverse")}
  <div className="local-actions">{["X","Y","Z"].map((a,i)=><button key={a} onClick={()=>change({plane:[0,1,2].map(j=>i===j?"1":"0")})}>Modal transverse +{a}</button>)}</div>
  <div className="local-fields">
   <label>{engineeringUnits?"Young modulus (GPa)":"Young modulus (Pa)"}{engineeringUnits?<DisplayNumberInput aria-label="Modal Young modulus GPa" value={form.young} unit={{symbol:"GPa",canonical:"Pa",factor:1e9}} onEdit={young=>change({young})}/>:<input aria-label="Modal Young modulus Pa" inputMode="decimal" value={form.young} onChange={e=>change({young:e.target.value})}/>} {engineeringUnits&&<small className="field-hint">Stored: {form.young||"—"} Pa</small>}</label>
   <label>Metal density (kg/m³)<input aria-label="Modal metal density kg/m3" inputMode="decimal" value={form.metalDensity} onChange={e=>change({metalDensity:e.target.value})}/></label>
   <label>Distributed mass basis<select aria-label="Modal mass basis" value={form.mass} onChange={e=>change({mass:e.target.value as ModalForm["mass"]})}><option value="">Choose explicitly</option><option value="dry">Dry metal only</option><option value="filled">Filled bore + metal</option></select></label>
   {form.mass==="filled"&&<><label>Filled fluid density (kg/m³)<input aria-label="Modal fluid density kg/m3" inputMode="decimal" value={form.fluidDensity} onChange={e=>change({fluidDensity:e.target.value})}/></label>{declaredBulkDensity&&<button type="button" onClick={()=>change({fluidDensity:String(declaredBulkDensity)})}>Use declared FIT bulk density {fmt(declaredBulkDensity)} kg/m³ (confirm same filled span)</button>}</>}
   <label>Mesh convergence<select aria-label="Modal mesh levels" value={form.maxElements} onChange={e=>change({maxElements:Number(e.target.value) as 32|64})}><option value="32">8 → 16 → 32 elements</option><option value="64">8 → 16 → 32 → 64 elements</option></select></label>
  </div>
  <details className="case-fields" aria-label="Reviewed pipe modal material"><summary>Reviewed pipe material (20 °C source point)</summary><a href={materialData("FIT",20).source.url} target="_blank" rel="noreferrer">{materialData("FIT",20).source.title}</a><p>Nominal modulus 200 GPa and density 8000 kg/m³ for this exact seamless pipe product; not a generic 316L or carbon steel preset. Requires actual material identity and temperature confirmation.</p><label>Declared pipe material temperature (°C)<input aria-label="Reviewed modal material temperature C" value={materialT} onChange={e=>{MT(e.target.value);MC(false)}} inputMode="decimal"/></label><label><input type="checkbox" checked={materialConfirm} onChange={e=>MC(e.target.checked)}/> I confirm the actual product, material condition and 20 °C applicability; use the stated values for this bounded model only.</label><button disabled={!materialConfirm||materialT.trim()===""||Number(materialT)!==20||running||fitRunning} onClick={()=>{const d=materialData("FIT",Number(materialT));change({young:String(d.young),metalDensity:String(d.density),materialReview:{sourceId:"ALLEIMA-3R60-PIPE-20C",temperatureC:20,youngPa:200000000000,densityKgM3:8000,state:"REVIEWED",sourceUrl:d.source.url!}});MC(false)}}>Apply reviewed pipe modulus and density</button>{form.materialReview&&<p data-modal-material-review={form.materialReview.state}>{form.materialReview.state==="HISTORICAL"?"Historical material source; review again before asserting source applicability.":"Explicit source recorded in modal form."} Manual edits replace the reviewed material basis.</p>}</details>
  <h4>Exact operating scenario register</h4>
  {!scenario&&<p className="modal-review-blocked" data-modal-validation>Unassessed: {scenarioError}</p>}
  {scenario&&<p className="modal-review-ready">Declared scenario accepted for a bounded modal calculation; physical engagement is not independently verified.</p>}
  {rows.length>0&&<div className="restraint-row-summary"><table aria-label="Modal source row review"><thead><tr><th>Source row / axis</th><th>Gap</th><th>Stiffness</th><th>Declared scenario status</th></tr></thead><tbody>
    {rows.map(r=>{const declared=form.rows.filter(f=>f.source===r.rowId);const reviewed=scenario?.restraintsSI.find(x=>x.sourceReview?.rowId===r.rowId);
      return <tr key={r.rowId}><th scope="row">{r.supportId} · {r.rowIndex===0?"Primary":"Additional "+r.rowIndex} · {r.sourceKind}<br/>{r.rawAxis??"Axis not stated"}</th><td>{quantityLabel(r.gap,"gap")}</td><td>{quantityLabel(r.stiffness,"stiffness")}</td><td>{reviewed?"Explicit model review: "+reviewed.condition:declared.length?"Selected; scenario not accepted":"Not selected"}<br/>Source engagement not inferred</td></tr>;
    })}
  </tbody></table></div>}
<p>Station is measured from the selected span start. Source review uses the current accepted host, axis, physical fields and revision. A free end needs no row; a zero spring stays free. Manual restraints are independent declared assumptions, not interpretations of a glyph.</p>
  {basis?.selected&&<p>{rows.length} accepted source rows on this span; unresolved/other-host records are not selectable. Out-of-plane or unqualified rows fail review.</p>}
  <div className="local-actions"><button disabled={form.rows.length>=9} onClick={()=>change({rows:[...form.rows,blankModalRow("r"+(form.revision+1))]})}>Add modal restraint</button><button disabled={!basis} onClick={()=>preset("pins")}>Draft pinned–pinned endpoints</button><button disabled={!basis} onClick={()=>preset("cantilever")}>Draft clamped–free endpoints</button></div>
  {form.rows.map((row,i)=><fieldset key={row.id} className="modal-restraint v1-restraint-register" aria-label={"Modal restraint "+(i+1)}><legend>Restraint {i+1}</legend>
   <div className="local-fields">
   <label>Source<select aria-label={"Modal restraint "+(i+1)+" source"} value={row.source} onChange={e=>rowChange(i,{source:e.target.value,condition:"",stiffness:"",basis:""})}><option value="manual">Manual independent support</option>{rows.map(r=><option key={r.rowId} value={r.rowId}>{r.supportId} row {r.rowIndex+1} · {r.sourceKind} · {fmt(r.host!.stationMm/1000-basis!.span.startStationM)} m · {r.rawAxis??"no axis"}</option>)}{row.source!=="manual"&&!rows.some(r=>r.rowId===row.source)&&<option value={row.source}>Stale source: {row.source}</option>}</select></label>
   {row.source==="manual"?<label>Station (m from span start)<input aria-label={"Modal restraint "+(i+1)+" station m"} value={row.station} inputMode="decimal" onChange={e=>rowChange(i,{station:e.target.value})}/></label>:<p>{rows.find(r=>r.rowId===row.source)?.sourceDirectionReason??"Unresolved source row"}</p>}
   <label>Condition<select aria-label={"Modal restraint "+(i+1)+" condition"} value={row.condition} onChange={e=>rowChange(i,{condition:e.target.value as ModalRowForm["condition"]})}><option value="">Choose condition</option><option value="pin">Pin · transverse translation fixed</option><option value="clamp">Clamp · translation and rotation fixed</option><option value="spring">Bilateral transverse spring</option></select></label>
   {row.condition==="spring"&&<label>Stiffness (N/m)<input aria-label={"Modal restraint "+(i+1)+" stiffness N/m"} inputMode="decimal" value={row.stiffness} onChange={e=>rowChange(i,{stiffness:e.target.value})}/></label>}
   </div>
   {row.source!=="manual"&&rows.filter(r=>r.rowId===row.source).map(r=><p key={r.rowId} data-modal-source-gap={r.gap.state}>Source row {r.rowIndex+1} · {r.sourceKind} · gap {quantityLabel(r.gap,"gap")} · stiffness {quantityLabel(r.stiffness,"stiffness")}. Source clearance or null does not establish operating engagement; document the assumed equivalent restraint.</p>)}
   <label>Operating basis<textarea aria-label={"Modal restraint "+(i+1)+" basis"} value={row.basis} onChange={e=>rowChange(i,{basis:e.target.value})} placeholder="Explicit justification for restraint engagement and linear equivalence"/></label>
   <button onClick={()=>change({rows:form.rows.filter((_,j)=>i!==j)})}>Remove restraint {i+1}</button>
  </fieldset>)}
  <label><input type="checkbox" checked={form.engaged} onChange={e=>change({engaged:e.target.checked})}/> I explicitly adopt these linear equivalent bilateral operating conditions; unmodelled gap, unilateral contact, friction, preload and thermal effects are excluded.</label>
  <div className="local-actions"><button disabled={!scenario||running||fitRunning||graphicPreview} onClick={start}>Run pipe modal solver</button><button disabled={!running} onClick={()=>stop("Cancelled by operator; modal inputs retained",true)}>Cancel pipe modal worker</button></div>
  <p role="status" data-modal-status={shownState}>Modal state: {shownState}{running?" · local worker":""}{receipt?.solveMs!==undefined?" · solve "+fmt(receipt.solveMs)+" ms":""}</p>
  {progress&&<p><progress aria-label="Completed modal mesh levels" max={progress.total} value={progress.completed}/> {progress.completed} / {progress.total} mesh levels</p>}
  {receipt?.reason&&<p data-modal-reason>{receipt.reason}</p>}
  {receipt?.status==="completed"&&sol&&last&&<section className="modal-receipt" aria-label="Pipe modal receipt">
   <h4>{current?"Current":"Stale / historical"} modal evidence · {receipt.solverRevision}</h4>
   <p>Run {receipt.runId} · geometry revision {receipt.scenario.geometryRevision} · scenario revision {receipt.scenario.scenarioRevision}</p>
   <p>First frequency: <strong data-modal-hz={sol.modeHz}>{fmt(sol.modeHz)} Hz</strong> · {receipt.scenario.massBasis.kind} · total distributed mass {fmt(sol.mass.totalKgM)} kg/m (metal {fmt(sol.mass.metalKgM)}, fluid {fmt(sol.mass.fluidKgM)})</p>
   <p>Max normalized free-DOF residual {sol.residual.toExponential(4)} (limit {RESIDUAL_LIMIT}) · max mesh change {(100*sol.convergence).toFixed(5)}% (limit 1%)</p>
   <table className="modal-table"><thead><tr><th>Elements</th><th>Free DOFs</th><th>Hz</th><th>Residual</th></tr></thead><tbody>{sol.mesh.map(m=><tr key={m.elements}><td>{m.elements}</td><td>{m.freeDofs}</td><td>{fmt(m.modeHz)}</td><td>{m.residual.toExponential(3)}</td></tr>)}</tbody></table>
   <svg className="modal-shape" viewBox="0 0 600 140" role="img" aria-label="Normalized first bending mode shape"><line x1="20" y1="70" x2="580" y2="70" stroke="#64748b" strokeDasharray="4 5"/><polyline fill="none" stroke="#67e8f9" strokeWidth="2.6" points={last.nodesM.map((x,i)=>[20+560*x/receipt.scenario.span.lengthM,70-50*last.normalizedDisplacement[i]].join(",")).join(" ")}/>{receipt.scenario.restraintsSI.map(r=><circle key={r.id} cx={20+560*r.stationM/receipt.scenario.span.lengthM} cy="70" r="4" fill="#facc15"/>)}<text x="20" y="132" fill="#cbd5e1">0 m</text><text x="580" y="132" fill="#cbd5e1" textAnchor="end">{fmt(receipt.scenario.span.lengthM)} m</text></svg>
   <p>Displacement scaled by maximum absolute value; not physical vibration amplitude.</p>
   <ul>{sol.warnings.map(w=><li key={w}>{w}</li>)}</ul>
   <p>FIT correlation keeps its existing eligibility/band rules. Measured/manual frequency stays separate. {applied?"The model frequency is currently adopted for FIT.":"The model frequency is not applied."}</p>
   <label><input type="checkbox" disabled={!current||applied||fitRunning||graphicPreview} checked={applyConfirmed} onChange={e=>setApplyConfirmed(e.target.checked)}/> Adopt {fmt(sol.modeHz)} Hz from this current verified span/plane for FIT in place of, but without deleting, manual/measured frequency.</label>
   <div className="local-actions"><button disabled={!current||!applyConfirmed||applied||fitRunning||running||graphicPreview} onClick={()=>{onApply();setApplyConfirmed(false);}}>Apply frequency to FIT</button><button disabled={!applied} onClick={onRemove}>Remove model frequency from FIT</button><button onClick={()=>download(receipt)}>Export modal receipt JSON</button></div>
  </section>}
  {receipt&&receipt.status!=="completed"&&<button onClick={()=>download(receipt)}>Export modal receipt JSON</button>}
 </details>;
}
