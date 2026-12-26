import {ViewportFullscreen} from './ViewportFullscreen';
import {useCallback,useLayoutEffect,useRef,useState} from "react";
import type {KeyboardEvent,PointerEvent} from "react";
import {SvgEngineeringCanvas,zoomCanvas} from "./SvgEngineeringCanvas";
import {viewportInvScale,type ViewportSize} from "../workspace/engineeringViewport";
import {ScreenSpaceLabel,ScreenSpaceSymbol} from "./PipingGlyphs";
import {pointAtStation,projectedStation} from "../workspace/networkDocument";
import {blankModalRow,eligibleModalRows,type ModalForm,type ModalRowForm,type ModalSpanBasis} from "../engineering/modal/scenario";
import {quantityLabel,type SourceSupportRow} from "../engineering/geometry/supportMapping";
import type {ModalReceipt} from "../engineering/modal/pipeModes";
const start={x:75,y:132},end={x:685,y:132},initialView={x:0,y:0,width:760,height:250};
type Condition=ModalRowForm["condition"];
type Tool="select"|"pin"|"clamp"|"spring"|"move"|"free"|"source";
type Draft={kind:"add"|"edit"|"delete";row:ModalRowForm;binding:string};
type History={rowKey:string;spanKey:string;past:ModalRowForm[][];future:ModalRowForm[][]};
const fmt=(v:number)=>Number(v.toPrecision(8)).toString();
const finiteText=(s:string)=>s.trim()!==""&&Number.isFinite(Number(s));
const sourceStation=(r:SourceSupportRow,b:ModalSpanBasis)=>Math.max(0,Math.min(b.span.lengthM,r.host!.stationMm/1000-b.span.startStationM));
function rowStation(r:ModalRowForm,b:ModalSpanBasis,src:SourceSupportRow[]):number|null{
 if(r.source==="manual"){if(!finiteText(r.station))return null;const m=Number(r.station),L=b.span.lengthM,eps=1e-12*Math.max(1,L);if(Math.abs(m)<=eps)return 0;if(Math.abs(m-L)<=eps)return L;return m>=0&&m<=L?m:null;}
 const s=src.find(x=>x.rowId===r.source);return s?sourceStation(s,b):null;
}
function draftError(d:Draft,f:ModalForm,b:ModalSpanBasis,src:SourceSupportRow[]){
 if(d.kind==="delete")return f.rows.some(r=>r.id===d.row.id)?"":"Draft row is no longer present";
 if(d.kind==="add"&&f.rows.length>=9)return "Maximum 9 restraint rows";
 const s=rowStation(d.row,b,src);if(s===null)return "Enter an explicit station within 0 to "+fmt(b.span.lengthM)+" m, or select a current source row";
 if(s>0&&s<1e-4*b.span.lengthM||s<b.span.lengthM&&b.span.lengthM-s<1e-4*b.span.lengthM)return "Station too close to endpoint; use the exact endpoint";
 if(f.rows.some(r=>r.id!==d.row.id&&rowStation(r,b,src)!==null&&Math.abs(rowStation(r,b,src)!-s)<1e-4*b.span.lengthM))return "Coincident/near-coincident restraints: reconcile into one condition";
 if(!d.row.condition)return "Choose the equivalent restraint condition explicitly";
 if(d.row.condition==="spring"&&(!finiteText(d.row.stiffness)||Number(d.row.stiffness)<0))return "Enter non-negative spring stiffness; zero remains free";
 if(!d.row.basis.trim())return "Document the operating basis before applying this restraint draft";
 return "";
}
const keys=(e:KeyboardEvent<SVGGElement>,fn:()=>void)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();e.stopPropagation();fn();}};
const kindLabel=(k:Condition)=>k==="pin"?"Pin":k==="clamp"?"Clamp":k==="spring"?"Spring":"Unspecified";
function Glyph({condition,zero=false}:{condition:Condition;zero?:boolean}){
 return condition==="pin"?<><path d="M0 2 L-11 20 H11 Z"/><path d="M-15 24 H15"/></>:condition==="clamp"?<><path d="M0 -16 V25 M-10 -12 H10 M-10 -3 H10 M-10 6 H10 M-10 15 H10 M-10 24 H10"/></>:condition==="spring"?<><path d="M0 0 V5 L-7 9 L7 13 L-7 17 L7 21 L0 25 V30 M-12 32 H12"/>{zero&&<text x="12" y="20">0 · free</text>}</>:<circle r="8"/>;
}
export function FitRestraintCanvas({form,basis,receipt,current,onRows,onPreviewChange}:{form:ModalForm;basis:ModalSpanBasis|null;receipt:ModalReceipt|null;current:boolean;onRows:(rows:ModalRowForm[])=>void;onPreviewChange:(pending:boolean)=>void}){
 const [tool,setTool]=useState<Tool>("select"),[snap,setSnap]=useState("0.1"),[exact,setExact]=useState(""),[view,setView]=useState(initialView),[size,setSize]=useState<ViewportSize>({width:760,height:250}),[draft,setDraft]=useState<Draft|null>(null),[selected,setSelected]=useState(""),[source,setSource]=useState(""),[message,setMessage]=useState(""),[history,setHistory]=useState<History|null>(null),[problem,setProblem]=useState("");
 const onSize=useCallback((n:ViewportSize)=>setSize(v=>Math.abs(v.width-n.width)<1&&Math.abs(v.height-n.height)<1?v:n),[]);
 const invScale=viewportInvScale(view,size);
 const root=useRef<HTMLElement|null>(null),focus=useRef<HTMLButtonElement|null>(null),prior=useRef<HTMLElement|null>(null),restore=useRef(false),drag=useRef<{id:string;x:number;y:number}|null>(null);
 const L=basis?.span.lengthM,src=basis?eligibleModalRows(basis):[],spanKey=JSON.stringify([basis?.geometryId,basis?.geometryRevision,basis?.span,basis?.sectionSI],(_,v)=>typeof v==="number"&&Number.isFinite(v)?Number(v.toPrecision(12)):v),rowKey=JSON.stringify(form.rows),binding=JSON.stringify([form.revision,spanKey]);
 const currentHistory=history?.rowKey===rowKey&&history.spanKey===spanKey?history:null;
 const validDraft=draft?.binding===binding?draft:null,err=validDraft&&basis?draftError(validDraft,form,basis,src):"",sel=form.rows.find(r=>r.id===selected);
 const selStation=sel&&basis?rowStation(sel,basis,src):null,chosen=src.find(r=>r.rowId===source);
 useLayoutEffect(()=>{onPreviewChange(!!validDraft);},[!!validDraft,onPreviewChange]);
 useLayoutEffect(()=>{if(draft&&!validDraft){setDraft(null);setProblem("Span or scenario changed; graphical preview discarded.");}if(history&&!currentHistory)setHistory(null);},[binding,draft,history,currentHistory,validDraft]);
 useLayoutEffect(()=>{if(validDraft){focus.current?.focus();return;}if(restore.current){restore.current=false;const f=prior.current;prior.current=null;if(f?.isConnected&&!f.matches(":disabled"))f.focus();else root.current?.querySelector<HTMLButtonElement>('[data-v1-tool="select"]')?.focus();}},[validDraft?.binding,validDraft?.kind,validDraft?.row.id]);
 function open(kind:Draft["kind"],row:ModalRowForm){if(!basis)return;prior.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setProblem("");setDraft({kind,row,binding});}
 function cancel(){setDraft(null);setTool("select");setProblem("");setMessage("Graphical edit cancelled; current scenario retained.");restore.current=true;drag.current=null;}
 function choose(t:Tool){if(validDraft)return;setTool(t);setMessage("");setProblem("");}
 function nextId(){let n=form.revision+1,id="r"+n;while(form.rows.some(r=>r.id===id))id="r"+(++n);return id;}
 function stageAt(station:number){if(!basis)return;const L=basis.span.lengthM,eps=1e-12*Math.max(1,L);if(Math.abs(station)<=eps)station=0;else if(Math.abs(station-L)<=eps)station=L;if(!Number.isFinite(station)||station<0||station>L){setProblem("Station is outside the selected span.");return;}
  setExact(fmt(station));if(tool==="pin"||tool==="clamp"||tool==="spring")open("add",{...blankModalRow(nextId()),condition:tool,station:String(station)});
  else if(tool==="move"&&sel?.source==="manual")open("edit",{...sel,station:String(station)});
  else if(tool==="free"){const r=form.rows.find(r=>rowStation(r,basis,src)===station&&(station===0||station===basis.span.lengthM));if(r)open("delete",r);else setMessage("Free endpoint: no restraint row to remove. No boundary condition inferred.");}
  else setMessage("Selected station "+fmt(station)+" m. Choose a restraint tool to place a draft.");
 }
 function clicked(p:{x:number;y:number}){if(!basis||validDraft||tool==="source")return;if(!finiteText(snap)||Number(snap)<0){setProblem("Enter a non-negative snap step in metres.");return;}
  if(p.y<start.y-24||p.y>start.y+24||p.x<start.x-18||p.x>end.x+18)return;
  const exactEnd=Math.abs(p.x-start.x)<=7?0:Math.abs(p.x-end.x)<=7?basis.span.lengthM:null;
  stageAt(exactEnd??projectedStation(start,end,p,basis.span.lengthM,Number(snap)));
 }
 function pickRow(r:ModalRowForm){if(validDraft)return;setSelected(r.id);const s=basis?rowStation(r,basis,src):null;if(s!==null)setExact(fmt(s));setMessage("Selected "+kindLabel(r.condition)+" "+r.id+"; use edit, move or remove preview.");}
 function selectSource(r:SourceSupportRow){if(validDraft||!basis)return;setSource(r.rowId);setTool("source");setExact(fmt(sourceStation(r,basis)));setMessage("Source row selected; no restraint is adopted until reviewed.");}
 function commitRows(rows:ModalRowForm[]){setHistory({rowKey:JSON.stringify(rows),spanKey,past:[...(currentHistory?.past??[]),form.rows].slice(-30),future:[]});onRows(rows);}
 function commit(){if(!validDraft||!basis||err||validDraft.binding!==binding)return;const r=validDraft.row;commitRows(validDraft.kind==="add"?[...form.rows,r]:validDraft.kind==="delete"?form.rows.filter(x=>x.id!==r.id):form.rows.map(x=>x.id===r.id?r:x));setSelected(validDraft.kind==="delete"?"":r.id);setDraft(null);setTool("select");setMessage("Scenario draft changed; explicit engagement and rerun required. Source geometry unchanged.");restore.current=true;}
 function travel(redo:boolean){if(!currentHistory||validDraft)return;const stack=redo?currentHistory.future:currentHistory.past;if(!stack.length)return;const rows=stack[stack.length-1];setHistory({rowKey:JSON.stringify(rows),spanKey,past:redo?[...currentHistory.past,form.rows]:stack.slice(0,-1),future:redo?stack.slice(0,-1):[...currentHistory.future,form.rows]});onRows(rows);setSelected("");setMessage("New scenario revision; previous modal evidence not reactivated.");}
 function stageSource(){if(!chosen||!basis)return;open("add",{...blankModalRow(nextId()),source:chosen.rowId,station:""});}
 const xAt=(s:number)=>pointAtStation(start,end,L!,s).x;
 const mesh=current&&receipt?.status==="completed"?receipt.solution?.mesh:undefined;const last=mesh?.[mesh.length-1];
 const fullscreenRef=useRef<HTMLDivElement>(null);
 return <section ref={root} className="v1-fit-editor" aria-label="Graphical modal restraints" onKeyDown={e=>{if(e.key==="Escape"&&(draft||tool!=="select")){e.preventDefault();e.stopPropagation();cancel();}}}>
  <div className="v1-fit-heading"><h4>Place operating restraints on the span</h4><span className="v0-unassessed">{basis?fmt(L!)+" m · "+(basis.selected?"applied UXML":"manual straight span"):"Span unresolved"}</span></div>
  <p>One isolated span, one transverse plane. Select the UXML span in Geometry and Supports and explicitly apply it, or define the manual FIT span and tangent below. Source symbols are evidence only.</p>
  {basis&&<details className="v1-span-custody"><summary>Applied span register / evidence</summary><dl><dt>Selected segment</dt><dd>{basis.span.segmentId}</dd><dt>Host start / end (m)</dt><dd>{fmt(basis.span.startStationM)} / {fmt(basis.span.endStationM)}</dd><dt>OD / wall (m)</dt><dd>{fmt(basis.sectionSI.odM)} / {fmt(basis.sectionSI.wallM)}</dd><dt>Geometry revision</dt><dd>{basis.geometryId} · {basis.geometryRevision}</dd><dt>Source digest</dt><dd>{basis.span.sourceDigest??"Manual input; no source record"}</dd></dl><p>Geometry and Supports remains the physical span selector. Each selected span is an isolated calculation; no connected or governing network mode is implied.</p><button type="button" onClick={()=>{const target=root.current?.closest(".local-workbench")?.querySelector<HTMLElement>('[aria-label="Geometry element"]')??document.querySelector<HTMLElement>('[aria-label="Import local UXML"]');target?.focus();target?.scrollIntoView({block:"center"});}}>Review physical span selection</button></details>}
  <div className="v0-tools v1-fit-tools">{(["select","pin","clamp","spring","move","free","source"] as Tool[]).map(t=><button key={t} data-v1-tool={t} aria-pressed={tool===t} disabled={!basis||!!validDraft||t==="move"&&sel?.source!=="manual"||t==="source"&&!src.length} onClick={()=>choose(t)}>{({select:"Select",pin:"Place pin",clamp:"Place clamp",spring:"Place spring",move:"Move manual",free:"Free endpoint",source:"Source review"})[t]}</button>)}<label>Snap m<input aria-label="Modal SVG snap metres" disabled={!!validDraft} value={snap} onChange={e=>setSnap(e.target.value)}/></label></div>
  <div className="v1-fit-grid"><div className="v0-canvas-panel cfdei-detail-canvas" ref={fullscreenRef}><div className="v0-viewport-tools"><ViewportFullscreen target={fullscreenRef}/><button onClick={()=>setView(v=>zoomCanvas(v,.8))}>Zoom restraint canvas in</button><button onClick={()=>setView(v=>zoomCanvas(v,1.25))}>Zoom restraint canvas out</button><button onClick={()=>setView(v=>({...v,x:v.x-v.width*.15}))}>Pan span left</button><button onClick={()=>setView(v=>({...v,x:v.x+v.width*.15}))}>Pan span right</button><button onClick={()=>setView(initialView)}>Fit restraint span</button></div>
   <SvgEngineeringCanvas workspace="fit-modal" label="FIT physical span restraint canvas" view={view} onViewChange={setView} onSize={onSize} panEnabled={tool==="select"} onPoint={clicked} onPointerRelease={(p,e)=>{const a=drag.current;drag.current=null;if(!a||!basis||validDraft||Math.hypot(e.clientX-a.x,e.clientY-a.y)<3)return;const r=form.rows.find(x=>x.id===a.id);if(r?.source==="manual"&&finiteText(snap)&&Number(snap)>=0)open("edit",{...r,station:String(projectedStation(start,end,p,L!,Number(snap)))});}} onPointerCancel={()=>{drag.current=null;}}>
   {!basis?<ScreenSpaceLabel x={380} y={125} invScale={invScale} textAnchor="middle">Resolve physical span, units, section and tangent to place restraints</ScreenSpaceLabel>:<>
    <line x1={start.x} y1={start.y} x2={end.x} y2={end.y} stroke="#7dd3fc" strokeWidth={6} vectorEffect="non-scaling-stroke" data-v1-pipe="true"/>
    {[0,.25,.5,.75,1].map((f,i)=><g key={i}><line x1={xAt(f*L!)} x2={xAt(f*L!)} y1={start.y+12*invScale} y2={start.y+22*invScale} stroke="#94a3b8" strokeWidth={1.5} vectorEffect="non-scaling-stroke"/></g>)}
    {last&&<polyline data-v1-mode-shape="current" fill="none" stroke="#67e8f9" strokeWidth={2.5} vectorEffect="non-scaling-stroke" points={last.nodesM.map((x,i)=>pointAtStation(start,end,receipt!.scenario.span.lengthM,x).x+","+(start.y-47*last.normalizedDisplacement[i])).join(" ")}/>}
    {src.map((r,i)=>{const x=xAt(sourceStation(r,basis)),y=24+(i%3)*22;return <g key={r.rowId} transform={`translate(${x},${y})`} className={"v1-source-glyph"+(source===r.rowId?" v1-selected":"")} role="button" tabIndex={validDraft?-1:0} aria-label={`Source ${r.supportId} row ${r.rowIndex+1}`} data-v1-source-row={r.rowId} onClick={e=>{e.stopPropagation();selectSource(r);}} onKeyDown={e=>keys(e,()=>selectSource(r))}><line y1={10*invScale} y2={start.y-y-10*invScale} strokeDasharray="4 4" strokeWidth={1.5} vectorEffect="non-scaling-stroke"/><path transform={`scale(${invScale})`} d="M0 -8 L8 0 L0 8 L-8 0Z"/></g>})}
    {form.rows.map(r=>{const s=rowStation(r,basis,src);if(s===null)return null;const gk=r.condition==='pin'?'REST':r.condition==='clamp'?'ANCHOR':r.condition==='spring'?'SPRING':'UNKNOWN';return <ScreenSpaceSymbol key={r.id} x={xAt(s)} y={start.y} invScale={invScale} kind={gk} color="#7dd3fc" selected={r.id===selected} status="declared" entityId={r.id} role="button" tabIndex={validDraft?-1:0} ariaLabel={kindLabel(r.condition)+" restraint "+r.id+" at "+fmt(s)+" m"} extraClass={"v1-restraint-glyph"+(r.id===selected?" v1-selected":"")} dataAttributes={{'data-v1-restraint':r.id,'data-v1-station':String(s)}} onClick={e=>{e.stopPropagation();pickRow(r);}} onKeyDown={e=>keys(e,()=>pickRow(r))} onPointerDown={(e:PointerEvent<SVGGElement>)=>{if(tool==="move"&&r.source==="manual"&&!validDraft){drag.current={id:r.id,x:e.clientX,y:e.clientY};e.currentTarget.setPointerCapture(e.pointerId);}}}/>})}
    {validDraft&&validDraft.kind!=="delete"&&rowStation(validDraft.row,basis,src)!==null&&<ScreenSpaceSymbol x={xAt(rowStation(validDraft.row,basis,src)!)} y={start.y} invScale={invScale} kind={validDraft.row.condition==='pin'?'REST':validDraft.row.condition==='clamp'?'ANCHOR':validDraft.row.condition==='spring'?'SPRING':'UNKNOWN'} color="#fbbf24" status="proposed" role="presentation" tabIndex={-1} extraClass="v1-draft-glyph"/>}
    <g data-layer="labels" pointerEvents="none">
     {[0,.25,.5,.75,1].map((f,i)=><ScreenSpaceLabel key={'tk:'+i} x={xAt(f*L!)} y={start.y} invScale={invScale} dyPx={38}>{fmt(f*L!)} m</ScreenSpaceLabel>)}
     <ScreenSpaceLabel x={380} y={start.y} invScale={invScale} dyPx={82}>Station from selected span start · {fmt(L!)} m (schematic)</ScreenSpaceLabel>
     <ScreenSpaceLabel x={start.x} y={start.y} invScale={invScale} dyPx={56}>Start</ScreenSpaceLabel>
     <ScreenSpaceLabel x={end.x} y={end.y} invScale={invScale} dyPx={56}>End</ScreenSpaceLabel>
     {src.map((r,i)=>{const x=xAt(sourceStation(r,basis)),y=24+(i%3)*22;return <ScreenSpaceLabel key={'sl:'+r.rowId} x={x} y={y} invScale={invScale} dxPx={x>620?-13:13} dyPx={4} textAnchor={x>620?"end":"start"}>{r.supportId} · {r.rowIndex+1}</ScreenSpaceLabel>})}
     {form.rows.map(r=>{const s=rowStation(r,basis,src);if(s===null||!(r.condition==="spring"&&finiteText(r.stiffness)&&Number(r.stiffness)===0))return null;return <ScreenSpaceLabel key={'zl:'+r.id} x={xAt(s)} y={start.y} invScale={invScale} dxPx={14} dyPx={20}>0 · free</ScreenSpaceLabel>})}
     {validDraft&&validDraft.kind!=="delete"&&rowStation(validDraft.row,basis,src)!==null&&<ScreenSpaceLabel x={xAt(rowStation(validDraft.row,basis,src)!)} y={start.y} invScale={invScale} dyPx={-19} fill="#fbbf24">PREVIEW</ScreenSpaceLabel>}
    </g>
   </>}
   </SvgEngineeringCanvas><p className="v0-legend">Amber dashed marker: uncommitted preview · muted diamond: source row · blue support: declared draft. {last?"Cyan curve: normalized mode shape, not displacement amplitude.":receipt?"Historical mode not overlaid; rerun current scenario.":"No mode calculated."}</p>
  </div><aside className="v0-inspector">{!validDraft&&<><h4>Exact station / selected restraint</h4><label>Station (m)<input aria-label="Modal SVG exact station m" inputMode="decimal" value={exact} disabled={!basis||!!validDraft} onChange={e=>setExact(e.target.value)}/></label><div className="local-actions"><button disabled={!basis||!!validDraft} onClick={()=>{if(!finiteText(exact)){setProblem("Enter explicit finite station");return;}stageAt(Number(exact));}}>Preview exact station</button><button disabled={!basis||!!validDraft} onClick={()=>stageAt(0)}>Start station</button><button disabled={!basis||!!validDraft} onClick={()=>stageAt(L!)}>End station</button></div>
   <label>Declared restraint<select aria-label="Select graphical modal restraint" value={selected} disabled={!!validDraft} onChange={e=>{const r=form.rows.find(x=>x.id===e.target.value);if(r)pickRow(r);else setSelected("");}}><option value="">Choose restraint</option>{form.rows.map(r=><option key={r.id} value={r.id}>{kindLabel(r.condition)} · {r.id} · {basis&&rowStation(r,basis,src)!==null?fmt(rowStation(r,basis,src)!):"unresolved"} m</option>)}</select></label>
   {sel&&<p>{sel.source==="manual"?"Manual independent support":"Source review · "+sel.source} · {selStation===null?"unresolved station":fmt(selStation)+" m"}</p>}
   <div className="local-actions"><button disabled={!basis||!sel||!!validDraft} onClick={()=>open("edit",sel!)}>Preview selected restraint edit</button><button disabled={!basis||!sel||!!validDraft} onClick={()=>open("delete",sel!)}>Preview remove restraint</button></div>
   {src.length>0&&<><label>Exact source row<select aria-label="Select graphical modal source row" disabled={!!validDraft} value={source} onChange={e=>{const r=src.find(x=>x.rowId===e.target.value);if(r)selectSource(r);else setSource("");}}><option value="">Choose source row</option>{src.map(r=><option key={r.rowId} value={r.rowId}>{r.supportId} · row {r.rowIndex+1} · {r.rawAxis??"axis not stated"}</option>)}</select></label>
   {chosen&&<p data-v1-source-review={chosen.rowId}>Source {chosen.supportId}, row {chosen.rowIndex+1} · {chosen.sourceKind} · {chosen.rawAxis??"axis not stated"} · station {fmt(sourceStation(chosen,basis!))} m · gap {quantityLabel(chosen.gap,"gap")} · stiffness {quantityLabel(chosen.stiffness,"stiffness")} · {chosen.sourceDirectionReason}. Host {chosen.host?.segmentId}, revision {chosen.geometryRevision}. No physical engagement inferred.</p>}
   <button disabled={!chosen||!!validDraft} onClick={stageSource}>Preview source restraint review</button></>}
   <div className="local-actions"><button disabled={!!validDraft||!currentHistory?.past.length} onClick={()=>travel(false)}>Undo graphical restraint</button><button disabled={!!validDraft||!currentHistory?.future.length} onClick={()=>travel(true)}>Redo graphical restraint</button></div>
  </>}
  {validDraft&&<div className="v0-preview" data-v1-modal-preview={validDraft.kind}><b>{validDraft.kind==="delete"?"Remove declared restraint":validDraft.kind==="add"?"Draft new restraint":"Draft restraint edit"} · {validDraft.row.id}</b>
   {validDraft.kind==="delete"?<p>Removes only this declared operating row, not the imported support or geometry. Current result will become stale.</p>:<div className="v1-draft-fields">
    {validDraft.row.source==="manual"?<label>Draft station (m)<input aria-label="Graphical draft station m" value={validDraft.row.station} onChange={e=>setDraft({...validDraft,row:{...validDraft.row,station:e.target.value}})}/></label>:<p>Source {validDraft.row.source} · fixed station {basis&&rowStation(validDraft.row,basis,src)!==null?fmt(rowStation(validDraft.row,basis,src)!):"unresolved"} m · {src.find(r=>r.rowId===validDraft.row.source)?.sourceDirectionReason}. Source station fixed by current accepted host; no geometry move.</p>}
    <label>Condition<select aria-label="Graphical draft condition" value={validDraft.row.condition} onChange={e=>setDraft({...validDraft,row:{...validDraft.row,condition:e.target.value as Condition}})}><option value="">Choose</option><option value="pin">Pin</option><option value="clamp">Clamp</option><option value="spring">Bilateral spring</option></select></label>
    {validDraft.row.condition==="spring"&&<label>Stiffness (N/m)<input aria-label="Graphical draft stiffness N/m" value={validDraft.row.stiffness} onChange={e=>setDraft({...validDraft,row:{...validDraft.row,stiffness:e.target.value}})}/></label>}
    <label>Operating basis<textarea aria-label="Graphical draft operating basis" value={validDraft.row.basis} onChange={e=>setDraft({...validDraft,row:{...validDraft.row,basis:e.target.value}})}/></label>
   </div>}{err&&<p role="alert">{err}</p>}<p>Apply changes the modal operating draft only; review and explicitly adopt the complete scenario before solving.</p><div className="local-actions"><button disabled={!!err} onClick={commit}>Apply graphical restraint</button><button ref={focus} onClick={cancel}>Cancel graphical restraint</button></div></div>}
  </aside></div>
  {problem&&<p role="alert">{problem}</p>}{current?<p role="status" className="v0-message">Current bounded modal receipt; pending previews do not change its scenario.</p>:message&&<p role="status" className="v0-message">{message}</p>}
 </section>;
}
