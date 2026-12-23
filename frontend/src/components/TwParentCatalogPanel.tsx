import {useState} from "react";
import type {Catalog} from "../workspace/catalog.ts";
import type {FieldEvidence} from "../workspace/catalogEvidence.ts";
import type {FieldValues} from "../engineering/values.ts";
import {fingerprint} from "../workspace/acousticVisual.ts";
import {applyTwParent,previewTwParent,type TwCatalogMethod,type TwParentPreview} from "../workspace/twParentCatalog.ts";
export default function TwParentCatalogPanel({pack,method,values,onApply}:{pack:Catalog;method:TwCatalogMethod;values:FieldValues;onApply:(next:FieldValues,evidence:FieldEvidence[])=>void}){
 const [query,Q]=useState(""),[rowId,R]=useState(""),[reviewed,V]=useState(false),[confirm,C]=useState(false),[preview,P]=useState<TwParentPreview|null>(null),[error,E]=useState("");
 const rows=pack.tables.pipe_schedules.filter(r=>pack.eligibleSchedules.includes(r.schedule_id)),row=rows.find(r=>r.schedule_id===rowId);
 const tokens=query.trim().toLowerCase().split(/\s+/).filter(Boolean),matches=rows.filter(r=>r.schedule_id===rowId||tokens.every(t=>[r.standard_designation,r.edition,r.nps,r.schedule,r.schedule_id].join(" ").toLowerCase().includes(t)));
 const current=preview?.baseKey===fingerprint(values)&&preview.packSha256===pack.sha256?preview:null;
 const clear=()=>{P(null);C(false);E("");};
 return <details className="r14-catalog-schedule" data-v17-parent-catalog onKeyDown={e=>{if(e.key==="Escape"&&preview){e.preventDefault();e.stopPropagation();clear();}}}>
  <summary>Selected catalog · thermowell nominal parent section</summary>
  <p>{pack.id} {pack.version} · {rows.length} structurally eligible rows (source claims and rights still require review). Parent OD and wall are context only, not a verified actual bore, mounting stiffness, EI schedule category, material allowable or pressure rating.</p>
  <label>Find nominal parent pipe size / schedule<input aria-label="Find thermowell parent catalog schedule" value={query} onChange={e=>Q(e.target.value)} placeholder="NPS, schedule, standard, or record ID"/></label><span role="status">{matches.length} eligible visible rows</span>
  <label>Nominal parent schedule<select aria-label="Thermowell catalog parent schedule" value={rowId} onChange={e=>{R(e.target.value);V(false);clear();}}><option value="">Select exact size / schedule</option>{matches.map(r=><option key={r.schedule_id} value={r.schedule_id}>{r.standard_designation} {r.edition} · NPS {r.nps} · {r.schedule} · {r.schedule_id}</option>)}</select></label>
  {row&&<><p>Nominal OD {row.od_m} m, wall {row.wall_m} m; nominal bore {row.id_m} m. The existing mount and operating basis are unchanged.</p><label><input type="checkbox" checked={reviewed} onChange={e=>{V(e.target.checked);clear();}}/> I reviewed the parent catalog source, rights and applicability.</label><button disabled={!reviewed} onClick={()=>{try{P(previewTwParent(pack,method,values,rowId));C(false);E("");}catch(e){E(e instanceof Error?e.message:String(e));}}}>Preview nominal parent section</button></>}
  {current&&<section aria-label="Thermowell parent catalog preview"><table><thead><tr><th>Context field</th><th>Current (m)</th><th>Proposed (m)</th><th>Source locator</th></tr></thead><tbody>{current.evidence.map(e=><tr key={e.field}><td>{e.field}</td><td>{values[e.field]??"missing"}</td><td>{e.fieldValue}</td><td>{e.sources.map(s=>s.title+" "+s.edition+" "+s.locator).join("; ")}</td></tr>)}</tbody></table>
  <p>Only the two parent contextual dimensions and their source basis will change; thermowell profile, stiffness, mass, EI category, and mount declaration remain unchanged. Existing result must be recalculated.</p><label><input type="checkbox" checked={confirm} onChange={e=>C(e.target.checked)}/> Explicitly adopt this nominal parent context (not plant dimensions).</label><button disabled={!confirm} onClick={()=>{try{const a=applyTwParent(pack,method,values,current);onApply(a.next,a.evidence);clear();V(false);}catch(e){E(e instanceof Error?e.message:String(e));}}}>Apply nominal parent section</button> <button onClick={clear}>Cancel nominal parent preview</button></section>}
  {preview&&!current&&<p role="status">Inputs changed after preview. Prepare a new review.</p>}{error&&<p role="alert">{error}</p>}
 </details>;
}
