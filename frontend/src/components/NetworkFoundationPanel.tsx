import {useEffect,useLayoutEffect,useId,useRef,useState} from "react";
import type {KeyboardEvent,MouseEvent,PointerEvent} from "react";
import {ATTACHMENT_KINDS,NETWORK_LIMITS,NODE_KINDS,commitGraphPreview,emptyNetworkDocument,networkEngineeringKey,nextNetworkId,parseNetworkJson,pointAtStation,previewGraphEdit,projectedStation,redoGraph,selectedEntity,startGraphHistory,syntheticGraph,undoGraph} from "../workspace/networkDocument";
import type {AttachmentKind,GraphEdit,GraphPreview,NetworkAttachment,NetworkDocument,NetworkEdge,NetworkNode,NodeKind,Point,Selection} from "../workspace/networkDocument";
import {DEFAULT_CANVAS_VIEW,fitCanvasView,SvgEngineeringCanvas,svgLocalPoint,zoomCanvas} from "./SvgEngineeringCanvas";
type Tool="select"|"add"|"connect"|"move"|"attach";
const storeKey="cfdei-network-foundation-v1";
function newId(){return "NET-"+(globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+"-"+Math.random().toString(36).slice(2)).toUpperCase();}
const numberText=(x:number|null)=>x===null?"":String(x);
const explicit=(s:string,name:string)=>{if(!s.trim()||!Number.isFinite(Number(s)))throw Error(name+" requires an explicit finite value");return Number(s);};
function same(a:Selection|null,b:Selection){return a?.kind===b.kind&&a.id===b.id;}
function displaySelection(d:NetworkDocument,s:Selection|null){return s?selectedEntity(d,s):undefined;}
function download(data:string,name:string){const url=URL.createObjectURL(new Blob([data],{type:"application/json"})),a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),0);}
function edgePoint(d:NetworkDocument,e:NetworkEdge,station:number){const a=d.nodes.find(n=>n.id===e.from)!,b=d.nodes.find(n=>n.id===e.to)!;return pointAtStation(a.position,b.position,e.lengthM!,station);}
function enterKey(e:KeyboardEvent<SVGGElement>,fn:()=>void){if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();fn();}}
export default function NetworkFoundationPanel(){
 const [history,setHistory]=useState(()=>startGraphHistory(emptyNetworkDocument(newId()))),d=history.document;
 const [savedKey,setSavedKey]=useState(""),[pending,setPending]=useState<GraphPreview|null>(null),[selection,setSelection]=useState<Selection|null>(null),[tool,setTool]=useState<Tool>("select");
 const [kind,setKind]=useState<NodeKind>("junction"),[attachKind,setAttachKind]=useState<AttachmentKind>("assessment-point"),[origin,setOrigin]=useState<string|null>(null),[view,setView]=useState(DEFAULT_CANVAS_VIEW);
 const [snap,setSnap]=useState("0.1"),[message,setMessage]=useState(""),[problem,setProblem]=useState(""),[draftLabel,setDraftLabel]=useState(""),[draftLength,setDraftLength]=useState(""),[draftStation,setDraftStation]=useState(""),[draftX,setDraftX]=useState(""),[draftY,setDraftY]=useState(""),[splitStation,setSplitStation]=useState("");
 const [replacement,setReplacement]=useState<{doc:NetworkDocument;description:string;saved:boolean}|null>(null);
 const rootRef=useRef<HTMLElement|null>(null),cancelRef=useRef<HTMLButtonElement|null>(null),priorFocus=useRef<HTMLElement|null>(null),restoreRequested=useRef(false);
 const labelId=useId(),markerId=useId().replace(/:/g,""),drag=useRef<{id:string;start:Point}|null>(null),skipClick=useRef(false);
 const selected=displaySelection(d,selection),selectedNode=selection?.kind==="node"?selected as NetworkNode:undefined,selectedEdge=selection?.kind==="edge"?selected as NetworkEdge:undefined,selectedAttachment=selection?.kind==="attachment"?selected as NetworkAttachment:undefined;
 const currentJson=JSON.stringify(d),stored=currentJson===savedKey;
 function resetTools(){setTool("select");setOrigin(null);drag.current=null;}
 function select(s:Selection|null,doc=d){setSelection(s);const e=displaySelection(doc,s);setDraftLabel(e?.label??"");setDraftLength(s?.kind==="edge"&&e?numberText((e as NetworkEdge).lengthM):"");setDraftStation(s?.kind==="attachment"&&e?String((e as NetworkAttachment).stationM):"");setDraftX(s?.kind==="node"&&e?String((e as NetworkNode).position.x):"");setDraftY(s?.kind==="node"&&e?String((e as NetworkNode).position.y):"");setSplitStation("");}
 function fail(e:unknown){setProblem(e instanceof Error?e.message:String(e));}
 function rememberFocus(){priorFocus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;}
 function restoreFocus(){restoreRequested.current=true;}
 // Restore during the committed layout, not a later animation frame that can steal
 // focus from the operator's next command (e.g. exporting immediately after Apply).
 useLayoutEffect(()=>{if(pending||replacement){cancelRef.current?.focus();return;}if(!restoreRequested.current)return;restoreRequested.current=false;const target=priorFocus.current;priorFocus.current=null;if(target?.isConnected&&!target.matches(":disabled"))target.focus();else rootRef.current?.querySelector<HTMLElement>('select[aria-label="Select graph object"]')?.focus();},[pending,replacement]);
 function prepare(edit:GraphEdit){setProblem("");setMessage("");try{const p=previewGraphEdit(d,edit);rememberFocus();setPending(p);}catch(e){fail(e);}}
 function tryPrepare(fn:()=>GraphEdit){try{prepare(fn());}catch(e){fail(e);}}
 function apply(){if(!pending)return;try{const h=commitGraphPreview(history,pending);setHistory(h);const edit=pending.edit;let s=selection;if(edit.kind==="add-node")s={kind:"node",id:edit.node.id};else if(edit.kind==="add-edge")s={kind:"edge",id:edit.edge.id};else if(edit.kind==="add-attachment")s={kind:"attachment",id:edit.attachment.id};else if(edit.kind==="split-edge")s={kind:"node",id:edit.nodeId};if(s&&!selectedEntity(h.document,s))s=null;select(s,h.document);setMessage(pending.scope==="presentation"?"Drawing changed; engineering key unchanged.":"Engineering draft changed; no solver run or legacy case was modified.");setPending(null);setProblem("");resetTools();restoreFocus();}catch(e){fail(e);}}
 function cancel(){setPending(null);setReplacement(null);setProblem("");setMessage("Edit cancelled; previous draft retained.");resetTools();restoreFocus();}
 useEffect(()=>{if(!pending&&!replacement)return;const handle=(e:globalThis.KeyboardEvent)=>{if(e.key==="Escape"&&rootRef.current?.getClientRects().length){e.preventDefault();e.stopPropagation();cancel();}};window.addEventListener("keydown",handle,true);return()=>window.removeEventListener("keydown",handle,true);},[pending,replacement]);
 function chooseTool(t:Tool){if(pending||replacement)return;setTool(t);setOrigin(null);setProblem("");setMessage("");}
 function clickNode(n:NetworkNode){
  if(skipClick.current){skipClick.current=false;return;}if(pending||replacement)return;
  if(tool==="connect"){if(!origin){setOrigin(n.id);setMessage("Select the destination node.");select({kind:"node",id:n.id});return;}if(origin===n.id){fail("Select a different destination node");return;}const eid=nextNetworkId(d,"E");prepare({kind:"add-edge",edge:{id:eid,from:origin,to:n.id,label:eid,lengthM:null}});return;}
  select({kind:"node",id:n.id});
 }
 function clickEdge(e:NetworkEdge,p?:Point){if(pending||replacement)return;select({kind:"edge",id:e.id});if(tool!=="attach")return;
  if(e.lengthM===null){fail("Enter a positive engineering length first");return;}
  if(!p){setMessage("Enter the exact station in the inspector or click the edge.");return;}
  try{const a=d.nodes.find(n=>n.id===e.from)!,b=d.nodes.find(n=>n.id===e.to)!;const stationM=projectedStation(a.position,b.position,p,e.lengthM,explicit(snap,"Snap"));const id=nextNetworkId(d,"A");prepare({kind:"add-attachment",attachment:{id,hostEdgeId:e.id,stationM,kind:attachKind,label:id}});}catch(error){fail(error);}
 }
 function clickCanvas(p:Point){if(skipClick.current){skipClick.current=false;return;}if(pending||replacement)return;
  if(tool==="add"){const id=nextNetworkId(d,"N");prepare({kind:"add-node",node:{id,kind,label:id,position:{x:Math.round(p.x),y:Math.round(p.y)}}});}
  else if(tool==="move"&&selectedNode){prepare({kind:"move-node",id:selectedNode.id,position:{x:Math.round(p.x),y:Math.round(p.y)}});}
 }
 function beginDrag(n:NetworkNode,e:PointerEvent<SVGGElement>){if(tool!=="move"||pending||replacement)return;drag.current={id:n.id,start:{x:e.clientX,y:e.clientY}};e.currentTarget.setPointerCapture(e.pointerId);}
 function endDrag(p:Point,e:PointerEvent<SVGSVGElement>){const a=drag.current;if(!a)return;drag.current=null;if(Math.hypot(e.clientX-a.start.x,e.clientY-a.start.y)>3){skipClick.current=true;requestAnimationFrame(()=>{skipClick.current=false;});prepare({kind:"move-node",id:a.id,position:{x:Math.round(p.x),y:Math.round(p.y)}});}}
 function traverseHistory(redo:boolean){if(pending||replacement)return;const h=redo?redoGraph(history):undoGraph(history);setHistory(h);select(selection&&selectedEntity(h.document,selection)?selection:null,h.document);resetTools();setProblem("");setMessage((redo?"Redo":"Undo")+" recorded as a new revision; old evidence is not reactivated.");}
 function requestReplace(doc:NetworkDocument,description:string,saved=false){rememberFocus();setReplacement({doc,description,saved});setProblem("");setPending(null);resetTools();}
 function replace(){if(!replacement)return;const doc=replacement.doc;setHistory(startGraphHistory(doc));setSavedKey(replacement.saved?JSON.stringify(doc):"");select(null,doc);setView(fitCanvasView(doc.nodes.map(n=>n.position)));setMessage(replacement.description+"; separate network draft. No legacy case or prior result adopted.");setReplacement(null);restoreFocus();}
 async function importFile(file:File){try{if(file.size>NETWORK_LIMITS.importBytes)throw Error("Network file exceeds size limit");const doc=parseNetworkJson(await file.text());requestReplace(doc,"Imported "+file.name);}catch(e){fail(e);}}
 function save(){try{localStorage.setItem(storeKey,currentJson);setSavedKey(currentJson);setMessage("Separate network draft saved explicitly on this browser.");setProblem("");}catch(e){fail(e);}}
 function restore(){try{const raw=localStorage.getItem(storeKey);if(!raw)throw Error("No saved network draft");requestReplace(parseNetworkJson(raw),"Restore saved network draft",true);}catch(e){fail(e);}}
 const display=pending?.next??d,locked=!!pending||!!replacement;const nodes=display.nodes,edges=display.edges,attachments=display.attachments,displayNode=(id:string)=>nodes.find(n=>n.id===id)!;
 const labelOnKey=(e:KeyboardEvent<HTMLElement>)=>{if(e.key==="Escape"){e.stopPropagation();cancel();}};
 function addExactAttachment(){if(!selectedEdge)return;tryPrepare(()=>{if(selectedEdge.lengthM===null)throw Error("Known host length required");const id=nextNetworkId(d,"A");return {kind:"add-attachment",attachment:{id,hostEdgeId:selectedEdge.id,stationM:explicit(draftStation,"Station"),kind:attachKind,label:id}};});}
 function applyExactPosition(){if(!selectedNode)return;tryPrepare(()=>({kind:"move-node",id:selectedNode.id,position:{x:explicit(draftX,"Drawing x"),y:explicit(draftY,"Drawing y")}}));}
 function split(){if(!selectedEdge)return;tryPrepare(()=>{const n=nextNetworkId(d,"N");const f=nextNetworkId(d,"E"),s=nextNetworkId({...d,edges:[...d.edges,{...selectedEdge,id:f}]},"E");return {kind:"split-edge",id:selectedEdge.id,stationM:explicit(splitStation,"Split station"),nodeId:n,firstId:f,secondId:s};});}
 return <section ref={rootRef} className="local-workbench v0-foundation" aria-labelledby={labelId} onKeyDown={labelOnKey} data-v0-editor>
  <div className="v0-title"><div><h2 id={labelId}>Network / section draft</h2><p>Shared SVG authoring foundation · disconnected from solver and legacy case storage.</p></div><span className="v0-unassessed">Not assessed · no graph solver in V0</span></div>
  <div className="v0-revision" aria-live="polite"><span data-v0-document>{d.documentId}</span><span>Engineering rev <b data-v0-engineering-rev>{d.engineeringRevision}</b></span><span>Drawing rev <b data-v0-layout-rev>{d.presentationRevision}</b></span><span>{stored?"Saved graph draft":"Unsaved graph draft"}</span><span>{d.nodes.length} nodes · {d.edges.length} edges · {d.attachments.length} attachments</span></div>
  <div className="local-actions v0-files">
   <button disabled={locked} onClick={()=>requestReplace(emptyNetworkDocument(newId()),"New blank network")}>New blank network</button>
   <button disabled={locked} onClick={()=>requestReplace(syntheticGraph(newId()),"Load synthetic network")}>Load synthetic network</button>
   <label className="local-file">Import network JSON<input aria-label="Import network JSON" type="file" accept=".json,application/json" disabled={locked} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void importFile(f);}}/></label>
   <button disabled={locked} onClick={save}>Save graph draft</button><button disabled={locked} onClick={restore}>Restore graph draft</button>
   <button disabled={locked} onClick={()=>download(JSON.stringify(d,null,2),"cfdei-network-draft.json")}>Export network JSON</button>
  </div>
  {replacement&&<div className="v0-preview" role="alert"><b>{replacement.description}?</b><p>Replaces this separate graph draft only. Export or cancel if you need its unsaved edits. Legacy calculations and project revisions are untouched.</p><button onClick={replace}>Confirm replacement</button> <button ref={cancelRef} onClick={cancel}>Cancel replacement</button></div>}
  <div className="v0-tools" aria-label="Graph editing tools">
   {(["select","add","connect","move","attach"] as const).map(t=><button key={t} disabled={locked} aria-pressed={tool===t} onClick={()=>chooseTool(t)}>{({select:"Select",add:"Add node",connect:"Connect",move:"Move drawing",attach:"Place attachment"})[t]}</button>)}
   <button disabled={locked||!history.undo.length} onClick={()=>traverseHistory(false)}>Undo</button><button disabled={locked||!history.redo.length} onClick={()=>traverseHistory(true)}>Redo</button>
   <label>Node kind<select aria-label="Graph node kind" value={kind} disabled={locked} onChange={e=>setKind(e.target.value as NodeKind)}>{NODE_KINDS.map(k=><option key={k}>{k}</option>)}</select></label>
   <label>Attachment kind<select aria-label="Graph attachment kind" value={attachKind} disabled={locked} onChange={e=>setAttachKind(e.target.value as AttachmentKind)}>{ATTACHMENT_KINDS.map(k=><option key={k}>{k}</option>)}</select></label>
   <label>Snap (m)<input aria-label="Graph snap metres" value={snap} inputMode="decimal" disabled={locked} onChange={e=>setSnap(e.target.value)}/></label>
  </div>
  <p className="v0-help">{tool==="add"?"Click empty drawing space to preview a node. Exact coordinate authoring is also available.":tool==="connect"?(origin?"Now select the destination. Length remains unassigned until explicitly entered.":"Select the origin and then destination."):tool==="move"?"Drag a node or select it and click a new drawing position. Confirm preview; physical quantities unchanged.":tool==="attach"?"Click a known-length edge to preview a snapped engineering station; use exact station in inspector if needed.":"Click a node, edge or attachment. Select from the inspector list using keyboard as an alternative. Engineering lengths are never inferred from screen distances."}</p>
  {pending&&<div className="v0-preview" role="status" data-v0-preview-scope={pending.scope}><b>{pending.scope==="engineering"?"Engineering draft preview":"Presentation-only preview"}: {pending.description}</b><p>Affected IDs: {pending.affected.join(", ")}. {pending.scope==="engineering"?"New engineering revision on apply; previous graph evidence would become stale.":"Engineering revision and key will be unchanged."}</p><button onClick={apply}>Apply graph edit</button> <button ref={cancelRef} onClick={cancel}>Cancel graph edit</button></div>}
  {problem&&<p className="local-warnings" role="alert">{problem}</p>}{message&&<p role="status" className="v0-message">{message}</p>}
  <div className="v0-layout">
   <div className="v0-canvas-panel">
    <div className="v0-viewport-tools" aria-label="Diagram viewport"><button onClick={()=>setView(v=>zoomCanvas(v,.8))}>Zoom in</button><button onClick={()=>setView(v=>zoomCanvas(v,1.25))}>Zoom out</button><button onClick={()=>setView(fitCanvasView(display.nodes.map(n=>n.position)))}>Fit graph</button>
      <button aria-label="Pan left" onClick={()=>setView(v=>({...v,x:v.x-v.width*.2}))}>←</button><button aria-label="Pan right" onClick={()=>setView(v=>({...v,x:v.x+v.width*.2}))}>→</button><button aria-label="Pan up" onClick={()=>setView(v=>({...v,y:v.y-v.height*.2}))}>↑</button><button aria-label="Pan down" onClick={()=>setView(v=>({...v,y:v.y+v.height*.2}))}>↓</button></div>
    <SvgEngineeringCanvas view={view} label="Network authoring SVG" onPoint={clickCanvas} onPointerRelease={endDrag} onPointerCancel={()=>{drag.current=null;skipClick.current=false;}}>
     <defs><pattern id={markerId+"grid"} width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0 H0 V40" fill="none" stroke="#27364b" strokeWidth=".6"/></pattern><marker id={markerId+"arrow"} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 L10 5 L0 10" fill="#7dd3fc"/></marker></defs>
     <rect x={view.x} y={view.y} width={view.width} height={view.height} fill={"url(#"+markerId+"grid)"}/>
     {edges.map(e=>{const a=displayNode(e.from).position,b=displayNode(e.to).position;const dx=b.x-a.x,dy=b.y-a.y,n=Math.hypot(dx,dy),end=n>26?{x:b.x-dx/n*18,y:b.y-dy/n*18}:b;const mx=(a.x+b.x)/2,my=(a.y+b.y)/2;return <g key={e.id} data-network-entity={e.id} role="button" tabIndex={locked?-1:0} aria-label={"Edge "+e.id+" "+e.label} className={"v0-edge"+(same(selection,{kind:"edge",id:e.id})?" v0-selected":"")}
       onClick={ev=>{ev.stopPropagation();const svg=ev.currentTarget.ownerSVGElement;if(svg){clickEdge(e,svgLocalPoint(svg,ev.clientX,ev.clientY));}else clickEdge(e);}} onKeyDown={ev=>enterKey(ev,()=>clickEdge(e))}>
       <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth="20"/><line x1={a.x} y1={a.y} x2={end.x} y2={end.y} className={e.lengthM===null?"v0-edge-unknown":"v0-edge-line"} markerEnd={"url(#"+markerId+"arrow)"} pointerEvents="none"/><text x={mx} y={my-9} textAnchor="middle" pointerEvents="none">{e.id} · {e.lengthM===null?"length ?":Number(e.lengthM.toPrecision(6))+" m"}</text>
      </g>;})}
     {nodes.map(n=><g key={n.id} transform={"translate("+n.position.x+","+n.position.y+")"} data-network-entity={n.id} role="button" tabIndex={locked?-1:0} aria-label={"Node "+n.id+" "+n.label}
       className={"v0-node"+(same(selection,{kind:"node",id:n.id})?" v0-selected":"")+(origin===n.id?" v0-origin":"")} onPointerDown={e=>beginDrag(n,e)} onClick={e=>{e.stopPropagation();clickNode(n);}} onKeyDown={e=>enterKey(e,()=>clickNode(n))}>
       {n.kind==="junction"?<circle r="13"/>:n.kind==="source"?<path d="M-17 -12 L0 0 L17 -12 L17 12 L0 0 L-17 12Z"/>:n.kind==="assessment"?<path d="M0 -15 L15 0 L0 15 L-15 0Z"/>:n.kind==="boundary"?<rect x="-14" y="-16" width="28" height="32" rx="3"/>:<rect x="-15" y="-13" width="30" height="26" rx="5"/>}
       <text y="32" textAnchor="middle">{n.id}</text><title>{n.label+" · "+n.kind}</title>
      </g>)}
     {attachments.map(a=>{const e=edges.find(e=>e.id===a.hostEdgeId)!;const p=edgePoint(display,e,a.stationM);return <g key={a.id} transform={"translate("+p.x+","+p.y+")"} data-network-entity={a.id} role="button" tabIndex={locked?-1:0} aria-label={"Attachment "+a.id+" "+a.label}
      className={"v0-attachment"+(same(selection,{kind:"attachment",id:a.id})?" v0-selected":"")} onClick={ev=>{ev.stopPropagation();if(!locked)select({kind:"attachment",id:a.id});}} onKeyDown={ev=>enterKey(ev,()=>{if(!locked)select({kind:"attachment",id:a.id});})}><path d="M0 -11 L10 0 L0 11 L-10 0Z"/><text y="25" textAnchor="middle">{a.id} · {Number(a.stationM.toPrecision(6))} m</text><title>{a.label+" · "+a.kind}</title></g>;})}
    </SvgEngineeringCanvas>
    <p className="v0-legend">Blue pipe: explicit length · dashed amber: unresolved length · diamond: attachment / assessment draft. Schematic, not a physical scale drawing.</p>
   </div>
   <aside className="v0-inspector" aria-label="Network entity inspector">
    <h3>Entity inspector</h3>
    <label>Select graph object<select aria-label="Select graph object" disabled={locked} value={selection?selection.kind+":"+selection.id:""} onChange={e=>{const v=e.target.value;if(!v){select(null);return;}const at=v.indexOf(":");select({kind:v.slice(0,at) as Selection["kind"],id:v.slice(at+1)});}}><option value="">Select object</option>{d.nodes.map(n=><option key={n.id} value={"node:"+n.id}>Node · {n.id} · {n.label}</option>)}{d.edges.map(e=><option key={e.id} value={"edge:"+e.id}>Edge · {e.id} · {e.from} → {e.to}</option>)}{d.attachments.map(a=><option key={a.id} value={"attachment:"+a.id}>Attachment · {a.id}</option>)}</select></label>
    {selected&&<div className="v0-inspector-fields"><p><b>{selected.id}</b> · {selection?.kind}</p><label>Label<input aria-label="Graph entity label" value={draftLabel} onChange={e=>setDraftLabel(e.target.value)} disabled={locked}/></label><button disabled={locked||!draftLabel.trim()||draftLabel===selected.label} onClick={()=>prepare({kind:"set-label",selection:selection!,label:draftLabel})}>Preview label</button>
     {selected.source?<p className="v0-source">Source SHA256 {selected.source.sha256}<br/>Revision {selected.source.revision}<br/>Locator {selected.source.locator} · retained reference only</p>:<p>Manual draft · no verified geometry or operating basis.</p>}
     {selectedNode&&<><p>Kind: {selectedNode.kind}</p><label>Drawing X<input aria-label="Drawing X" value={draftX} onChange={e=>setDraftX(e.target.value)} disabled={locked}/></label><label>Drawing Y<input aria-label="Drawing Y" value={draftY} onChange={e=>setDraftY(e.target.value)} disabled={locked}/></label><button disabled={locked} onClick={applyExactPosition}>Preview drawing position</button></>}
     {selectedEdge&&<><p>{selectedEdge.from} → {selectedEdge.to}</p><label>Engineering length (m)<input aria-label="Engineering length metres" inputMode="decimal" placeholder="Unresolved" value={draftLength} onChange={e=>setDraftLength(e.target.value)} disabled={locked}/></label><button disabled={locked} onClick={()=>tryPrepare(()=>({kind:"set-length",id:selectedEdge.id,lengthM:draftLength===""?null:explicit(draftLength,"Length")}))}>Preview engineering length</button>
      <button disabled={locked} onClick={()=>prepare({kind:"reverse-edge",id:selectedEdge.id})}>Preview reverse direction</button>
      <label>Exact attachment station (m)<input aria-label="Exact attachment station metres" value={draftStation} onChange={e=>setDraftStation(e.target.value)} disabled={locked||selectedEdge.lengthM===null}/></label><button disabled={locked||selectedEdge.lengthM===null} onClick={addExactAttachment}>Preview attachment</button>
      <label>Split station (m)<input aria-label="Split station metres" value={splitStation} onChange={e=>setSplitStation(e.target.value)} disabled={locked||selectedEdge.lengthM===null}/></label><button disabled={locked||selectedEdge.lengthM===null} onClick={split}>Preview split edge</button></>}
     {selectedAttachment&&<><p>Host: {selectedAttachment.hostEdgeId} · {selectedAttachment.kind}</p><label>Exact station (m)<input aria-label="Attachment station metres" value={draftStation} onChange={e=>setDraftStation(e.target.value)} disabled={locked}/></label><button disabled={locked} onClick={()=>tryPrepare(()=>({kind:"set-station",id:selectedAttachment.id,stationM:explicit(draftStation,"Station")}))}>Preview station</button></>}
     <button className="v0-delete" disabled={locked} onClick={()=>prepare({kind:"delete",selection:selection!})}>Preview delete</button>
    </div>}
    <details><summary>Keyboard and exact node placement</summary><p>Use the node-kind selector and exact drawing coordinates. Connect tool: select origin then destination with the SVG keyboard items, or use buttons below.</p><label>New drawing X<input aria-label="New drawing X" value={draftX} onChange={e=>setDraftX(e.target.value)} disabled={locked}/></label><label>New drawing Y<input aria-label="New drawing Y" value={draftY} onChange={e=>setDraftY(e.target.value)} disabled={locked}/></label><button disabled={locked} onClick={()=>tryPrepare(()=>{const id=nextNetworkId(d,"N");return {kind:"add-node",node:{id,kind,label:id,position:{x:explicit(draftX,"Drawing x"),y:explicit(draftY,"Drawing y")}}};})}>Preview exact node</button>{tool==="connect"&&d.nodes.map(n=><button key={n.id} disabled={locked} onClick={()=>clickNode(n)}>{origin?"Connect to ":"Connect from "}{n.id}</button>)}</details>
   </aside>
  </div>
  <details className="v0-custody"><summary>Document custody and limits</summary><p>Engineering and presentation revisions are separate. Import validates a standalone schema; it never trusts imported numerical results, applies a support or modifies a saved case. Source references remain read-only evidence. History limit {NETWORK_LIMITS.history}. Limits {NETWORK_LIMITS.nodes} nodes / {NETWORK_LIMITS.edges} edges / {NETWORK_LIMITS.attachments} attachments; no graph physics in this phase.</p><textarea aria-label="Current canonical engineering key" readOnly value={networkEngineeringKey(d)}/></details>
 </section>;
}
