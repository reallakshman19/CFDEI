import {thermowellLabel} from "../engineering/thermowellMethod";
import type {LocalProject} from "../engineering/project";
import {assessmentPresentation} from "../engineering/casePresentation";
import {primaryResult,resultLabel} from "../engineering/guidedCase";
import {frequencyBasis} from "../engineering/workbenchPresentation";

const fmt=(v:unknown)=>typeof v==="number"?Number(v.toPrecision(7)).toString():v===undefined||v===null||v==="UNASSESSED"?"Not assessed":String(v);

export function CaseProvenance({p,showInputBasis=true}:{p:LocalProject;showInputBasis?:boolean}){
 const c=p.case_context,g=c?.geometry,b=p.geometry_binding;
 // Show lineage even if the active binding was removed; never call it current.
 const active=!!b&&!b.stale&&g?.sourceSha256===b.span.sourceSha256&&g.segmentId===b.span.segmentId&&g.revision===b.span.geometryRevision;
 return <div className="case-provenance" aria-label="Case identity and input provenance">
  <p><strong data-case-identity>{c?.id??"Unassigned case"}</strong>{c?.name&&<> · {c.name}</>} · <strong>Screening / bounded diagnostic only; not engineering qualified.</strong></p>
  <dl>
   {showInputBasis&&<><dt>Input basis</dt><dd>{p.input_origin??"Manual / imported draft"}</dd></>}
   <dt>Input source (declared text)</dt><dd>{String(p.inputs.source??"Not supplied")||"Not supplied"}</dd>
   <dt>Reference lineage</dt><dd data-reference-lineage>{c?.reference?c.reference.kind+" · "+c.reference.id:"None recorded"}{p.benchmark?" · active reference comparison":" · no active reference comparison"}</dd>
   <dt>Geometry basis</dt><dd data-geometry-provenance>{b?(b.stale?"Stale UXML binding; reapply or explicitly use scalars":"Applied UXML span")+" · "+(active&&g?.sourceFile?g.sourceFile+" · ":"")+b.span.segmentId+" · revision "+b.span.geometryRevision: "Entered scalars / method inputs"}
   {g&&(!b||!active)&&<><br/>Historical geometry: {g.sourceFile??"Source file not named"} · {g.segmentId} · revision {g.revision} (not active)</>}
   {b&&<><br/>Source SHA-256: <code>{b.span.sourceSha256}</code></>}</dd>
  </dl>
 </div>;
}
export function CaseDecision({p,compact=false}:{p:LocalProject;compact?:boolean}){
 const a=assessmentPresentation(p.method,p.result);
 const values=p.result?.values??{};
 const metrics=primaryResult[p.method].filter(k=>k!=="band"&&k!==a.lof_metric&&values[k]!==undefined).slice(0,compact?1:2);
 const band=typeof values.band==="string"&&values.band!=="UNASSESSED"?values.band:null;
 return <div className="case-decision" data-case-decision={a.current_result?"current":"no-current"}>
  <strong>{a.current_result?"Current result":"No current result"}</strong>
  <span data-case-lof>{a.lof===null?"LOF not assessed":(band?band.replace(/_/g," ")+" · ":"")+"Unqualified source-arithmetic LOF "+fmt(a.lof)}</span>
  {a.current_result&&metrics.map(k=><span key={k}>{frequencyBasis(p.method,k)?frequencyBasis(p.method,k)+" (Hz)":resultLabel(k)}: {fmt(values[k])}</span>)}
  {a.current_result&&p.method==="FIT"&&<span>Unqualified standard LOF {fmt(values.standard_lof)} · unqualified advanced LOF {fmt(values.advanced_lof)}</span>}
  {a.current_result&&thermowellLabel(p.method)&&<span data-tw-method>{thermowellLabel(p.method)}</span>}
  <span className="case-limitation">Screening / bounded diagnostic only</span>
 </div>;
}
