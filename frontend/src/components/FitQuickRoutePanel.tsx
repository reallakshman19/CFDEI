import {useState} from "react";
import {blankQuickFit,blankQuickSupport,fitQuickLengths,createQuickFitRoute,type QuickFitRoute} from "../workspace/fitQuickRoute";
import {prepareFitNetwork,type NetworkModalDraft} from "../workspace/fitNetworkCandidate";
export default function FitQuickRoutePanel({locked,onPropose}:{locked:boolean;onPropose:(d:NetworkModalDraft)=>void}){
 const [form,F]=useState(blankQuickFit),[error,E]=useState(""),[preview,P]=useState<NetworkModalDraft|null>(null);
 const update=(q:Partial<QuickFitRoute>)=>{F(f=>({...f,...q}));P(null);E("")};
 let lengths:number[]=[];try{lengths=fitQuickLengths(form.lengths)}catch{}
 const station=(i:number)=>lengths.slice(0,i).reduce((a,b)=>a+b,0);
 const supports=Array.from({length:lengths.length?lengths.length+1:0},(_,i)=>form.supports[i]??blankQuickSupport());
 const field=(label:string,k:"caseId"|"basis"|"lengths"|"od"|"wall"|"young"|"density"|"fluidDensity")=><label>{label}<input aria-label={label} value={form[k]} onChange={e=>update({[k]:e.target.value,...(k==="lengths"?{supports:[]}: {})})}/></label>;
 function propose(){try{const d=createQuickFitRoute({...form,supports},"FITNET-"+crypto.randomUUID());P(d);E("")}catch(e){E(String(e));}}
 let suitability="";if(preview)try{prepareFitNetwork({...preview,reviewed:true});suitability="Eligible within current straight-route FEA envelope after explicit review."}catch(e){suitability="Draft can be saved; solve not ready: "+String(e);}
 return <details className="engineering-receipt" data-cv03-quick><summary>Build a straight modal route from scratch</summary><p>Only explicit uniform-section, local straight geometry. Creates editable graph nodes, lengths and supports; no plant coordinates, restraint engagement or material defaults inferred. Use the reviewed UXML route for real plant coordinates.</p>
 <fieldset className="v2-source-fields" disabled={locked}>{field("Quick FIT case name","caseId")}{field("Quick FIT segment lengths m (comma separated)","lengths")}{field("Quick FIT pipe OD m","od")}{field("Quick FIT wall m","wall")}{field("Quick FIT Young modulus Pa","young")}{field("Quick FIT metal density kg/m³","density")}
 <label>Quick FIT mass basis<select aria-label="Quick FIT mass basis" value={form.mass} onChange={e=>update({mass:e.target.value as QuickFitRoute["mass"],fluidDensity:""})}><option value="">Choose explicit basis</option><option value="dry">Dry</option><option value="filled">Filled</option></select></label>
 {form.mass==="filled"&&field("Quick FIT fluid density kg/m³","fluidDensity")}{field("Quick FIT source / assumptions basis","basis")}
 <label className="v2-full"><input type="checkbox" aria-label="Accept explicit local X route Y transverse frame" checked={form.localFrameAccepted} onChange={e=>update({localFrameAccepted:e.target.checked})}/>Accept local +X route and +Y transverse model frame; no plant mapping.</label>
 {supports.map((s,i)=><div key={i}><label>Node {i} at {station(i)} m<select aria-label={"Quick FIT node "+i+" restraint"} value={s.condition} onChange={e=>update({supports:supports.map((r,j)=>j===i?{condition:e.target.value as typeof s.condition,stiffness:""}:r)})}><option value="">Choose explicit state</option><option value="free">Free</option><option value="pin">Translation pin</option><option value="clamp">Clamp</option><option value="spring">Bilateral spring</option></select></label>{s.condition==="spring"&&<label>Stiffness N/m<input aria-label={"Quick FIT node "+i+" stiffness"} value={s.stiffness} onChange={e=>update({supports:supports.map((r,j)=>j===i?{...r,stiffness:e.target.value}:r)})}/></label>}</div>)}
 </fieldset><button disabled={locked} onClick={propose}>Preview quick modal route</button>{error&&<p role="alert">{error}</p>}
 {preview&&<div className="v0-preview" role="status"><p>{preview.graph.nodes.length} nodes · {preview.graph.edges.length} declared metric segments · {preview.graph.attachments.length} explicitly selected equivalent supports. {suitability}</p><button disabled={locked} onClick={()=>{onPropose(preview);P(null)}}>Use proposed modal route</button><button onClick={()=>P(null)}>Cancel quick modal route</button></div>}
 </details>;
}
