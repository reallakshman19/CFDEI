import type {ReactNode,MouseEvent,PointerEvent,KeyboardEvent} from "react";
import type {Point} from "../workspace/networkDocument";
export type CanvasView={x:number;y:number;width:number;height:number};
export const DEFAULT_CANVAS_VIEW:CanvasView={x:0,y:0,width:760,height:360};
export function zoomCanvas(v:CanvasView,f:number):CanvasView{
 const width=Math.max(80,Math.min(2e6,v.width*f)),height=width/v.width*v.height;return {x:v.x+(v.width-width)/2,y:v.y+(v.height-height)/2,width,height};
}
export function fitCanvasView(points:Point[]):CanvasView{
 if(!points.length)return DEFAULT_CANVAS_VIEW;
 const xs=points.map(p=>p.x),ys=points.map(p=>p.y),left=Math.min(...xs)-65,right=Math.max(...xs)+65,top=Math.min(...ys)-65,bottom=Math.max(...ys)+65;
 const width=Math.max(180,right-left,(bottom-top)*2),height=width/2;return {x:(left+right-width)/2,y:(top+bottom-height)/2,width,height};
}
// Uses actual SVG screen transform (native browser zoom and viewBox pan/zoom).
export function svgLocalPoint(svg:SVGSVGElement,clientX:number,clientY:number):Point{
 const ctm=svg.getScreenCTM();if(!ctm)throw Error("Canvas is not visible");
 const p=svg.createSVGPoint();p.x=clientX;p.y=clientY;const q=p.matrixTransform(ctm.inverse());if(!Number.isFinite(q.x)||!Number.isFinite(q.y))throw Error("Invalid canvas coordinate");return {x:q.x,y:q.y};
}
export function SvgEngineeringCanvas({view,label,children,onPoint,onPointerRelease,onPointerCancel,onKeyDown,workspace="network"}:{view:CanvasView;label:string;children:ReactNode;workspace?:"network"|"fit-modal"|"flare";onPoint?:(p:Point,event:MouseEvent<SVGSVGElement>)=>void;onPointerRelease?:(p:Point,event:PointerEvent<SVGSVGElement>)=>void;onPointerCancel?:()=>void;onKeyDown?:(event:KeyboardEvent<SVGSVGElement>)=>void}){
 return <svg className="v0-svg-canvas" data-svg-workspace={workspace==="network"?"true":undefined} data-fit-modal-canvas={workspace==="fit-modal"?"true":undefined} data-flare-canvas={workspace==="flare"?"true":undefined} viewBox={[view.x,view.y,view.width,view.height].join(" ")} role="group" aria-label={label} tabIndex={0}
  onClick={e=>onPoint?.(svgLocalPoint(e.currentTarget,e.clientX,e.clientY),e)} onPointerUp={e=>onPointerRelease?.(svgLocalPoint(e.currentTarget,e.clientX,e.clientY),e)} onPointerCancel={onPointerCancel} onKeyDown={onKeyDown}>
  {children}
 </svg>;
}
