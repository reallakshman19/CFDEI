import {EngineeringCanvasViewport} from "./SvgEngineeringCanvas";
import {useEffect,useRef,useState,type KeyboardEvent} from "react";
import type {FieldValues} from "../engineering/values";
import {canonicalValue,displayValue,inputDisplayUnit} from "../engineering/workbenchPresentation";
import {CanvasContextMenu,menuFromPointer,menuFromControl,menuKey,type CanvasMenuAnchor} from "./CanvasContextMenu";

const fields=[
 ["od_m","Pipe OD"],["wall_m","Wall thickness"],["id_m","Reported ID"],["span_m","Unsupported span"],
 ["density_kg_m3","Fluid density"],["velocity_m_s","Velocity"]
] as const;
export type ScalarKey=typeof fields[number][0];
const labelFor=(key:ScalarKey)=>fields.find(f=>f[0]===key)![1];
function unitFor(key:ScalarKey,values:FieldValues,eng:boolean){
 const display=eng?inputDisplayUnit("FIT",key,values):undefined;
 const us=values.units==="US";
 return {display,symbol:display?.symbol??(key==="density_kg_m3"?(us?"lb/ft³":"kg/m³"):key==="velocity_m_s"?(us?"ft/s":"m/s"):key==="span_m"?(us?"ft":"m"):(us?"in":"m"))};
}
const textFor=(key:ScalarKey,values:FieldValues,eng:boolean)=>{const u=unitFor(key,values,eng);return u.display?displayValue(values[key],u.display):String(values[key]??"");};
const fingerprint=(v:FieldValues)=>JSON.stringify(Object.entries(v).filter(([,x])=>x!==undefined).sort(([a],[b])=>a.localeCompare(b)));
type History={before:FieldValues;after:FieldValues;key:ScalarKey};
export function FitScalarCanvas({values,engineeringUnits,sourceBound,activeAdoption,onEdit,onInspect}:{values:FieldValues;engineeringUnits:boolean;sourceBound:boolean;activeAdoption:boolean;onEdit:(next:FieldValues)=>void;onInspect:(key:ScalarKey)=>void}){
 const [editor,setEditor]=useState<{key:ScalarKey;initial:string;draft:string;basis:string;trigger:HTMLElement|SVGElement}|null>(null);
 const [menu,setMenu]=useState<{key:ScalarKey;anchor:CanvasMenuAnchor}|null>(null);
 const [history,setHistory]=useState<History[]>([]),[redo,setRedo]=useState<History[]>([]),[notice,setNotice]=useState("");
 const editRef=useRef<HTMLInputElement>(null),editorRef=useRef<HTMLDivElement>(null);
 const fp=fingerprint(values),basis=fp+"|"+engineeringUnits;
 const before=history[history.length-1],next=redo[redo.length-1];
 const canUndo=!!before&&fingerprint(before.after)===fp,canRedo=!!next&&fingerprint(next.before)===fp;
 useEffect(()=>{if(editor&&editor.basis!==basis){setEditor(null);setNotice("Preview cancelled: case inputs or display units changed.");}},[basis,editor]);
 useEffect(()=>{if(editor)editRef.current?.focus();},[editor?.key,editor?.trigger]);
 function open(key:ScalarKey,trigger:HTMLElement|SVGElement){const initial=textFor(key,values,engineeringUnits);setEditor({key,initial,draft:initial,basis,trigger});setNotice("");}
 function cancel(){const trigger=editor?.trigger;setEditor(null);if(trigger?.isConnected)trigger.focus();}
 function commit(){
  if(!editor||editor.basis!==basis||invalid)return;
  if(editor.draft===editor.initial){cancel();setNotice("No input change; current result retained.");return;}
  const u=unitFor(editor.key,values,engineeringUnits),candidate=u.display?canonicalValue(editor.draft,u.display):editor.draft;
  const after={...values,[editor.key]:candidate};
  if(fingerprint(after)===fp){cancel();return;}
  setHistory(old=>[...(canUndo?old:[]).slice(-14),{before:{...values},after,key:editor.key}]);setRedo([]);
  onEdit(after);cancel();setNotice("Scalar input applied. Recalculate; previous adopted evidence is not restored by undo.");
 }
 function undo(){if(!canUndo||!before)return;setEditor(null);setHistory(h=>h.slice(0,-1));setRedo(h=>[...h,before]);onEdit({...before.before});setNotice("Scalar values restored. Review and recalculate; adoption is not restored.");}
 function reapply(){if(!canRedo||!next)return;setEditor(null);setRedo(h=>h.slice(0,-1));setHistory(h=>[...h,next]);onEdit({...next.after});setNotice("Scalar edit redone; recalculate.");}
 const invalid=!!editor&&editor.draft!==""&&(editor.draft.trim()===""||!Number.isFinite(Number(editor.draft))||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(editor.draft.trim())||(editor.key==="velocity_m_s"?Number(editor.draft)<0:Number(editor.draft)<=0));
 const number=(key:ScalarKey)=>{const v=values[key];return v===undefined||String(v).trim()===""?NaN:Number(v);};
 const od=number("od_m"),wall=number("wall_m"),span=number("span_m"),spanSame=values.units==="US"?span*12:span;
 const valid=Number.isFinite(od)&&Number.isFinite(wall)&&Number.isFinite(spanSame)&&od>2*wall&&wall>0&&spanSame>0;
 const scale=valid?Math.min(402/spanSame,96/od):1;
 const realWidth=valid?spanSame*scale:400,realHeight=valid?od*scale:34;
 const proportion=valid&&realWidth>=48&&realHeight>=5;
 const w=proportion?realWidth:400,h=proportion?realHeight:34,x=260-w/2,y=112-h/2;
 const readout=(key:ScalarKey)=>{const v=textFor(key,values,engineeringUnits);return v? v+" "+unitFor(key,values,engineeringUnits).symbol:"not entered";};
 const badge=(key:ScalarKey,bx:number,by:number,width:number)=>{
  const active=editor?.key===key;
  return <g key={key} role="button" tabIndex={0} aria-label={"Edit "+labelFor(key)+" on canvas"} data-scalar-hotspot={key} data-selected={active?"yes":"no"} className="scalar-hotspot"
   onClick={e=>open(key,e.currentTarget)} onContextMenu={e=>setMenu({key,anchor:menuFromPointer(e)})}
   onKeyDown={(e:KeyboardEvent<SVGGElement>)=>{if(menuKey(e)){e.preventDefault();setMenu({key,anchor:menuFromControl(e.currentTarget)});}else if(e.key==="Enter"||e.key===" "){e.preventDefault();open(key,e.currentTarget);}}}>
    <rect x={bx} y={by} width={width} height="34" rx="5"/><text x={bx+8} y={by+13} className="scalar-badge-name">{labelFor(key)}</text><text x={bx+8} y={by+27} className="scalar-badge-value">{readout(key).slice(0,27)}</text><title>{labelFor(key)}: {readout(key)}. Open exact editor.</title>
  </g>;
 };
 return <div className="fit-scalar-canvas" data-fit-scalar-canvas>
   <div className="canvas-caption"><strong>Scalar span · input schematic</strong><span>{proportion?"Longitudinal scale follows entered dimensions":"Not to scale · dimensions absent or exaggerated"}</span></div>
   <EngineeringCanvasViewport workspace="scalar" fitView={{x:0,y:0,width:520,height:246}} labels={{zoomIn:"Zoom pipe span in",zoomOut:"Zoom pipe span out",fit:"Fit pipe span",left:"Pan pipe span left",right:"Pan pipe span right",up:"Pan pipe span up",down:"Pan pipe span down"}} label="Interactive scalar pipe span">
    <rect x="1" y="1" width="518" height="244" rx="7" className="canvas-sheet"/>
    <rect x={x} y={y} width={w} height={h} rx={Math.min(4,h/3)} fill="#294660" stroke="#8ab7d6" strokeWidth="1.5"/>
    <line x1={x} y1="112" x2={x+w} y2="112" stroke="#d6e5f0" strokeDasharray="7 5" opacity=".65"/>
    <path d={`M${x} ${y-8}v${h+16} M${x+w} ${y-8}v${h+16} M${x} 164H${x+w}`} fill="none" stroke="#94a3b8"/>
    <text x={x} y={Math.max(55,y-12)} className="scalar-axis">EP1</text><text x={x+w} y={Math.max(55,y-12)} textAnchor="end" className="scalar-axis">EP2</text>
    {badge("od_m",16,12,156)}{badge("wall_m",182,12,156)}{badge("id_m",348,12,156)}
    {badge("span_m",16,183,156)}{badge("density_kg_m3",182,183,156)}{badge("velocity_m_s",348,183,156)}
    <text x="260" y="237" textAnchor="middle" className="scalar-axis">Geometry / operating inputs · no restraint inferred</text>
   </EngineeringCanvasViewport>
   <div className="local-actions canvas-history"><button disabled={!canUndo} onClick={undo}>Undo scalar edit</button><button disabled={!canRedo} onClick={reapply}>Redo scalar edit</button><button onClick={e=>setMenu({key:editor?.key??"span_m",anchor:menuFromControl(e.currentTarget)})}>Scalar actions ⋮</button></div>
   {notice&&<p role="status" data-scalar-edit-status>{notice}</p>}
   {editor&&<div ref={editorRef} className="canvas-precision-editor" role="region" aria-label="Canvas precision editor" data-scalar-editor={editor.key}
    onKeyDown={e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();cancel();}else if(e.key==="Enter"&&e.target===editRef.current){e.preventDefault();commit();}}}>
    <h4>{labelFor(editor.key)} · proposed value</h4>
    <label>{labelFor(editor.key)} ({unitFor(editor.key,values,engineeringUnits).symbol})<input ref={editRef} aria-label="Proposed canvas value" inputMode="decimal" value={editor.draft} onChange={e=>setEditor({...editor,draft:e.target.value})} aria-invalid={invalid||undefined}/></label>
    <p>Committed: {editor.initial||"not entered"} → Proposed: {editor.draft||"not entered"}. Apply edits the exact case field; existing solver validation remains authoritative.</p>
    {sourceBound&&<p className="case-risk">Changing bound geometry can remove the active UXML span; source history is retained.</p>}
    {activeAdoption&&<p className="case-risk">Input edits can invalidate adopted properties or modal frequency. Review before recalculation.</p>}
    {invalid&&<p role="alert">Enter a finite {editor.key==="velocity_m_s"?"nonnegative":"positive"} numeric value or leave blank.</p>}
    <div className="local-actions"><button onClick={commit} disabled={invalid}>Apply scalar change</button><button onClick={cancel}>Cancel scalar change</button></div>
   </div>}
   {menu&&<CanvasContextMenu title={labelFor(menu.key)} anchor={menu.anchor} onClose={()=>setMenu(null)} items={[
    {label:"Edit exact value…",run:()=>open(menu.key,menu.anchor.trigger)},
    {label:"Inspect input field",run:()=>onInspect(menu.key)}
   ]}/>}
 </div>;
}
