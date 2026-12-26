import {useEffect,useImperativeHandle,useRef,useState,type DragEventHandler,type KeyboardEvent,type MouseEvent,type PointerEvent,type PointerEventHandler,type ReactNode,type RefObject} from "react";
import type {Point} from "../workspace/networkDocument";
import {fitViewport,orthographic,viewportInvScale,viewportScreenPoint,zoomViewport,ISO_PITCH,ISO_YAW,type Orientation,type ViewportBox,type ViewportSize} from '../workspace/engineeringViewport';
export type CanvasView=ViewportBox;
export const DEFAULT_CANVAS_VIEW:CanvasView={x:0,y:0,width:760,height:360};
export const zoomCanvas=(v:CanvasView,f:number)=>zoomViewport(v,f);
export const fitCanvasView=(points:Point[],aspect=2)=>points.length?fitViewport(points,aspect):DEFAULT_CANVAS_VIEW;
export function svgLocalPoint(svg:SVGSVGElement,clientX:number,clientY:number):Point{
 const ctm=svg.getScreenCTM();if(!ctm)throw Error("Canvas is not visible");
 const p=svg.createSVGPoint();p.x=clientX;p.y=clientY;const q=p.matrixTransform(ctm.inverse());if(!Number.isFinite(q.x)||!Number.isFinite(q.y))throw Error("Invalid canvas coordinate");return {x:q.x,y:q.y};
}
export type TriadConfig={orientation:Orientation;yaw?:number;pitch?:number;onPreset?:(o:Orientation)=>void};
export function SvgEngineeringCanvas({
 view,label,children,onPoint,onPointerDownBackground,onPointerMoveCanvas,onPointerRelease,onPointerCancel,onPointerLeave,onKeyDown,
 onDragOver,onDrop,onDragLeave,workspace="network",onViewChange,onSize,onOrbit,panEnabled=true,triad,className='',svgRef,showCursorCoords,
}:{
 view:CanvasView;label:string;children:ReactNode;workspace?:"network"|"fit-modal"|"flare"|"direct"|"spatial";
 onPoint?:(p:Point,event:MouseEvent<SVGSVGElement>)=>void;
 onPointerDownBackground?:(p:Point,event:PointerEvent<SVGSVGElement>)=>void;
 onPointerMoveCanvas?:(p:Point,event:PointerEvent<SVGSVGElement>)=>void;
 onPointerRelease?:(p:Point,event:PointerEvent<SVGSVGElement>)=>void;
 onPointerCancel?:()=>void;
 onPointerLeave?:PointerEventHandler<SVGSVGElement>;
 onKeyDown?:(event:KeyboardEvent<SVGElement>)=>void;
 onDragOver?:DragEventHandler<SVGSVGElement>;
 onDrop?:DragEventHandler<SVGSVGElement>;
 onDragLeave?:DragEventHandler<SVGSVGElement>;
 onViewChange?:(fn:(v:CanvasView)=>CanvasView)=>void;
 onSize?:(size:ViewportSize)=>void;
 onOrbit?:(dx:number,dy:number)=>void;
 panEnabled?:boolean;
 triad?:TriadConfig;
 className?:string;
 svgRef?:RefObject<SVGSVGElement|null>;
 showCursorCoords?:boolean;
}){
 const innerRef=useRef<SVGSVGElement>(null);
 useImperativeHandle(svgRef,()=>innerRef.current!,[]);
 const [size,setSize]=useState<ViewportSize>({width:1000,height:560});
 const gesture=useRef<{id:number;x:number;y:number;orbit:boolean;moved:boolean}|null>(null),suppress=useRef(false);
 const [cursorPt,setCursorPt]=useState<Point|null>(null);

 useEffect(()=>{
  const el=innerRef.current;if(!el)return;
  const wheel=(e:globalThis.WheelEvent)=>{
   if(!onViewChange)return;
   e.preventDefault();
   const anchor=svgLocalPoint(el,e.clientX,e.clientY);
   onViewChange(v=>zoomViewport(v,Math.exp(e.deltaY*.001),anchor));
  };
  el.addEventListener('wheel',wheel,{passive:false});
  return()=>el.removeEventListener('wheel',wheel);
 },[onViewChange]);

 useEffect(()=>{
  const el=innerRef.current;if(!el)return;
  const update=()=>{const b=el.getBoundingClientRect();if(b.width>0&&b.height>0){const next={width:b.width,height:b.height};setSize(s=>Math.abs(s.width-next.width)<1&&Math.abs(s.height-next.height)<1?s:next);onSize?.(next);}};
  update();
  const ro=new ResizeObserver(update);ro.observe(el);
  return()=>ro.disconnect();
 },[onSize]);

 const invScale=viewportInvScale(view,size);
 const renderTriad=()=>{
  if(!triad)return null;
  const {x:cx,y:cy}=viewportScreenPoint(view,size,{x:42,y:size.height-42});
  const yaw=triad.yaw??ISO_YAW,pitch=triad.pitch??ISO_PITCH;
  const axes:[string,{x:number;y:number;z:number},string,Orientation][]=
   [['X',{x:1,y:0,z:0},'#f87171','front'],['Y',{x:0,y:1,z:0},'#4ade80','side'],['Z',{x:0,y:0,z:1},'#60a5fa','plan']];
  return <g transform={`translate(${cx},${cy}) scale(${invScale})`} className="cfdei-axis-triad" data-triad="true" aria-hidden={!triad.onPreset}>
   <circle r={30} fill="#0b1526cc" stroke="#334155" strokeWidth={1.2}/>
   {axes.map(([axis,vec,col,targetOrientation])=>{
    const p=orthographic(vec,triad.orientation,yaw,pitch);
    const len=Math.hypot(p.x,p.y);
    const px=len>1e-3?p.x*22:0,py=len>1e-3?p.y*22:0;
    const lx=len>1e-3?p.x*28:6,ly=len>1e-3?p.y*28:-6;
    return <g key={axis} className={triad.onPreset?'cfdei-triad-axis':undefined}
     role={triad.onPreset?'button':undefined} tabIndex={triad.onPreset?0:undefined} aria-label={triad.onPreset?`${axis} axis view`:undefined}
     onClick={triad.onPreset?e=>{e.stopPropagation();triad.onPreset!(targetOrientation);}:undefined}
     onKeyDown={triad.onPreset?e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();triad.onPreset!(targetOrientation);}}:undefined}>
     <line x1={0} y1={0} x2={px} y2={py} stroke={col} strokeWidth={2} strokeLinecap="round"/>
     <text x={lx} y={ly+3} textAnchor="middle" fontSize={10} fontWeight={700} fill={col}>{axis}</text>
    </g>;
   })}
   <g className={triad.onPreset?'cfdei-triad-axis':undefined} role={triad.onPreset?'button':undefined} tabIndex={triad.onPreset?0:undefined} aria-label={triad.onPreset?'Isometric view':undefined}
    onClick={triad.onPreset?e=>{e.stopPropagation();triad.onPreset!('iso');}:undefined}
    onKeyDown={triad.onPreset?e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();triad.onPreset!('iso');}}:undefined}><circle r={5} fill="#e2e8f0"/></g>
  </g>;
 };

 return <svg ref={innerRef} className={`v0-svg-canvas cfdei-cad-svg ${className}`.trim()}
  data-svg-workspace={workspace==="network"?"true":undefined}
  data-fit-modal-canvas={workspace==="fit-modal"?"true":undefined}
  data-flare-canvas={workspace==="flare"?"true":undefined}
  data-direct-canvas={workspace==="direct"?"true":undefined}
  data-spatial-canvas={workspace==="spatial"?"true":undefined}
  data-inv-scale={invScale.toFixed(6)}
  viewBox={[view.x,view.y,view.width,view.height].join(" ")} role="group" aria-label={label} tabIndex={0}
  onDragOver={onDragOver} onDrop={onDrop} onDragLeave={onDragLeave}
  onPointerLeave={e=>{setCursorPt(null);onPointerLeave?.(e);}}
  onPointerDown={e=>{
   const background=!(e.target as Element).closest('[data-network-entity],[data-author-entity],[data-spatial-entity],[data-v1-source-row],[data-v1-restraint],[data-triad],[role="button"]');
   const panGesture=!!onViewChange&&(e.button===1||(e.shiftKey&&e.button===0)||(panEnabled&&background&&e.button===0));
   if(panGesture){
    gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,orbit:!!onOrbit&&e.button===0&&!e.shiftKey,moved:false};
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
    return;
   }
   if(background&&e.button===0&&onPointerDownBackground){
    try{onPointerDownBackground(svgLocalPoint(e.currentTarget,e.clientX,e.clientY),e);}catch{/* ignore invalid coords */}
   }
  }}
  onPointerMove={e=>{
   const g=gesture.current;
   if(g&&g.id===e.pointerId){
    const dx=e.clientX-g.x,dy=e.clientY-g.y;
    if(Math.hypot(dx,dy)<1)return;
    g.moved=true;g.x=e.clientX;g.y=e.clientY;
    if(g.orbit){onOrbit?.(dx,dy);return;}
    const c=e.currentTarget.getScreenCTM();
    const scale=c?Math.hypot(c.a,c.b):1;
    onViewChange?.(v=>({...v,x:v.x-dx/scale,y:v.y-dy/scale}));
    return;
   }
   if(onPointerMoveCanvas||showCursorCoords){
    try{
     const pt=svgLocalPoint(e.currentTarget,e.clientX,e.clientY);
     if(showCursorCoords)setCursorPt(pt);
     onPointerMoveCanvas?.(pt,e);
    }catch{/* ignore */}
   }
  }}
  onClick={e=>{if(suppress.current){suppress.current=false;return}onPoint?.(svgLocalPoint(e.currentTarget,e.clientX,e.clientY),e)}}
  onPointerUp={e=>{
   const g=gesture.current;
   if(g){
    gesture.current=null;suppress.current=g.moved;
    if(g.moved){onPointerCancel?.();requestAnimationFrame(()=>{suppress.current=false});return;}
   }
   try{onPointerRelease?.(svgLocalPoint(e.currentTarget,e.clientX,e.clientY),e);}catch{/* ignore */}
  }}
  onPointerCancel={()=>{gesture.current=null;suppress.current=false;onPointerCancel?.()}}
  onKeyDown={onKeyDown}>
  {children}
  {renderTriad()}
  {showCursorCoords&&cursorPt&&(()=>{const q=viewportScreenPoint(view,size,{x:size.width-12,y:size.height-10});return <g transform={`translate(${q.x},${q.y}) scale(${invScale})`} pointerEvents="none">
   <rect x={-138} y={-16} width={136} height={18} rx={3} fill="#0b1526cc" stroke="#334155" strokeWidth={0.8}/>
   <text x={-70} y={-3} textAnchor="middle" fontSize={10} fill="#94a3b8">{`X:${Math.round(cursorPt.x)} Y:${Math.round(cursorPt.y)}`}</text>
  </g>})()}
 </svg>;
}
