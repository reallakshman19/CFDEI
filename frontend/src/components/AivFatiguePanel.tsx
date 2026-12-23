import {useEffect,useLayoutEffect,useRef,useState} from "react";
import {keptNote,saveSlot,slotDraft,useDraftEditor} from "../workspace/draftRegistry";
import {fatigueRows} from "../workspace/graphResultAdapters";
import {useInventoryBundle} from "./ResultHubContext";
import {FATIGUE_WARNINGS,calculateFatigue,fatigueCsv,fatiguePlanMatches,fatigueReceiptCurrent,newFatiguePlan,parseFatiguePlan,reviseFatiguePlan,type Connection,type FatiguePlan,type FatigueReceipt,type FatigueRow,type Material} from "../workspace/aivFatigue";
import type {PointReceipt} from "../workspace/aivPointCandidate";
import type {FlareDocument,FlareReceipt} from "../workspace/flareNetwork";
const err=(e:unknown)=>e instanceof Error?e.message:String(e),fmt=(n:number|null|undefined,d=4)=>n===null||n===undefined?"—":Number(n.toPrecision(d)).toString();
const connections:Record<Connection,string>={unreviewed:"Choose connection type",weldolet:"Weldolet-type fitting","other-branch":"Other branch connection (tee, sweepolet, stub-in)"};
const materials:Record<Material,string>={unreviewed:"Choose main line material",duplex:"Duplex stainless steel","not-duplex":"Not duplex"};
function send(name:string,content:string,type="application/json"){const u=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),0);}
function RowEditor({row,disabled,onApply}:{row:FatigueRow;disabled:boolean;onApply:(r:FatigueRow)=>void}){
 const [d,setD]=useState(row),change=(patch:Partial<FatigueRow>)=>setD(x=>({...x,...patch,reviewed:false}));
 const text=(label:string,key:"mainOdMm"|"mainWallMm"|"branchOdMm"|"basis"|"revision",mode?:"decimal")=><label>{label[0].toUpperCase()+label.slice(1)}<input aria-label={"Fatigue "+label} inputMode={mode} value={d[key]} onChange={e=>change({[key]:e.target.value})}/></label>;
 return <fieldset disabled={disabled} className="v3-fields v4-fields"><legend>Connection at {row.pointId}</legend>
  <label>Connection type<select aria-label="Fatigue connection type" value={d.connection} onChange={e=>change({connection:e.target.value as Connection})}>{Object.entries(connections).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  <label>Main line material<select aria-label="Fatigue main material" value={d.material} onChange={e=>change({material:e.target.value as Material})}>{Object.entries(materials).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
  {text("main OD (mm)","mainOdMm","decimal")}{text("main wall (mm)","mainWallMm","decimal")}{text("branch OD (mm)","branchOdMm","decimal")}{text("basis (drawing, line class, corrosion allowance)","basis")}{text("revision","revision")}
  <label><input type="checkbox" aria-label="Review fatigue connection" checked={d.reviewed} onChange={e=>setD(x=>({...x,reviewed:e.target.checked}))}/> I have checked these dimensions, the connection type and the material</label>
  <button disabled={JSON.stringify(d)===JSON.stringify(row)} onClick={()=>onApply(d)}>Apply connection</button></fieldset>;
}
export default function AivFatiguePanel({doc,caseId,source,point,pointCurrent,locked,onLof}:{doc:FlareDocument;caseId:string;source:FlareReceipt|null;point:PointReceipt|null;pointCurrent:boolean;locked:boolean;onLof:(x:Record<string,string>)=>void}){
 const [plan,setPlan]=useState<FatiguePlan>(()=>newFatiguePlan(doc)),[receipt,setReceipt]=useState<FatigueReceipt|null>(null),[selected,setSelected]=useState(""),[replacement,setReplacement]=useState<FatiguePlan|null>(null),[running,setRunning]=useState(false),[error,setError]=useState(""),[message,setMessage]=useState("");
 const matches=fatiguePlanMatches(doc,plan),current=fatigueReceiptCurrent(doc,plan,point,pointCurrent,receipt),row=plan.rows.find(x=>x.pointId===selected)??plan.rows[0],block=locked||running||!!replacement||!matches;
 const generation=useRef(0),latest=useRef({doc,plan,point,pointCurrent});latest.current={doc,plan,point,pointCurrent};
 useEffect(()=>()=>{generation.current++;},[]);
 useLayoutEffect(()=>{onLof(current&&receipt?Object.fromEntries(receipt.points.map(p=>[p.pointId,p.lof===null?"LOF not assessed":"LOF "+fmt(p.lof,3)])):{});},[current,receipt,onLof]);
 useDraftEditor("AIV_FATIGUE",{current:()=>JSON.stringify(plan),propose:j=>{const p=parseFatiguePlan(j,true);if(!fatiguePlanMatches(doc,p))throw Error("These connections belong to a different flare network. Open that network first.");setReplacement(p);setError("");},blocked:()=>locked||running||replacement?"Finish the open edit or run in the AIV fatigue step first.":null});
 const guard=(f:()=>void)=>{try{f();setError("");}catch(e){setError(err(e));}};
 const propose=(text:string)=>{const p=parseFatiguePlan(text,true);if(!fatiguePlanMatches(doc,p))throw Error("These connections belong to a different flare network or point list");setReplacement(p);};
 const revise=(patch:Parameters<typeof reviseFatiguePlan>[1])=>guard(()=>setPlan(p=>reviseFatiguePlan(p,patch)));
 async function run(){if(block||!source||!point||!pointCurrent)return;const token=++generation.current;setRunning(true);setError("");
  try{const r=await calculateFatigue(doc,source,point,plan),l=latest.current;if(generation.current!==token||!fatigueReceiptCurrent(l.doc,l.plan,l.point,l.pointCurrent,r))return;setReceipt(r);setMessage("Fatigue screening complete. Points without a complete review stay unassessed.");}
  catch(e){setError(err(e));}finally{if(generation.current===token)setRunning(false);}}
 useInventoryBundle(fatigueRows(doc,caseId,plan,receipt,current&&!locked,running,error));
 return <section className="v3-point-panel v4-fatigue" aria-label="AIV fatigue screening" data-v4-fatigue>
  <h3>Fatigue LOF at branch connections · EI 2008 T2.7</h3>
  <p className="v3-authority">Screening only, not design approval. Uses the point sound power above. Refuses main lines over 24 in or with D/T of 96 or more.</p>
  <details><summary>Method and limits</summary><p>Below 155 dB the LOF is 0.29. Otherwise the fatigue life comes from the T2.7 curve for the main line D/T, then is reduced for branch size, weldolet-type fittings and duplex material. LOF is −0.1303 ln(N) + 3.1, held between 0 and 1, and reported as 0.29 when below 0.5. Checked against EI example D.2.3: same final LOF 0.29. Its published branch-size factor is 1.2133; the equation gives 1.2110 and is used as written.</p><ul>{FATIGUE_WARNINGS.map(w=><li key={w}>{w}</li>)}</ul></details>
  {!matches&&<p role="status">The network or its points changed. <button disabled={locked||running||!!replacement} onClick={()=>guard(()=>{setPlan(newFatiguePlan(doc,plan));setSelected("");})}>Update connection list</button> Matching dimensions are kept; reviews must be repeated.</p>}
  {replacement&&<div className="v0-preview" role="alert"><p>Replace the current connection data? Reviews are cleared and no result is adopted.</p><button onClick={()=>{setPlan(replacement);setReplacement(null);setReceipt(null);setSelected("");setMessage("Connection data replaced. Review each connection again.");}}>Confirm fatigue plan replacement</button><button onClick={()=>setReplacement(null)}>Cancel fatigue plan replacement</button></div>}
  <div className="local-actions"><button disabled={block} onClick={()=>guard(()=>setMessage("Connection data saved in this browser, no result."+keptNote(saveSlot("AIV_FATIGUE",JSON.stringify(plan)))))}>Save fatigue plan</button><button disabled={block} onClick={()=>guard(()=>{const raw=slotDraft("AIV_FATIGUE");if(!raw)throw Error("No saved fatigue plan");propose(raw);})}>Restore fatigue plan</button>
   <label>Import fatigue plan JSON<input aria-label="Import fatigue plan" type="file" accept=".json,application/json" disabled={block} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void f.text().then(t=>guard(()=>propose(t)));}}/></label><button disabled={running} onClick={()=>send("cfdei-aiv-fatigue-plan.json",JSON.stringify(plan,null,2))}>Export fatigue plan JSON</button></div>
  {!row?<p>Add an assessment point to the flare network for each branch connection.</p>:<>
   <label>Connection<select aria-label="Select fatigue connection" disabled={block} value={row.pointId} onChange={e=>setSelected(e.target.value)}>{plan.rows.map(x=><option key={x.pointId} value={x.pointId}>{x.pointId} · {x.reviewed?"reviewed":"pending"}</option>)}</select></label>
   <RowEditor key={JSON.stringify(row)} row={row} disabled={block} onApply={v=>revise({rows:plan.rows.map(x=>x.pointId===v.pointId?v:x)})}/>
   <label><input type="checkbox" aria-label="Confirm every branch connection is declared" disabled={block} checked={plan.allConnectionsDeclared} onChange={e=>revise({allConnectionsDeclared:e.target.checked})}/> Every branch connection up to the first major vessel, or until sound power is below 155 dB, is listed here</label>
   <label><input type="checkbox" aria-label="Acknowledge fatigue screening only" disabled={block} checked={plan.acknowledged} onChange={e=>revise({acknowledged:e.target.checked})}/> I understand this is a screening result, not design approval</label></>}
  {!pointCurrent&&<p role="status">Calculate the current point sound power above first.</p>}
  <div className="local-actions"><button disabled={block||!row||!source||!pointCurrent||!plan.acknowledged} onClick={()=>void run()}>Calculate fatigue LOF</button><button disabled={!current||locked||running} onClick={()=>send("cfdei-aiv-fatigue-receipt.json",JSON.stringify(receipt,null,2))}>Export fatigue receipt JSON</button><button disabled={!current||locked||running} onClick={()=>send("cfdei-aiv-fatigue.csv",fatigueCsv(receipt!),"text/csv")}>Export fatigue CSV</button></div>
  {error&&<p role="alert">{error}</p>}{message&&<p role="status">{message}</p>}
  {receipt&&<div data-v4-receipt-current={current?"yes":"no"}><p>{current?"Current screening result":"Out of date: inputs changed since this calculation. Export is disabled."} · case {receipt.caseId} · highest LOF <strong data-v4-highest={receipt.highestLof??""}>{receipt.highestLof===null?"not reported":fmt(receipt.highestLof,3)}</strong> ({receipt.highestReason})</p>
   <div className="v3-table"><table aria-label="AIV fatigue results"><thead><tr><th>Connection</th><th>LOF</th><th>Point PWL dB</th><th>Main D/T</th><th>Fatigue life log₁₀N</th><th>Branch / weldolet / duplex factors</th><th>State / reason</th></tr></thead><tbody>{receipt.points.map(p=><tr key={p.pointId} data-v4-point={p.pointId} data-v4-lof={p.lof??""}><th>{p.pointId}</th><td>{p.lof===null?"Not assessed":<><strong>{fmt(p.lof,3)}</strong> {p.result!.band.replace("_"," ").toLowerCase()}</>}</td><td>{fmt(p.pointPwlDb,6)}</td><td>{fmt(p.result?.dOverT)}</td><td>{p.result?.chain?fmt(p.result.chain.log10N)+" → "+fmt(p.result.chain.finalLog10N):"—"}</td><td>{p.result?.chain?[p.result.chain.flm1,p.result.chain.flm2,p.result.chain.flm3].map(x=>fmt(x)).join(" / "):"—"}</td><td>{p.reason}</td></tr>)}</tbody></table></div></div>}
 </section>;
}
