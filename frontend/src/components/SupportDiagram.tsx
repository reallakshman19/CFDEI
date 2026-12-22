import {useMemo} from "react";
import type {GeometryDraft,PointMm} from "../engineering/uxml/model";
import {plus,scale} from "../engineering/uxml/model";
import {quantityLabel} from "../engineering/geometry/supportMapping";
import {compileDraftSupportGraphics,projectArrow,projectPoint,viewToward,SUPPORT_COLORS,type SupportGraphic,type Primitive,type ViewMode,type ScreenPoint} from "../engineering/geometry/supportGraphics";
function Arrow({base,tip,color,marker}:{base:ScreenPoint;tip:ScreenPoint;color:string;marker?:boolean}){
 const dx=tip.x-base.x,dy=tip.y-base.y,L=Math.max(.001,Math.hypot(dx,dy)),ux=dx/L,uy=dy/L,h=Math.min(8,L*.48),w=h*.48;
 const center={x:tip.x-ux*h,y:tip.y-uy*h};
 return <g stroke={color} strokeWidth="2" fill={color}><line x1={base.x} y1={base.y} x2={center.x} y2={center.y}/><polygon points={`${tip.x},${tip.y} ${center.x-uy*w},${center.y+ux*w} ${center.x+uy*w},${center.y-ux*w}`}/>{marker&&<circle cx={tip.x} cy={tip.y} r="2.5" fill="none"/>}</g>;
}
function DrawPrimitive({p,graphic,mode,xy,pxPerMm,index}:{p:Primitive;graphic:SupportGraphic;mode:ViewMode;xy:(v:PointMm)=>ScreenPoint;pxPerMm:number;index:number}){
 const color=SUPPORT_COLORS[graphic.family],anchor=xy(graphic.pointMm);
 if(p.kind==="arrow"){
   const projection=projectArrow(p,mode,xy,graphic.pointMm,graphic.odMm!,pxPerMm);
   if(projection.endOn){
     // Opposing end-on symbols would coincide in screen coordinates; move the
     // display badges apart without moving their audited world contact.
     const sign=projection.endOn==="toward"?1:-1,x=projection.tip.x+sign*7,y=projection.tip.y+(graphic.row.rowIndex%3)*10;
     return <g data-graphic-role={p.role} data-end-on={projection.endOn} data-contact-axial={String(p.axialContact)} data-physical-tip={p.physicalTipMm?JSON.stringify(p.physicalTipMm):"unestablished"}>
      <circle cx={x} cy={y} r="6" fill="#0f172a" stroke={color} strokeWidth="2"/>
      {sign>0?<circle cx={x} cy={y} r="2.5" fill={color}/>:<path d={`M${x-3},${y-3}L${x+3},${y+3}M${x-3},${y+3}L${x+3},${y-3}`} stroke={color} strokeWidth="1.6"/>}
     </g>;
   }
   return <g data-graphic-role={p.role} data-contact-axial={String(p.axialContact)} data-screen-lane={String(projection.screenLane)} data-physical-tip={p.physicalTipMm?JSON.stringify(p.physicalTipMm):"unestablished"}><Arrow base={projection.base} tip={projection.tip} color={color}/></g>;
 }
 if(p.kind==="coil"){
   const center=xy(p.centerMm),contact=xy(p.nominalContactMm),bracket=xy(p.bracketEndMm);
   const a=projectPoint(p.axis,mode),c=projectPoint(p.crossAxis,mode),an=Math.hypot(...a),cn=Math.hypot(...c);
   const u=an>.15?{x:a[0]/an,y:a[1]/an}:{x:0,y:-1};
   let v=cn>.15?{x:c[0]/cn,y:c[1]/cn}:{x:1,y:0};if(Math.abs(u.x*v.x+u.y*v.y)>.85)v={x:-u.y,y:u.x};
   const L=Math.max(19,p.lengthMm*pxPerMm),rad=Math.max(4,p.radiusMm*pxPerMm);
   const points=Array.from({length:11},(_,i)=>{const x=(i/10-.5)*L,y=i===0||i===10?0:(i%2?rad:-rad);return `${center.x+x*u.x+y*v.x},${center.y+x*u.y+y*v.y}`;});
   return <g data-graphic-role={p.role} data-spring-warning={String(p.warning)} stroke={color} fill="none" strokeWidth="2"><path d={`M ${contact.x} ${contact.y} L ${bracket.x} ${bracket.y}`}/><polyline points={points.join(" ")}/>{p.warning&&<text x={center.x+rad+5} y={center.y-4} fill="#fde68a" stroke="none" fontWeight="bold">!</text>}</g>;
 }
 if(p.kind==="axis-cue"){
   const a=xy(p.startMm),b=xy(p.endMm),d=projectPoint(p.direction,mode),n=Math.hypot(...d);
   return n>1e-6?<g data-graphic-role="UNRESOLVED_AXIS"><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeDasharray="3 3" strokeWidth="2"/></g>:<g data-graphic-role="UNRESOLVED_AXIS_END_ON"><circle cx={anchor.x} cy={anchor.y} r="8" stroke={color} fill="none" strokeDasharray="3 3"/></g>;
 }
 const x=anchor.x+9+index*5,y=anchor.y-12-graphic.row.rowIndex*10;
 return <g data-graphic-role="WARNING" stroke={color}><path d={`M${x},${y-8}L${x+8},${y+6}L${x-8},${y+6}Z`} fill="#0f172a" strokeWidth="1.8"/><text x={x} y={y+3} textAnchor="middle" stroke="none" fill={color} fontSize="11" fontWeight="bold">!</text><title>{p.reason}</title></g>;
}
const viewText:Record<ViewMode,string>={
 Plan:"Looking from +Z: +X right, +Y up, +Z toward viewer.",
 Elevation:"Looking from −Y: +X right, +Z up, +Y away from viewer.",
 Isometric:"Looking from +X/+Y/+Z: +X down-right, +Y down-left, +Z up."
};
const axisDefs=[{name:"+X",v:{x:1,y:0,z:0},color:"#fca5a5"},{name:"+Y",v:{x:0,y:1,z:0},color:"#86efac"},{name:"+Z",v:{x:0,y:0,z:1},color:"#93c5fd"}];
function OrientationCue({mode,selectedText}:{mode:ViewMode;selectedText?:string}){
 const view=viewToward(mode);
 return <div className="uxml-view-cue" data-view-orientation={mode}><svg viewBox="0 0 98 82" aria-hidden="true">
  {axisDefs.map(({name,v,color})=>{const [dx,dy]=projectPoint(v,mode),n=Math.hypot(dx,dy),depth=v.x*view.x+v.y*view.y+v.z*view.z;
   if(n<1e-8)return <g key={name} data-axis={name} data-axis-depth={depth>0?"toward":"away"}><circle cx="48" cy="42" r="5" fill="#0f172a" stroke={color} strokeWidth="2"/>{depth>0?<circle cx="48" cy="42" r="2" fill={color}/>:<path d="M45 39L51 45M51 39L45 45" stroke={color} strokeWidth="1.5"/>}<text x="60" y="55" fill={color} fontSize="11">{name}</text></g>;
   const tip={x:48+dx/n*26,y:42+dy/n*26};return <g key={name} data-axis={name} data-axis-direction={JSON.stringify([dx,dy])}><Arrow base={{x:48,y:42}} tip={tip} color={color}/><text x={tip.x+dx/n*9} y={tip.y+dy/n*9+4} fill={color} fontSize="11" textAnchor="middle">{name}</text></g>;
  })}
 </svg><div><strong>{mode} · X / Y / Z</strong><p>{viewText[mode]}</p><p>Canonical right-handed Z-up · mm · dot toward / cross away</p>{selectedText&&<p data-diagram-selected-row>{selectedText}</p>}</div></div>;
}
export function SupportDiagram({draft,selected,onSelect,selectedRow,onSelectRow,mode,showLabels=true,zoom=1}:{draft:GeometryDraft;selected:string;onSelect:(id:string)=>void;selectedRow?:string;onSelectRow?:(id:string)=>void;mode:ViewMode;showLabels?:boolean;zoom?:number}){
 const graphics=useMemo(()=>compileDraftSupportGraphics(draft),[draft]);
 const points=draft.anchors.map(a=>projectPoint(a.pointMm,mode));const [minX,maxX,minY,maxY]=points.reduce((a,p)=>[Math.min(a[0],p[0]),Math.max(a[1],p[0]),Math.min(a[2],p[1]),Math.max(a[3],p[1])],[0,1,0,1]);
 const canvasScale=Math.max(1,zoom),width=740*canvasScale,height=430*canvasScale;
 const factor=Math.min(620/Math.max(1,maxX-minX),300/Math.max(1,maxY-minY))*zoom,offX=(width-(maxX-minX)*factor)/2,offY=(height-(maxY-minY)*factor)/2;
 const xy=(v:PointMm):ScreenPoint=>{const [a,b]=projectPoint(v,mode);return {x:(a-minX)*factor+offX,y:(b-minY)*factor+offY};};
 const selectedRowExists=graphics.some(x=>x.row.rowId===selectedRow);
 const groups=new Map<string,SupportGraphic[]>();for(const g of graphics){const arr=groups.get(g.row.supportId);if(arr)arr.push(g);else groups.set(g.row.supportId,[g]);}
 const prefixes=new Map<string,number>();for(const id of groups.keys()){const prefix=id.split(":")[0];prefixes.set(prefix,(prefixes.get(prefix)??0)+1);}
 const shortLabels=new Map([...groups.keys()].map((id,i)=>{const raw=id.split(":")[0];return [id,raw.length<=14&&prefixes.get(raw)===1?raw:`S${i+1}`];}));
 const selectedGraphic=graphics.find(g=>g.row.rowId===selectedRow);
 const selectedText=selectedGraphic?`Selected ${shortLabels.get(selectedGraphic.row.supportId)} · ${selectedGraphic.row.rowIndex===0?"Primary":"Additional "+selectedGraphic.row.rowIndex} ${selectedGraphic.row.sourceKind} · gap ${quantityLabel(selectedGraphic.row.gap,"gap")} · engagement not inferred`:undefined;
 const select=(g:SupportGraphic)=>{onSelect(g.row.componentId);onSelectRow?.(g.row.rowId);};
 return <><OrientationCue mode={mode} selectedText={selectedText}/><div className="uxml-viewport" role="region" aria-label="Scrollable piping geometry viewport" tabIndex={0}><svg viewBox={`0 0 ${width} ${height}`} style={{width:`${canvasScale*100}%`}} role="img" aria-label={mode+" normalized UXML piping geometry"} className="uxml-diagram">
  {draft.components.slice(0,5000).flatMap(c=>c.pathsMm.map((path,i)=><polyline key={c.id+":"+i} data-component-id={c.id} data-geometry-status={c.geometryStatus} points={path.map(v=>{const p=xy(v);return p.x+","+p.y;}).join(" ")} fill="none" stroke={c.id===selected?"#38bdf8":c.geometryStatus==="visual-corner-only"?"#fbbf24":c.geometryStatus==="display-only"?"#94a3b8":"#e2e8f0"} strokeDasharray={c.geometryStatus==="visual-corner-only"||c.geometryStatus==="display-only"?"6 4":undefined} strokeWidth={c.id===selected?5:3} strokeLinecap="round" onClick={()=>onSelect(c.id)}><title>{c.kind} {c.id} · {c.geometryStatus}</title></polyline>))}
  {[...groups].map(([id,group],groupIndex)=>{const first=group[0],anchor=xy(first.pointMm),active=first.row.componentId===selected;const short=shortLabels.get(id);return <g key={id} data-support-id={id}>
    <circle cx={anchor.x} cy={anchor.y} r={active?5:2.7} stroke="#cbd5e1" fill={first.row.host?"#0f172a":"#fb7185"} onClick={()=>select(first)} />
    {group.map((g,j)=><g key={g.row.rowId} data-support-row-id={g.row.rowId} data-family={g.family} data-mapping-state={g.row.host&&g.row.sourceDirectionQualified?"source-direction":"unresolved"} data-selected={String(selectedRow===g.row.rowId)}
     onClick={()=>select(g)} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(g);}else if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Home","End"].includes(e.key)){e.preventDefault();const i=graphics.findIndex(x=>x.row.rowId===g.row.rowId),next=e.key==="Home"?0:e.key==="End"?graphics.length-1:(i+(e.key==="ArrowLeft"||e.key==="ArrowUp"?-1:1)+graphics.length)%graphics.length;select(graphics[next]);const nodes=e.currentTarget.closest("svg")?.querySelectorAll<SVGGElement>("[data-support-row-id]");Array.from(nodes??[]).find(el=>el.getAttribute("data-support-row-id")===graphics[next].row.rowId)?.focus();}}} role="button" tabIndex={selectedRow===g.row.rowId||(!selectedRowExists&&groupIndex===0&&j===0)?0:-1} aria-label={g.label+" support row"}>
      <title>{g.label} · {g.warning?"review source warnings":"source direction only; not a solver restraint"}</title>
      {g.primitives.map((p,i)=><DrawPrimitive key={i} p={p} graphic={g} mode={mode} xy={xy} pxPerMm={factor} index={i}/>)}
      {selectedRow===g.row.rowId&&<circle cx={anchor.x} cy={anchor.y} r="10" fill="none" stroke="#7dd3fc" strokeDasharray="3 3"/>}
    </g>)}
    {showLabels&&<text x={anchor.x+10} y={anchor.y+15} fill="#e2e8f0" fontSize="10" stroke="#0f172a" strokeWidth="2.5" paintOrder="stroke" onClick={()=>select(first)}>{short}{group.length>1?" +"+(group.length-1):""}<title>{id}</title></text>}
  </g>;})}
  <text x="14" y="22" fill="#cbd5e1" fontSize="13">{mode} · canonical Z-up mm · {graphics.length} source restraint rows</text>
 </svg></div><p className="uxml-legend">Arrows = reaction cues · circles = end-on · ! = unresolved / warning · display offsets ≠ restraints</p></>;
}
