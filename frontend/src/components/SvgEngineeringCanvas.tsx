import {useRef,useState,type ReactNode,type MouseEvent,type PointerEvent,type KeyboardEvent} from "react";
import type {Point} from "../workspace/networkDocument";
import {DEFAULT_CANVAS_VIEW,zoomCanvas,fitCanvasView,panCanvas,type CanvasView} from "../workspace/canvasViewport";
export {DEFAULT_CANVAS_VIEW,zoomCanvas,fitCanvasView,panCanvas,type CanvasView};
// Uses actual SVG screen transform (native browser zoom and viewBox pan/zoom).
export function svgLocalPoint(svg:SVGSVGElement,clientX:number,clientY:number):Point{
 const ctm=svg.getScreenCTM();if(!ctm)throw Error("Canvas is not visible");
 const p=svg.createSVGPoint();p.x=clientX;p.y=clientY;const q=p.matrixTransform(ctm.inverse());if(!Number.isFinite(q.x)||!Number.isFinite(q.y))throw Error("Invalid canvas coordinate");return {x:q.x,y:q.y};
}
type Props={view:CanvasView;label:string;children:ReactNode;workspace?:"network"|"fit-modal"|"flare"|"scalar"|"method";className?:string;onPoint?:(p:Point,event:MouseEvent<SVGSVGElement>)=>void;onPointerRelease?:(p:Point,event:PointerEvent<SVGSVGElement>)=>void;onPointerCancel?:()=>void;onKeyDown?:(event:KeyboardEvent<SVGSVGElement>)=>void;panMode?:boolean;onViewChange?:(v:CanvasView)=>void};
export function SvgEngineeringCanvas({view,label,children,onPoint,onPointerRelease,onPointerCancel,onKeyDown,workspace="network",className,panMode=false,onViewChange}:Props){
 const gesture=useRef<{id:number;x:number;y:number;view:CanvasView;inverse:DOMMatrix}|null>(null);
 function consume(e:PointerEvent<SVGSVGElement>){e.preventDefault();e.stopPropagation();}
 function startPan(e:PointerEvent<SVGSVGElement>){
  if(!panMode||e.button!==0||!onViewChange)return;consume(e);const matrix=e.currentTarget.getScreenCTM();if(!matrix)return;gesture.current={id:e.pointerId,x:e.clientX,y:e.clientY,view:{...view},inverse:matrix.inverse()};e.currentTarget.setPointerCapture(e.pointerId);
 }
 function movePan(e:PointerEvent<SVGSVGElement>){
  const g=gesture.current;if(!g||g.id!==e.pointerId||!onViewChange)return;consume(e);
  const from=new DOMPoint(g.x,g.y).matrixTransform(g.inverse),to=new DOMPoint(e.clientX,e.clientY).matrixTransform(g.inverse);
  onViewChange(panCanvas(g.view,from.x-to.x,from.y-to.y));
 }
 function endPan(e:PointerEvent<SVGSVGElement>,cancel=false){const g=gesture.current;if(!g||g.id!==e.pointerId)return;if(cancel)onViewChange?.(g.view);gesture.current=null;if(e.currentTarget.hasPointerCapture(e.pointerId))e.currentTarget.releasePointerCapture(e.pointerId);consume(e);}
 function keys(e:KeyboardEvent<SVGSVGElement>){
  if(panMode&&onViewChange&&e.target===e.currentTarget){let dx=0,dy=0;switch(e.key){case "ArrowLeft":dx=-view.width*.1;break;case "ArrowRight":dx=view.width*.1;break;case "ArrowUp":dy=-view.height*.1;break;case "ArrowDown":dy=view.height*.1;break;default:onKeyDown?.(e);return;}e.preventDefault();e.stopPropagation();onViewChange(panCanvas(view,dx,dy));return;}
  onKeyDown?.(e);
 }
 return <svg className={className??"v0-svg-canvas"} data-svg-workspace={workspace==="network"?"true":undefined} data-fit-modal-canvas={workspace==="fit-modal"?"true":undefined} data-flare-canvas={workspace==="flare"?"true":undefined} data-canvas-view={workspace} data-pan-mode={panMode?"yes":"no"} viewBox={[view.x,view.y,view.width,view.height].join(" ")} role="group" aria-label={label} tabIndex={0}
  onPointerDownCapture={startPan} onPointerMoveCapture={movePan} onPointerUpCapture={e=>endPan(e)} onPointerCancelCapture={e=>endPan(e,true)}
  onClickCapture={e=>{if(panMode){e.preventDefault();e.stopPropagation();}}}
  onClick={e=>{if(!panMode)onPoint?.(svgLocalPoint(e.currentTarget,e.clientX,e.clientY),e);}} onPointerUp={e=>{if(!panMode)onPointerRelease?.(svgLocalPoint(e.currentTarget,e.clientX,e.clientY),e);}} onPointerCancel={()=>{if(!panMode)onPointerCancel?.();}} onKeyDown={keys}>
  {children}
 </svg>;
}
type ViewportProps=Omit<Props,"view"|"panMode"|"onViewChange">&{view?:CanvasView;fitView:CanvasView;onViewChange?:(v:CanvasView)=>void;labels?:{zoomIn?:string;zoomOut?:string;fit?:string;left?:string;right?:string;up?:string;down?:string};step?:number};
/** Common viewport and tool controls for graph, section and scalar views.
 * All toolbar and drag operations update presentation only. The host owns
 * physical selection, geometry transactions, inspector and numerical methods. */
export function EngineeringCanvasViewport({view,fitView,onViewChange,labels={},step=.2,...props}:ViewportProps){
 const [local,setLocal]=useState(fitView),[pan,setPan]=useState(false);
 const active=view??local,change=onViewChange??setLocal;
 return <><div className="v0-viewport-tools cv-viewport-tools" aria-label="Diagram viewport">
  <button type="button" onClick={()=>change(zoomCanvas(active,.8))}>{labels.zoomIn??"Zoom in"}</button>
  <button type="button" onClick={()=>change(zoomCanvas(active,1.25))}>{labels.zoomOut??"Zoom out"}</button>
  <button type="button" onClick={()=>change({...fitView})}>{labels.fit??"Fit graph"}</button>
  <button type="button" aria-label={labels.left??"Pan left"} onClick={()=>change(panCanvas(active,-active.width*step,0))}>←</button>
  <button type="button" aria-label={labels.right??"Pan right"} onClick={()=>change(panCanvas(active,active.width*step,0))}>→</button>
  <button type="button" aria-label={labels.up??"Pan up"} onClick={()=>change(panCanvas(active,0,-active.height*step))}>↑</button>
  <button type="button" aria-label={labels.down??"Pan down"} onClick={()=>change(panCanvas(active,0,active.height*step))}>↓</button>
  <button type="button" aria-pressed={pan} onClick={()=>setPan(x=>!x)}>Pan drawing viewport</button>
  <output aria-label="Canvas scale">{Math.round(100*fitView.width/active.width)}%</output>
 </div><SvgEngineeringCanvas {...props} view={active} panMode={pan} onViewChange={change}/></>;
}
