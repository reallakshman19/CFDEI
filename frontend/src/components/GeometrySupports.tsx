import {lazy,Suspense,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {CanvasContextMenu,menuFromControl,type CanvasMenuAnchor,type CanvasMenuItem} from "./CanvasContextMenu";
import type {ImportedGeometry} from "../engineering/uxml/parse";
import {type GeometryDraft,type PointMm,type SupportRecord,MAX_UXML_BYTES,GeometryError,plus,scale,sub,unit,normalizeGraph} from "../engineering/uxml/model";
import {addStraight,addElbow,addTee,addSupport,moveSupport,editStraight,fitSpan,undoGeometry,dependencyLocked,type FitSpanSelection,type SupportEdit} from "../engineering/uxml/edit";
import {saveGeometry,restoreGeometry} from "../engineering/uxml/storage";
import type {DiagramObject} from "./SupportDiagram";
const SupportDiagram=lazy(()=>import("./SupportDiagram").then(m=>({default:m.SupportDiagram})));
const SupportInspector=lazy(()=>import("./SupportInspector").then(m=>({default:m.SupportInspector})));
import type {ViewMode} from "../engineering/geometry/supportGraphics";
import {updateSupportQuantities} from "../engineering/geometry/supportEdits";
function download(fileName:string,blob:Blob){const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download=fileName;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
const num=(v:string,label:string)=>{if(!v.trim()||!Number.isFinite(Number(v)))throw Error(label+": enter a finite number");return Number(v);};
const quantity=(v:string,label:string)=>v.trim()===""?undefined:v.trim()==="null"?null:num(v,label);
const fmt=(n:number|undefined)=>n===undefined?"—":String(Number(n.toFixed(4)));
const qLabel=(n:number|null|undefined)=>n===undefined?"missing":n===null?"null (source)":String(n);
export function GeometrySupports({caseId,scalarCanvas,onApply,onGeometryChange,initialGeometry,onSharedGeometryChange,namedWorkspace=false}:{caseId:string;scalarCanvas:ReactNode;onApply:(span:FitSpanSelection)=>void;onGeometryChange:(id:string,revision:number)=>void;initialGeometry?:ImportedGeometry|null;onSharedGeometryChange?:(next:ImportedGeometry)=>void;namedWorkspace?:boolean}){
 const [loaded,setLoaded]=useState<ImportedGeometry|null>(initialGeometry??null),[history,setHistory]=useState<GeometryDraft[]>([]),[redoHistory,setRedoHistory]=useState<GeometryDraft[]>([]),[selected,setSelected]=useState(initialGeometry?.draft.components.find(c=>c.geometryStatus==="straight")?.id??""),[mode,setMode]=useState<ViewMode>("Isometric");
 const [selectedRow,setSelectedRow]=useState(""),[showLabels,setShowLabels]=useState(true),[zoom,setZoom]=useState(1),[pan,setPan]=useState(false);
 const [menu,setMenu]=useState<{object:DiagramObject;anchor:CanvasMenuAnchor}|null>(null);
 const [preview,setPreview]=useState<{base:GeometryDraft;next:GeometryDraft;trigger:HTMLElement|null}|null>(null);
 const previewFocus=useRef<HTMLDivElement>(null),editDimensions=useRef<HTMLDetailsElement>(null),editExtension=useRef<HTMLDetailsElement>(null),editSupport=useRef<HTMLDetailsElement>(null),spanControl=useRef<HTMLSelectElement>(null),inspector=useRef<HTMLDivElement>(null);
 const pendingPair=useRef<{host:string;first:string;second:string}|null>(null);
 useEffect(()=>{if(initialGeometry)onGeometryChange(initialGeometry.draft.id,initialGeometry.draft.revision);},[]);
 const [message,setMessage]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState(false),[confirmed,setConfirmed]=useState(false);
 useEffect(()=>{setPreview(null);setMenu(null);pendingPair.current=null;setConfirmed(false);},[caseId]);
 const [od,setOd]=useState(""),[wall,setWall]=useState(""),[length,setLength]=useState(""),[side,setSide]=useState<"EP1"|"EP2">("EP2");
 const [direction,setDirection]=useState(["0","1","0"]),[extension,setExtension]=useState("1000"),[endpointMode,setEndpointMode]=useState("length"),[coords,setCoords]=useState(["0","0","0"]);
 const [radius,setRadius]=useState("100"),[branchHalf,setBranchHalf]=useState("100"),[branchLength,setBranchLength]=useState("100"),[branchOd,setBranchOd]=useState("100"),[branchWall,setBranchWall]=useState("5"),[branchBore,setBranchBore]=useState("100");
 const [supportKind,setSupportKind]=useState<SupportEdit["kind"]>("REST"),[station,setStation]=useState("0"),[gap,setGap]=useState(""),[stiffness,setStiffness]=useState(""),[unilateral,setUnilateral]=useState(true),[moveId,setMoveId]=useState("");
 const [spanMode,setSpanMode]=useState("whole"),[first,setFirst]=useState(""),[second,setSecond]=useState("");
 const generation=useRef(0);useEffect(()=>()=>{generation.current++;},[]);
 const d=loaded?.draft;
 const elementLabels=useMemo(()=>{const counts=new Map<string,number>();for(const item of d?.components??[]){const key=item.id.split(":")[0];counts.set(key,(counts.get(key)??0)+1);}return new Map((d?.components??[]).map((item,i)=>{const key=item.id.split(":")[0];return [item.id,key.length<=18&&counts.get(key)===1?key:`Element ${i+1}`];}));},[d]);
 const c=d?.components.find(x=>x.id===selected),seg=d?.segments.find(s=>s.componentId===selected&&s.straightEligible),selectedSupport=d?.supports.find(s=>s.componentId===selected);
 useEffect(()=>{if(!selectedSupport){if(selectedRow)setSelectedRow("");}else if(!selectedRow.startsWith(selectedSupport.id+"#"))setSelectedRow(selectedSupport.id+"#0");},[selectedSupport,selectedRow]);
 const hostSupports=d?.supports.filter(s=>s.acceptedHost?.segmentId===seg?.id)??[];
 const unsupported=d?.components.filter(x=>x.geometryStatus==="display-only"||x.geometryStatus==="visual-corner-only")??[];
 const selectedSpan=useMemo(()=>{if(!d||!seg||spanMode==="pair"&&(!first||!second))return null;try{return fitSpan(d,seg.id,...(spanMode==="pair"?[first,second]:[]));}catch{return null;}},[d,seg,spanMode,first,second]);
 useEffect(()=>{setOd(String(seg?.section?.odMm??""));setWall(String(seg?.section?.wallMm??""));setLength(String(seg?.lengthMm??""));const pending=pendingPair.current;pendingPair.current=null;
  setFirst(pending&&pending.host===seg?.id?pending?.first??"":"");setSecond(pending&&pending.host===seg?.id?pending?.second??"":"");setSpanMode(pending&&pending.host===seg?.id?"pair":"whole");setConfirmed(false);},[seg?.id,d?.revision]);
 useEffect(()=>{setConfirmed(false);},[spanMode,first,second]);
 function install(next:ImportedGeometry){
  setLoaded(next);onSharedGeometryChange?.(next);setHistory([]);setRedoHistory([]);setPreview(null);setMenu(null);setSelectedRow("");setSelected(next.draft.components.find(c=>c.geometryStatus==="straight")?.id??next.draft.components[0]?.id??"");
  onGeometryChange(next.draft.id,next.draft.revision);setConfirmed(false);
 }
 async function load(file:File){
  const serial=++generation.current;setBusy(true);setError("");setMessage("");
  try{const start=performance.now(),{importUxml}=await import("../engineering/uxml/parse"),next=await importUxml(file);if(serial!==generation.current)return;install(next);setMessage(`Imported ${file.name}: ${(performance.now()-start).toFixed(1)} ms parse/normalize; no network.`);}
  catch(e){if(serial===generation.current)setError(e instanceof Error?e.message:String(e));}finally{if(serial===generation.current)setBusy(false);}
 }
 async function save(){
  if(!loaded)return;try{await saveGeometry(loaded.draft,loaded.original);setMessage("Geometry draft and exact original saved on this browser; no network.");setError("");}catch(e){setError("Geometry save unavailable: "+String(e)+". Export geometry draft JSON instead.");}
 }
 async function restore(){
  const serial=++generation.current;setBusy(true);setError("");
  try{const next=await restoreGeometry();if(serial!==generation.current)return;if(!next){setMessage("No saved geometry draft");return;}install(next);setMessage("Saved geometry draft restored.");}catch(e){if(serial===generation.current)setError(String(e));}finally{if(serial===generation.current)setBusy(false);}
 }
 function change(fn:()=>GeometryDraft){
  if(!loaded)return;try{const next=fn();if(next===loaded.draft){setMessage("No geometry change");return;}setPreview({base:loaded.draft,next,trigger:document.activeElement instanceof HTMLElement?document.activeElement:null});setError("");setMessage("");}catch(e){setError(e instanceof Error?e.message:String(e));}
 }
 useEffect(()=>{if(preview)previewFocus.current?.focus();},[preview]);
 function installRevision(next:GeometryDraft){
  if(!loaded)return;setLoaded({...loaded,draft:next});onSharedGeometryChange?.({...loaded,draft:next});onGeometryChange(next.id,next.revision);setConfirmed(false);setMenu(null);
 }
 function cancelPreview(){const trigger=preview?.trigger;setPreview(null);if(trigger?.isConnected)requestAnimationFrame(()=>trigger.focus());}
 function applyPreview(){
  if(!preview||!loaded||preview.base!==loaded.draft)return;
  setHistory(old=>[...old.slice(-14),preview.base]);setRedoHistory([]);installRevision(preview.next);cancelPreview();setError("");setMessage("Draft updated. Review and explicitly Apply a qualified FIT span.");
 }
 function inspectObject(object:DiagramObject){
  setSelected(object.componentId);if(object.rowId)setSelectedRow(object.rowId);
  requestAnimationFrame(()=>inspector.current?.focus());
 }
 function pickPair(object:DiagramObject,which:"first"|"second"){
  const s=d?.supports.find(q=>q.componentId===object.componentId),host=s?.acceptedHost?.segmentId,target=d?.segments.find(q=>q.id===host&&q.straightEligible);
  if(!s||!target)return;
  const same=seg?.id===target.id;const pair={host:target.id,first:which==="first"?s.id:same?first:"",second:which==="second"?s.id:same?second:""};
  setConfirmed(false);if(same){setSpanMode("pair");setFirst(pair.first);setSecond(pair.second);}else{pendingPair.current=pair;setSelected(target.componentId);}
  // A rapid second keyboard gesture may already have moved focus to another
  // support. Do not steal it with the preceding span-selection animation.
  const trigger=document.activeElement;requestAnimationFrame(()=>{if(document.activeElement===trigger||document.activeElement===document.body)spanControl.current?.focus()});
 }
 function contextItems(object:DiagramObject):CanvasMenuItem[]{
  const s=d?.supports.find(q=>q.componentId===object.componentId),host=s?.acceptedHost?.segmentId,target=d?.segments.find(q=>q.id===host&&q.straightEligible);
  const straight=d?.segments.find(q=>q.componentId===object.componentId&&q.straightEligible);
  const locked=!!d&&dependencyLocked(d);
  const items:CanvasMenuItem[]=[{label:"Inspect source / selection",run:()=>inspectObject(object)}];
  if(s){items.push({label:"Review source restraint…",run:()=>{inspectObject(object);requestAnimationFrame(()=>{const detail=inspector.current?.querySelector<HTMLDetailsElement>(".support-engineering");if(detail){detail.open=true;detail.querySelector<HTMLElement>("summary")?.focus();}});}},
   {label:"Edit source gap / stiffness…",disabled:locked||!!preview,reason:locked?"Source dependency lock":"Finish pending draft preview",run:()=>{inspectObject(object);requestAnimationFrame(()=>{const detail=inspector.current?.querySelector<HTMLDetailsElement>("[data-support-quantity-override]");if(detail){detail.open=true;detail.querySelector<HTMLInputElement>("input")?.focus();}});}},
   {label:"Set as span start",disabled:!target,reason:"No accepted straight host",run:()=>pickPair(object,"first")},
   {label:"Set as span end",disabled:!target,reason:"No accepted straight host",run:()=>pickPair(object,"second")});}
  if(straight&&object.endpoint){items.push({label:"Review endpoint extension…",disabled:locked||!!preview,reason:locked?"Source dependency lock":"Finish pending draft preview",run:()=>{setSide(object.endpoint!);setSelected(object.componentId);requestAnimationFrame(()=>{if(editExtension.current){editExtension.current.open=true;editExtension.current.querySelector<HTMLSelectElement>("select")?.focus();}});}});}
  if(straight&&!object.endpoint){items.push({label:"Review FIT span",run:()=>{setSelected(object.componentId);requestAnimationFrame(()=>spanControl.current?.focus());}},
   {label:"Edit draft dimensions…",disabled:locked,reason:"Source dependency lock",run:()=>{setSelected(object.componentId);requestAnimationFrame(()=>{if(editDimensions.current){editDimensions.current.open=true;editDimensions.current.querySelector<HTMLInputElement>("input")?.focus();}});}},
   {label:"Add or move source support…",disabled:locked,reason:"Source dependency lock",run:()=>{setSelected(object.componentId);requestAnimationFrame(()=>{if(editSupport.current){editSupport.current.open=true;editSupport.current.querySelector<HTMLInputElement>("input")?.focus();}});}});}
  return items;
 }
 const directionVector=()=>({x:num(direction[0],"direction X"),y:num(direction[1],"direction Y"),z:num(direction[2],"direction Z")});
 function addPipe(){if(!seg?.endMm||!d)return;const start=side==="EP1"?seg.startMm:seg.endMm,end=side==="EP1"?seg.endMm:seg.startMm;
  const target=endpointMode==="length"?plus(start,scale(unit(sub(start,end)),num(extension,"extension length"))):{x:num(coords[0],"endpoint X"),y:num(coords[1],"endpoint Y"),z:num(coords[2],"endpoint Z")};
  if(endpointMode==="length"&&num(extension,"extension length")<=0)throw Error("Enter positive extension length");
  return addStraight(d,seg.id,side,target);
 }
 async function exportEdited(){if(!d)return;try{const {writeEditedUxml}=await import("../engineering/uxml/write");download("cfdei-edited.uxml",new Blob([writeEditedUxml(d)],{type:"application/xml"}));setError("");}catch(e){setError(String(e));}}
 function undo(){if(!d||!loaded||!history.length||preview)return;const next=undoGeometry(d,history[history.length-1]);setHistory(h=>h.slice(0,-1));setRedoHistory(h=>[...h,d]);installRevision(next);setMessage("Undo applied; review FIT span before recalculation.");}
 function redo(){if(!d||!loaded||!redoHistory.length||preview)return;const prior=redoHistory[redoHistory.length-1],next=normalizeGraph(prior.graph,prior.source,prior.id,d.revision+1,prior.exportLocks,[...prior.changes,"Redo draft edit"]);setRedoHistory(h=>h.slice(0,-1));setHistory(h=>[...h,d]);installRevision(next);setMessage("Redo applied as a new revision; review FIT span before recalculation.");}
 const pointFields=(label:string,values:string[],set:(v:string[])=>void)=><div className="uxml-vector">{["X","Y","Z"].map((axis,i)=><label key={axis}>{label} {axis}<input aria-label={label+" "+axis} value={values[i]} inputMode="decimal" onChange={e=>set(values.map((v,j)=>i===j?e.target.value:v))}/></label>)}</div>;
 const numberField=(label:string,value:string,set:(v:string)=>void)=><label>{label}<input aria-label={label} value={value} inputMode="decimal" onChange={e=>set(e.target.value)}/></label>;
 function supportInfo(s:SupportRecord){return <p>{s.kind} · {s.id} · {s.rawAxis??"direction unspecified"} · gap {qLabel(s.gap)} {s.gapUnit} · stiffness {qLabel(s.stiffness)} {s.stiffnessUnit} · {s.acceptedHost?`host ${s.acceptedHost.segmentId}, station ${fmt(s.acceptedHost.stationMm)} mm (${s.acceptedHost.evidence})`:"host unresolved"} · extra restraints {s.additionalRestraints.length}. No structural engagement inferred.</p>;}
 const entryControls=<div className="uxml-entry" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();const f=e.dataTransfer.files[0];if(f)void load(f);}}>
   <label>Import local UXML (up to {MAX_UXML_BYTES/1024/1024} MiB)<input id="uxml-import" aria-label="Import local UXML" type="file" accept=".uxml,application/xml,text/xml" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void load(f);}}/></label>
   {!namedWorkspace&&<button onClick={()=>void restore()} disabled={busy}>Restore geometry draft</button>}
   {d&&<>{!namedWorkspace?<button onClick={()=>void save()}>Save geometry draft</button>:<span>Geometry is saved with an immutable named case revision.</span>}<button disabled={!history.length||!!preview} onClick={undo}>Undo geometry edit</button><button disabled={!redoHistory.length||!!preview} onClick={redo}>Redo geometry edit</button></>}
  </div>;
 return <section className="uxml-panel" aria-label="Geometry and Supports">
  <h3>Geometry &amp; Supports · browser UXML</h3>
  {d&&entryControls}
  {message&&<p role="status" data-uxml-status>{message}</p>}{error&&<p role="alert" data-uxml-error>{error}</p>}
  {!d?<>{scalarCanvas}{entryControls}</>:<>
   <p data-uxml-summary>{d.source.fileName} · {d.components.length} components · {d.anchors.length} anchors · {d.ports.length} ports · {d.segments.length} segments · {d.supports.length} supports · revision {d.revision}</p>
   <p>SHA-256: <code>{d.source.sha256}</code> · {d.axes.stated?`Source ${d.axes.source?.format} ${d.axes.source?.up}, map ${d.axes.source?.map}`:"AXES_NOT_STATED: effective Z-up mm legacy assumption"} · stored right-handed PSI116_XYZ_MM. No second coordinate transform.</p>
   {preview&&<div className="geometry-preview-review" ref={previewFocus} tabIndex={-1} role="region" aria-label="Proposed geometry revision" onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cancelPreview();}}}>
    <h4>Proposed source draft revision {preview.next.revision}</h4><p>{preview.next.changes[preview.next.changes.length-1]}</p>
    <p>Components {preview.base.components.length} → {preview.next.components.length}; supports {preview.base.supports.length} → {preview.next.supports.length}. Original UXML bytes remain unchanged. Applying invalidates dependent adopted span/results; no restraint engagement inferred.</p>
    {preview.next.exportLocks.length>preview.base.exportLocks.length&&<p className="case-risk">Edited UXML export will be locked; original and geometry JSON remain available.</p>}
    <div className="local-actions"><button onClick={applyPreview}>Apply geometry change</button><button onClick={cancelPreview}>Cancel geometry change</button></div>
   </div>}
   <div className="uxml-grid"><div><div className="local-actions uxml-view-controls">{(["Plan","Elevation","Isometric"] as const).map(x=><button key={x} aria-pressed={mode===x} onClick={()=>setMode(x)}>{x}</button>)}<label className="support-label-toggle"><input type="checkbox" checked={showLabels} onChange={e=>setShowLabels(e.target.checked)}/> Support labels</label><label>Zoom<select aria-label="Support display zoom" value={zoom} onChange={e=>setZoom(Number(e.target.value))}>{[.75,1,1.25,1.5,2,3].map(z=><option key={z} value={z}>{Math.round(z*100)}%</option>)}</select></label><button onClick={()=>setZoom(1)}>Fit geometry</button><button aria-pressed={pan} onClick={()=>setPan(v=>!v)}>Pan view</button><button disabled={!selected} onClick={e=>setMenu({object:{componentId:selected,rowId:selectedRow||undefined},anchor:menuFromControl(e.currentTarget)})}>Geometry actions ⋮</button></div>
    {(d.components.length>5000||d.supports.length>5000)&&<p>Viewport capped at 5,000 component/support records; remaining elements available for inspection by record list and JSON.</p>}
    <Suspense fallback={<p role="status">Loading source geometry diagram…</p>}><SupportDiagram draft={d} selected={selected} onSelect={setSelected} selectedRow={selectedRow} onSelectRow={setSelectedRow} mode={mode} showLabels={showLabels} zoom={zoom} onZoom={setZoom} pan={pan} span={selectedSpan??undefined} onContext={(object,anchor)=>setMenu({object,anchor})}/></Suspense>
    <label>Geometry element<select aria-label="Geometry element" value={selected} onChange={e=>setSelected(e.target.value)}>{d.components.map(c=><option key={c.id} value={c.id} title={c.id}>{c.kind} · {elementLabels.get(c.id)} · {c.geometryStatus}</option>)}</select></label>
   </div><div className="uxml-inspector" tabIndex={-1} ref={inspector}>
    <h4>Selected element inspector</h4>{c&&<><p className="inspector-id">{c.kind} · {elementLabels.get(c.id)} · {c.geometryStatus}</p><details className="inspector-provenance"><summary>Full element identifier and provenance</summary><p className="uxml-break">{c.id}</p><p>Geometry source SHA-256: {d.source.sha256} · revision {d.revision}</p></details>{c.section&&<p>Physical OD {fmt(c.section.odMm)} mm · wall {fmt(c.section.wallMm)} mm · ID {fmt(c.section.idMm)} mm ({c.section.basis}); nominal bore {String(c.raw.bore??"—")} is not physical ID.</p>}{c.branchSection&&<p>Branch physical OD {fmt(c.branchSection.odMm)} · wall {fmt(c.branchSection.wallMm)} · ID {fmt(c.branchSection.idMm)} mm.</p>}
    {c.arc&&<p>Verified centerline arc radius {fmt(c.arc.radiusMm)} mm, length {fmt(c.arc.lengthMm)} mm; geometry only, native orientation/node mapping and solver use not qualified.</p>}
    {selectedSupport&&<Suspense fallback={<p role="status">Loading source support details…</p>}><SupportInspector draft={d} support={selectedSupport} rowId={selectedRow} onSelectRow={setSelectedRow} onEditQuantities={dependencyLocked(d)||preview?undefined:(row,gap,rate)=>change(()=>updateSupportQuantities(d,selectedSupport.id,row,gap,rate))}/></Suspense>}
    {seg&&<>
      <p>Explicit straight axis EP1 → EP2 · length {fmt(seg.lengthMm)} mm</p>
      <label>FIT span basis<select ref={spanControl} aria-label="FIT span basis" value={spanMode} onChange={e=>setSpanMode(e.target.value)}><option value="whole">Whole straight segment (explicit user assumption)</option><option value="pair">Two accepted support stations</option></select></label>
      {spanMode==="pair"&&<div className="uxml-vector">{[[first,setFirst,"First support"],[second,setSecond,"Second support"]].map(([v,set,label])=><label key={String(label)}>{String(label)}<select aria-label={String(label)} value={String(v)} onChange={e=>(set as (x:string)=>void)(e.target.value)}><option value="">Choose station</option>{hostSupports.map(s=><option key={s.id} value={s.id}>{s.kind} · {s.id} · {s.acceptedHost!.stationMm} mm</option>)}</select></label>)}</div>}
      <p data-fit-span>Selected span: {selectedSpan?fmt(selectedSpan.spanMm)+" mm":"Unqualified"}; support locations do not establish engaged structural restraints.</p>
      <label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I explicitly adopt this length as the FIT screening span; no modal frequency or support engagement is inferred.</label>
      <button disabled={!confirmed||!selectedSpan||!!preview} onClick={()=>{if(selectedSpan){try{onApply(selectedSpan);setConfirmed(false);setError("");setMessage("Selected scalar geometry applied; calculate FIT to refresh.");}catch(e){setError(String(e));}}}}>Apply selected FIT span</button>
    </>}</>}
   </div></div>
   {seg&&<fieldset className="uxml-edit" disabled={dependencyLocked(d)||!!preview}><legend>Draft editing (geometry only)</legend>
    <details ref={editDimensions}><summary>Edit straight dimensions</summary><div className="uxml-vector">{numberField("Draft OD (mm)",od,setOd)}{numberField("Draft wall (mm)",wall,setWall)}{numberField("Draft length (mm)",length,setLength)}</div><p>Length change is permitted only at a free EP2; source catalogue dimensions remain provenance and may lock edited-UXML export.</p><button onClick={()=>change(()=>editStraight(d,seg.id,num(od,"OD"),num(wall,"wall"),num(length,"length")))}>Preview draft dimensions</button></details>
    <details ref={editExtension}><summary>Add straight, elbow or branch at a free endpoint</summary><label>Endpoint<select aria-label="Extension endpoint" value={side} onChange={e=>setSide(e.target.value as "EP1"|"EP2")}><option>EP1</option><option>EP2</option></select></label>
    <label>New straight endpoint basis<select value={endpointMode} onChange={e=>setEndpointMode(e.target.value)}><option value="length">Length along outgoing tangent</option><option value="point">Explicit new endpoint, canonical mm</option></select></label>
    {endpointMode==="length"?numberField("Extension length (mm)",extension,setExtension):pointFields("Endpoint",coords,setCoords)}
    <button onClick={()=>change(()=>addPipe()!)}>Preview straight extension</button>
    {pointFields("Outgoing direction",direction,setDirection)}{numberField("Elbow centerline radius (mm)",radius,setRadius)}<button onClick={()=>change(()=>addElbow(d,seg.id,side,directionVector(),num(radius,"radius")))}>Preview elbow</button>
    <p>Branch adds an orthogonal tee at a free endpoint, without splitting existing source topology. The outgoing direction above is the branch direction.</p>
    <div className="uxml-vector">{numberField("Tee run half-length (mm)",branchHalf,setBranchHalf)}{numberField("Tee branch length (mm)",branchLength,setBranchLength)}{numberField("Tee branch OD (mm)",branchOd,setBranchOd)}{numberField("Tee branch wall (mm)",branchWall,setBranchWall)}{numberField("Tee nominal branch bore (mm)",branchBore,setBranchBore)}</div>
    <button onClick={()=>change(()=>addTee(d,seg.id,side,directionVector(),num(branchHalf,"run"),num(branchLength,"branch"),num(branchOd,"branch OD"),num(branchWall,"branch wall"),num(branchBore,"nominal bore")))}>Preview branch tee</button></details>
    <details ref={editSupport}><summary>Add or move a source support</summary>{numberField("Support station from EP1 (mm)",station,setStation)}
    <label>Support kind<select aria-label="Draft support kind" value={supportKind} onChange={e=>{const k=e.target.value as SupportEdit["kind"];setSupportKind(k);setUnilateral(k==="REST");}}>{["REST","GUIDE","LINESTOP","ANCHOR","SPRING"].map(k=><option key={k}>{k}</option>)}</select></label>
    <label><input type="checkbox" checked={unilateral} disabled={["GUIDE","LINESTOP","ANCHOR"].includes(supportKind)} onChange={e=>setUnilateral(e.target.checked)}/> One-way (source declaration)</label>
    <div className="uxml-vector">{numberField("Gap (mm; blank or null allowed)",gap,setGap)}{numberField("Stiffness (N/mm; blank or null allowed)",stiffness,setStiffness)}</div>
    <button onClick={()=>change(()=>addSupport(d,seg.id,{kind:supportKind,stationMm:num(station,"station"),unilateral,gap:quantity(gap,"gap"),stiffness:quantity(stiffness,"stiffness")}))}>Preview add support</button>
    <label>Existing support to move<select aria-label="Existing support to move" value={moveId} onChange={e=>{setMoveId(e.target.value);const h=d.supports.find(q=>q.id===e.target.value)?.acceptedHost;setStation(String(h?.stationMm??""));}}><option value="">Choose support</option>{d.supports.map(s=><option key={s.id} value={s.id}>{s.id} · {s.kind}</option>)}</select></label><button disabled={!moveId} onClick={()=>change(()=>moveSupport(d,moveId,seg.id,num(station,"station")))}>Preview support move</button></details>
   </fieldset>}
   <details><summary>Support records ({d.supports.length}; {d.supports.filter(s=>!s.acceptedHost).length} unresolved)</summary><div className="uxml-scroll">{d.supports.map(s=><div key={s.id}>{supportInfo(s)}<button onClick={()=>{setSelected(s.componentId);setSelectedRow(s.id+"#0");}}>Inspect {s.id}</button></div>)}</div></details>
   <details><summary>Display-only and diagnostic records ({unsupported.length} components; {d.diagnostics.length} diagnostics)</summary><div className="uxml-scroll">{d.diagnostics.map((x,i)=><p key={i}>{x.code} · {x.recordId||"document"} · {x.field} · {x.fix}</p>)}</div></details>
   <div className="local-actions"><button onClick={()=>download(d.source.fileName,loaded!.original)}>Download original UXML</button><button onClick={()=>download("cfdei-geometry-draft.json",new Blob([JSON.stringify(d,null,2)],{type:"application/json"}))}>Export geometry draft JSON</button><button disabled={!d.revision||!!d.exportLocks.length} onClick={exportEdited}>Export edited UXML</button></div>
   {!!d.exportLocks.length&&<div data-uxml-export-lock><strong>Edited UXML export blocked</strong><ul>{d.exportLocks.map(x=><li key={x}>{x}</li>)}</ul><p>Original bytes and geometry JSON remain available.</p></div>}
  </>}
  {menu&&<CanvasContextMenu title={menu.object.rowId?"Source support row":menu.object.endpoint?menu.object.endpoint+" endpoint":"Geometry element"} anchor={menu.anchor} items={contextItems(menu.object)} onClose={()=>setMenu(null)}/>}
 </section>;
}
