import {createContext,useContext,useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {useResultHub} from './ResultHubContext';
import type {NetworkDocument,Selection} from '../workspace/networkDocument';
import type {Row,State} from '../workspace/resultInventory';
import {desktopEntityRows,desktopResultRows,selectionKey,stepSelection} from '../workspace/desktopPresentation';
export type DesktopView='model'|'operating'|'review'|'results';
const Context=createContext(false);
export const useDesktopWorkspace=()=>useContext(Context);
export const DesktopWorkspaceProvider=Context.Provider;
export function WorkspaceDisclosure({title,children,initialOpen=false}:{title:string;children:ReactNode;initialOpen?:boolean}){
 const enabled=useDesktopWorkspace();
 // Legacy mode keeps the same controls in their original document order.
 // Compact mode only changes presentation, not owner state or solver inputs.
 const [open,setOpen]=useState(initialOpen);
 return enabled?<details className="uxg-disclosure" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{title}</summary>{children}</details>:<>{children}</>;
}
export function jumpToWorkspaceAnchor(kind:'model'|'operating'|'review'){
 // Scope to the visible active workbench. Never navigate to the hidden scalar
 // calculator or a different project's similarly named field.
 const nodes=Array.from(document.querySelectorAll<HTMLElement>('[data-uxg-anchor="'+kind+'"]'));
 const el=nodes.find(x=>x.getClientRects().length>0&&!x.closest('[hidden]'));
 if(!el)return false;
 const hidden=el.closest('details:not([open])') as HTMLDetailsElement|null;
 if(hidden)hidden.open=true;
 el.scrollIntoView({block:'start'});el.focus({preventScroll:true});return true;
}
export function DesktopModeBar({view,onView,children}:{view:DesktopView;onView:(v:DesktopView)=>void;children?:ReactNode}){
 const [hint,H]=useState('');
 return <div className="uxg-mode-bar" aria-label="Desktop workspace views"><div className="uxg-segments">{(['model','operating','review','results'] as const).map(v=><button key={v} type="button" aria-pressed={view===v} onClick={()=>{onView(v);H(v==='results'||jumpToWorkspaceAnchor(v)?'':'Open the relevant case or graph first.')}}>{v[0].toUpperCase()+v.slice(1)}</button>)}</div>{children}{hint&&<span role="status">{hint}</span>}</div>;
}
export function DesktopEntityExplorer({document,selection,locked,select,annotation}:{document:NetworkDocument;selection:Selection|null;locked:boolean;select:(s:Selection)=>void;annotation?:(id:string)=>string|undefined}){
 const [query,Q]=useState(''),[kind,K]=useState(''),[page,P]=useState(0);
 const rows=useMemo(()=>desktopEntityRows(document,query,kind),[document,query,kind]),size=80,pages=Math.max(1,Math.ceil(rows.length/size)),at=Math.min(page,pages-1),active=selection?selectionKey(selection):'';
 const step=(delta:number)=>{const s=stepSelection(rows,selection,delta);if(s){select(s);const i=rows.findIndex(r=>selectionKey(r.selection)===selectionKey(s));P(Math.floor(i/size));}};
 return <aside className="uxg-explorer" aria-label="Model object explorer"><h3>Model objects</h3><label>Find ID or label<input aria-label="Find model object" value={query} onChange={e=>{Q(e.target.value);P(0)}}/></label><label>Entity type<select aria-label="Model object type" value={kind} onChange={e=>{K(e.target.value);P(0)}}><option value="">All</option><option value="node">Nodes</option><option value="edge">Reaches</option><option value="attachment">Attachments</option></select></label><div className="uxg-explorer-nav"><button disabled={locked||!rows.length} onClick={()=>step(-1)}>Previous</button><button disabled={locked||!rows.length} onClick={()=>step(1)}>Next</button></div><p>{rows.length} matching · {document.nodes.length} nodes / {document.edges.length} reaches / {document.attachments.length} attachments</p>
 <div className="uxg-entity-list" role="list" aria-label="Matching model objects">{rows.slice(at*size,(at+1)*size).map(r=><div role="listitem" key={selectionKey(r.selection)}><button disabled={locked} aria-pressed={active===selectionKey(r.selection)} onClick={()=>select(r.selection)} title={r.label}><strong>{r.selection.id}</strong><small>{r.kind} · {r.label}</small>{annotation?.(r.selection.id)&&<small>{annotation(r.selection.id)}</small>}</button></div>)}</div>
 {pages>1&&<div className="uxg-explorer-nav"><button disabled={at===0} onClick={()=>P(at-1)}>Prev page</button><span>{at+1}/{pages}</span><button disabled={at===pages-1} onClick={()=>P(at+1)}>Next page</button></div>}</aside>;
}
function display(v:unknown){return v===null||v===undefined?'Not assessed':typeof v==='object'?JSON.stringify(v):String(v)}
export function DesktopResultDock({family,open,onOpen,openFull}:{family:string;open:boolean;onOpen:(x:boolean)=>void;openFull?:()=>void}){
 const {bundles,graphFocus,go}=useResultHub(),[state,S]=useState<State|''>(''),[q,Q]=useState(''),[selected,K]=useState(''),[trace,T]=useState(false);
 const all=useMemo(()=>desktopResultRows(bundles,family,'',''),[bundles,family]),visible=useMemo(()=>desktopResultRows(bundles,family,state,q),[bundles,family,state,q]),a=all.find(r=>r.key===selected)??all.find(r=>graphFocus?.documentId===r.documentId&&graphFocus.family===r.family&&graphFocus.selection.id===r.selection?.id&&graphFocus.selection.kind===r.selection?.kind);
 const lastFocus=useRef("");
 useEffect(()=>{const key=graphFocus?JSON.stringify([graphFocus.family,graphFocus.documentId,graphFocus.selection.kind,graphFocus.selection.id]):"";if(!key||key===lastFocus.current)return;lastFocus.current=key;const matches=all.filter(r=>r.family===graphFocus?.family&&r.documentId===graphFocus.documentId&&r.selection?.kind===graphFocus.selection.kind&&r.selection.id===graphFocus.selection.id);if(matches.length)K(current=>matches.some(r=>r.key===current)?current:(matches.find(r=>r.status==="CURRENT")??matches[0]!).key)},[all,graphFocus]);
 const counts=all.reduce<Record<string,number>>((p,r)=>(p[r.status]=(p[r.status]||0)+1,p),{});
 function inspect(r:Row){K(r.key);go(r)}
 return <section className={'uxg-dock'+(open?' uxg-dock-open':'')} aria-label="Model-linked results tray"><div className="uxg-dock-head"><button aria-expanded={open} onClick={()=>onOpen(!open)}>{open?'Collapse':'Open'} results / issues</button><span>{family} · {all.length} live or historical row(s)</span>{Object.entries(counts).map(([k,n])=><span key={k} className="uxg-status" data-state={k}>{k} {n}</span>)}{openFull&&<button onClick={openFull}>Full evidence & exports</button>}</div>
 {open&&<div className="uxg-dock-body"><div><div className="uxg-filter"><label>Status<select aria-label="Dock result status" value={state} onChange={e=>S(e.target.value as State|'')}><option value="">All</option>{(['CURRENT','STALE','READY','UNASSESSED','INVALID','RUNNING','INACTIVE'] as const).map(x=><option key={x}>{x}</option>)}</select></label><label>Find result<input value={q} aria-label="Dock result search" onChange={e=>Q(e.target.value)}/></label></div><div className="uxg-dock-table"><table aria-label="Model-linked result rows"><thead><tr><th>Object / case</th><th>Method</th><th>Status · receipt</th><th>Action</th></tr></thead><tbody>{visible.map(r=><tr key={r.key} aria-selected={a?.key===r.key}><td><button onClick={()=>K(r.key)}>{r.objectId} · {r.caseId}</button></td><td>{r.method}</td><td><span className="uxg-status" data-state={r.status}>{r.status}</span> · {r.receiptStatus}</td><td><button disabled={!r.attached} onClick={()=>inspect(r)}>Inspect object</button></td></tr>)}</tbody></table>{!visible.length&&<p>No matching receipts. This is not a pass.</p>}</div></div>
 <div className="uxg-dock-detail">{a?<><h3>{a.objectId} · {a.method}</h3><p>{a.status} · {a.scope}</p><p>{a.reason}</p><dl>{a.quantities.map((r,i)=><div key={r.key+i}><dt>{r.key}</dt><dd>{display(r.value)} {r.unit??''}</dd></div>)}</dl>{a.warnings.map((w,i)=><p key={i}>{w}</p>)}<button aria-expanded={trace} onClick={()=>T(!trace)}>Exact receipt trace</button>{trace&&<pre>{JSON.stringify({key:a.key,inputSha256:a.inputSha256,inputs:a.inputs,receipt:a.raw},null,2)}</pre>}</>:<p>Select a receipt to inspect. Missing data is not assessed.</p>}</div></div>}</section>;
}
