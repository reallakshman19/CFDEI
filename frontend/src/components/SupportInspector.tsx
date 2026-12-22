import {useEffect,useMemo,useState} from "react";
import type {GeometryDraft,SupportRecord} from "../engineering/uxml/model";
import {sourceSupportRows,quantityLabel,reviewEngineeringChoice,type EngineeringReview,type EngineeringChoice} from "../engineering/geometry/supportMapping";
const fmt=(n:number)=>String(Number(n.toFixed(6)));
const vector=(v:{x:number;y:number;z:number})=>`(${fmt(v.x)}, ${fmt(v.y)}, ${fmt(v.z)})`;
function download(value:unknown){const blob=new Blob([JSON.stringify(value,null,2)],{type:"application/json"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="cfdei-restraint-review.json";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function quantityInput(s:string):number|null|undefined{const v=s.trim();if(!v)return undefined;if(v==="null")return null;const n=Number(v);if(!Number.isFinite(n)||n<0)throw Error("Use a nonnegative numeric quantity, null or blank");return n;}
export function SupportInspector({draft,support,rowId,onSelectRow,onEditQuantities,allowReview=true}:{draft:GeometryDraft;support:SupportRecord;rowId?:string;onSelectRow:(id:string)=>void;onEditQuantities?:(rowIndex:number,gap:number|null|undefined,stiffness:number|null|undefined)=>void;allowReview?:boolean}){
 const rows=useMemo(()=>sourceSupportRows(draft,support),[draft,support]),row=rows.find(x=>x.rowId===rowId)??rows[0];
 const rate=row.springRate.newtonsPerMetre??row.stiffness.newtonsPerMetre;
 const [plane,setPlane]=useState(["","",""]),[condition,setCondition]=useState<EngineeringChoice["condition"]|"">(""),[stiffness,setStiffness]=useState(""),[basis,setBasis]=useState(""),[engaged,setEngaged]=useState(false),[receipt,setReview]=useState<{key:string;value:EngineeringReview}|null>(null),[err,setErr]=useState("");
 // Gate receipt visibility in the same render as a source/review change.
 // Post-render cleanup alone permits a stale receipt to be exported for one frame.
 const decisionKey=JSON.stringify([draft.id,draft.revision,draft.source.sha256,row.rowId,plane,condition,stiffness,basis,engaged]);
 const review=receipt?.key===decisionKey?receipt.value:null;
 const [editGap,setEditGap]=useState(""),[editStiffness,setEditStiffness]=useState(""),[replaceConfirmed,setReplaceConfirmed]=useState(false);
 useEffect(()=>{setPlane(["","",""]);setCondition("");setStiffness("");setBasis("");setEngaged(false);setReview(null);setErr("");setReplaceConfirmed(false);
   setEditGap(row.gap.state==="null"?"null":row.gap.mm!==undefined?String(row.gap.mm):"");
   setEditStiffness(row.stiffness.state==="null"?"null":row.stiffness.newtonsPerMetre!==undefined?String(row.stiffness.newtonsPerMetre/1000):"");
 },[draft.id,draft.revision,row.rowId]);
 // A change to the explicit decision invalidates the prior review. Projection
 // and view settings are not present here and do not invalidate it.
 useEffect(()=>{setReview(null);setErr("");},[plane,condition,stiffness,basis,engaged]);
 function create(){
   try{if(!condition||plane.some(v=>!v.trim()||!Number.isFinite(Number(v)))||!engaged)throw Error("Choose a condition, direction, and explicitly approve the operating equivalence");
    const k=condition==="bilateral-spring"?(stiffness.trim()?Number(stiffness):NaN):undefined;
    const value=reviewEngineeringChoice(row,{geometryId:draft.id,geometryRevision:draft.revision,rowId:row.rowId,transverse:{x:Number(plane[0]),y:Number(plane[1]),z:Number(plane[2])},condition,stiffnessNPerM:k,engagement:"approved-equivalent-bilateral",basis});
    setReview({key:decisionKey,value});setErr("");
   }catch(e){setReview(null);setErr(e instanceof Error?e.message:String(e));}
 }
 function saveQuantities(){
   try{if(!replaceConfirmed)throw Error("Explicitly confirm a draft override");const g=quantityInput(editGap),k=quantityInput(editStiffness);onEditQuantities?.(row.rowIndex,g,k);setReplaceConfirmed(false);setErr("");}catch(e){setErr(String(e));}
 }
 return <section className="support-inspector" aria-label="Selected support source and engineering review">
  <h4>Support source / graphic mapping</h4>
  <p className="uxml-break"><strong>{support.kind} · {support.id.length<=28?support.id:`Support ${draft.supports.indexOf(support)+1}`}</strong> · {rows.length} source restraint row{rows.length===1?"":"s"}</p>
  <div className="restraint-row-summary">
   <table aria-label="All source restraint rows"><thead><tr><th>Source row / axis</th><th>Gap</th><th>Stiffness / rate</th><th>Review basis</th></tr></thead><tbody>
    {rows.map(r=><tr key={r.rowId} data-source-restraint-row={r.rowId} data-selected-row={r.rowId===row.rowId?"yes":"no"}>
     <th scope="row"><button type="button" aria-pressed={r.rowId===row.rowId} onClick={()=>onSelectRow(r.rowId)}>{r.rowIndex===0?"Primary":"Additional "+r.rowIndex} · {r.sourceKind}<br/>{r.rawAxis??"Axis not stated"}</button></th>
     <td data-row-clearance={r.gap.state}>{quantityLabel(r.gap,"gap")}</td>
     <td>{quantityLabel(r.stiffness,"stiffness")}{!["absent","null"].includes(r.springRate.state)&&<><br/>Rate: {quantityLabel(r.springRate,"stiffness")}</>}</td>
     <td>{draft.changes.some(c=>c.startsWith("Explicit support quantity override "+r.supportId+" row "+r.rowIndex+";"))?"Explicit draft quantity override":draft.revision===0?"Original source row":"Current geometry draft row"}<br/>{r.host&&r.sourceDirectionQualified?"Source review possible":"Source host / direction unresolved"}<br/><strong>Engagement not inferred</strong></td>
    </tr>)}
   </tbody></table>
   <p>Both primary and additional records remain distinct. Selecting a row opens its details; no row is automatically a structural boundary condition.</p>
  </div>
  <label>Source restraint row<select aria-label="Source restraint row" value={row.rowId} onChange={e=>onSelectRow(e.target.value)}>{rows.map(r=><option key={r.rowId} value={r.rowId}>{r.rowIndex===0?"Primary":`Additional ${r.rowIndex}`} · {r.sourceKind} · {r.rawAxis??"no axis"}</option>)}</select></label>
  <dl className="support-data">
   <dt>Graphic family</dt><dd>{row.family}</dd>
   <dt>Host / station</dt><dd data-support-host-state={row.host?"accepted":"unresolved"}>{row.host?<>{draft.segments.some(s=>s.id===row.host!.segmentId)?`Host segment ${draft.segments.findIndex(s=>s.id===row.host!.segmentId)+1}`:"Host identifier in provenance"}<br/>{fmt(row.host.stationMm)} mm from EP1 ({row.host.evidence}) · OD {fmt(row.host.odMm)} mm<br/>Source centerline point {vector(row.host.pointMm)} mm</>:row.hostReason}</dd>
   <dt>Raw source axis</dt><dd>{row.frame||"unstated"} · {row.rawAxis??"not stated"} · {row.unilateral===undefined?"engagement not declared":row.unilateral?"one-way":"two-way source"}</dd>
   <dt>Reaction direction</dt><dd data-reaction-direction>{row.reactionDirections.length?row.reactionDirections.map(vector).join(" / "):"No resolved reaction direction"}</dd>
   <dt>Blocked motion direction</dt><dd data-blocked-direction>{row.blockedMotionDirections.length?row.blockedMotionDirections.map(vector).join(" / "):"No one-way motion inferred"}</dd>
   <dt>Gap (current row only)</dt><dd data-gap-state={row.gap.state}>{quantityLabel(row.gap,"gap")}; {row.gap.mm===undefined?"physical clearance unestablished":"stated physical clearance"}</dd>
   <dt>Stiffness (current row only)</dt><dd data-stiffness-state={row.stiffness.state}>{quantityLabel(row.stiffness,"stiffness")}</dd>
   {(row.family==="SPRING_CAN"||row.family==="SPRING_HANGER"||!["absent","null"].includes(row.springRate.state))&&<><dt>Spring rate (separate field)</dt><dd data-spring-rate-state={row.springRate.state}>{quantityLabel(row.springRate,"stiffness")}</dd></>}
   <dt>Source direction basis</dt><dd>{row.sourceDirectionReason}</dd>
   <dt>Provenance</dt><dd>{draft.source.fileName} · geometry revision {draft.revision}; original bytes and raw restraint retained.<details className="inspector-provenance"><summary>Full support, source row and host identifiers</summary><p>Support: {support.id}</p><p>Source row: {row.rowId}</p>{row.host&&<p>Host: {row.host.segmentId}</p>}<p>Source SHA-256: {draft.source.sha256}</p></details></dd>
  </dl>
  {!!row.warnings.length&&<ul className="support-warnings">{row.warnings.map((w,i)=><li key={i}>{w}</li>)}</ul>}
  {onEditQuantities&&<details data-support-quantity-override><summary>Override physical gap / stiffness in this draft</summary><p>Canonical units only. Blank = absent, null = explicit source null, 0 = actual zero. This does not establish engagement.</p>
   <div className="uxml-vector"><label>Draft gap (mm)<input aria-label="Draft support gap mm" value={editGap} onChange={e=>{setEditGap(e.target.value);setReplaceConfirmed(false);}}/></label><label>Draft stiffness (N/mm)<input aria-label="Draft support stiffness N/mm" value={editStiffness} onChange={e=>{setEditStiffness(e.target.value);setReplaceConfirmed(false);}}/></label></div>
   <label><input type="checkbox" checked={replaceConfirmed} onChange={e=>setReplaceConfirmed(e.target.checked)}/> Explicitly replace this row's draft quantities; original file stays unchanged.</label>
   <button disabled={!replaceConfirmed} onClick={saveQuantities}>Preview support quantity override</button>
  </details>}
  {allowReview&&<details className="support-engineering"><summary>Explicit engineering restraint review (P4 input only)</summary>
   <p>Review one equivalent bilateral operating restraint. A graphic is not a boundary condition; no frequency is calculated and no solver is modified.</p>
   {!row.host||!row.sourceDirectionQualified?<p data-mapping-blocked>Source host or direction unresolved; engineering review unavailable.</p>:<>
    <p>Choose a transverse displacement direction orthogonal to the accepted host tangent {vector(row.host.tangent)}. A perpendicular/out-of-plane source guide cannot restrain the selected plane.</p>
    <div className="local-actions">{row.sourceAxisCandidates.map((v,i)=><button key={i} onClick={()=>setPlane([String(v.x),String(v.y),String(v.z)])}>Choose source axis {i+1} {vector(v)}</button>)}</div>
    <div className="uxml-vector">{["X","Y","Z"].map((k,i)=><label key={k}>Transverse {k}<input aria-label={"Transverse "+k} value={plane[i]} onChange={e=>setPlane(plane.map((v,j)=>i===j?e.target.value:v))}/></label>)}</div>
    <label>Equivalent restraint condition<select aria-label="Equivalent restraint condition" value={condition} onChange={e=>setCondition(e.target.value as EngineeringChoice["condition"])}><option value="">Choose explicitly</option><option value="pinned-translation">Fixed transverse translation</option><option value="clamped">Fixed translation and rotation (anchor review)</option><option value="bilateral-spring">Equivalent bilateral transverse spring</option></select></label>
    {condition==="bilateral-spring"&&<label>Equivalent stiffness (N/m)<input aria-label="Equivalent stiffness N/m" value={stiffness} onChange={e=>setStiffness(e.target.value)}/>{rate!==undefined&&<button onClick={()=>setStiffness(String(rate))}>Use explicitly stated source rate</button>}</label>}
    <label>Basis for equivalent operating condition<textarea aria-label="Basis for equivalent operating condition" value={basis} onChange={e=>setBasis(e.target.value)} placeholder="Evidence for engagement / linearization and omitted nonlinear effects"/></label>
    <label><input type="checkbox" checked={engaged} onChange={e=>setEngaged(e.target.checked)}/> I explicitly adopt an equivalent bilateral operating model; no glyph, physical gap, unilateral contact, preload or friction is solved.</label>
    <button disabled={!engaged||!condition||!basis.trim()||plane.some(v=>!v.trim())} onClick={create}>Review equivalent restraint</button>
    {review&&<div data-engineering-review={review.state} className="engineering-receipt"><strong>Explicit review only · {review.state}</strong><p>Host {review.hostId} · station {fmt(review.stationM)} m · transverse {vector(review.transverse)} · condition {review.condition}{review.stiffnessNPerM!==undefined?` · ${review.stiffnessNPerM} N/m`:""}</p><p>Geometry revision {review.geometryRevision}; not an active solver condition.</p><button onClick={()=>download({review,source:row})}>Export restraint review JSON</button></div>}
   </>}
  </details>}
  {err&&<p role="alert" data-support-review-error>{err}</p>}
 </section>;
}
