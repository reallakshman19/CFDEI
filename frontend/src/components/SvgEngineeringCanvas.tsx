import {useEffect,useRef,type ReactNode,type MouseEvent,type PointerEvent,type KeyboardEvent} from "react";
import type {Point} from "../workspace/networkDocument";
import {fitViewport,zoomViewport,type ViewportBox,type ViewportSize} from '../workspace/engineeringViewport';
export type CanvasView=ViewportBox;
export const DEFAULT_CANVAS_VIEW:CanvasView={x:0,y:0,width:760,height:360};
export const zoomCanvas=(v:CanvasView,f:number)=>zoomViewport(v,f);
export const fitCanvasView=(points:Point[],aspect=2)=>points.length?fitViewport(points,aspect):DEFAULT_CANVAS_VIEW;
export function svgLocalPoint(svg:SVGSVGElement,clientX:number,clientY:number):Point{
 const ctm=svg.getScreenCTM();if(!ctm)throw Error("Canvas is not visible");
 const p=svg.createSVGPoint();p.x=clientX;p.y=clientY;const q=p.matrixTransform(ctm.inverse());if(!Number.isFinite(q.x)||!Number.isFinite(q.y))throw Error("Invalid canvas coordinate");return {x:q.x,y:q.y};
}
export function SvgEngineeringCanvas({view,label,children,onPoint,onPointerRelease,onPointerCancel,onKeyDown,workspace="network",onViewChange,onSize,onOrbit,panEnabled=true}:{view:CanvasView;label:string;children:ReactNode;workspace?:"network"|"fit-modal"|"flare";onPoint?:(p:Point,event:MouseEvent<SVGSVGElement>)=>void;onPointerRelease?:(p:Point,event:PointerEvent<SVGSVGElement>)=>void;onPointerCancel?:()=>void;onKeyDown?:(event:KeyboardEvent<SVGSVGElement>)=>void;onViewChange?:(fn:(v:CanvasView)=>CanvasView)=>void;onSize?:(size:ViewportSize)=>void;onOrbit?:(dx:number,dy:number)=>void;panEnabled?:boolean}){
 const ref=useRef<SVGSVGElement>(null),gesture=useRef<{id:number;x:number;y:number;orbit:boolean;moved:boolean}|null>(null),suppress=useRef(false);
 useEffect(()=>{const el=ref.current;if(!el)return;const wheel=(e:globalThis.WheelEvent)=>{if(!onViewChange)return;e.preventDefault();const anchor=svgLocalPoint(el,e.clientX,e.clientY);onViewChange(v=>zoomViewport(v,Math.exp(e.deltaY*.001),anchor));};el.addEventListener('wheel',wheel,{passive:false});return()=>el.removeEventListener('wheel',wheel)},[onViewChange]);
 useEffect(()=>{const el=ref.current;if(!el||!onSize)return;const ro=new ResizeObserver(()=>{const b=el.getBoundingClientRect();if(b.width>0&&b.height>0)onSize({width:b.width,height:b.height})});ro.observe(el);return()=>ro.disconnect()},[onSize]);
 return <svg ref={ref} className="v0-svg-canvas" data-svg-workspace={workspace==="network"?"true":undefined} data-fit-modal-canvas={workspace==="fit-modal"?"true":undefined} data-flare-canvas={workspace==="flare"?"true":undefined} viewBox={[view.x,view.y,view.width,view.height].join(" ")} role="group" aria-label={label} tabIndex={0}
  onPointerDown={e=>{const background=!(e.target as Element).closest('[data-network-entity],[data-v1-source-row],[data-v1-restraint],[role="button"]');if(onViewChange&&(e.button===1||e.shiftKey&&e.button===0||panEnabled&&background&&e.button===0)){gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,orbit:!!onOrbit&&e.button===0&&!e.shiftKey,moved:false};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault()}}}
  onPointerMove={e=>{const g=gesture.current;if(!g||g.id!==e.pointerId)return;const dx=e.clientX-g.x,dy=e.clientY-g.y;if(Math.hypot(dx,dy)<1)return;g.moved=true;g.x=e.clientX;g.y=e.clientY;if(g.orbit){onOrbit?.(dx,dy);return}const c=e.currentTarget.getScreenCTM();const scale=c?Math.hypot(c.a,c.b):1;onViewChange?.(v=>({...v,x:v.x-dx/scale,y:v.y-dy/scale}))}}
  onClick={e=>{if(suppress.current){suppress.current=false;return}onPoint?.(svgLocalPoint(e.currentTarget,e.clientX,e.clientY),e)}}
  onPointerUp={e=>{const g=gesture.current;if(g){gesture.current=null;suppress.current=g.moved;if(g.moved){onPointerCancel?.();requestAnimationFrame(()=>{suppress.current=false});return}}onPointerRelease?.(svgLocalPoint(e.currentTarget,e.clientX,e.clientY),e)}} onPointerCancel={()=>{gesture.current=null;suppress.current=false;onPointerCancel?.()}} onKeyDown={onKeyDown}>{children}</svg>;
}
