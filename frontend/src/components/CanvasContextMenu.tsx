import {useLayoutEffect,useRef,useState,type KeyboardEvent,type MouseEvent} from "react";
import {createPortal} from "react-dom";

export type CanvasMenuAnchor={x:number;y:number;trigger:HTMLElement|SVGElement};
export type CanvasMenuItem={id?:string;label:string;disabled?:boolean;reason?:string;run:()=>void};
export function menuFromPointer(e:MouseEvent<HTMLElement|SVGElement>):CanvasMenuAnchor{
 e.preventDefault();e.stopPropagation();return {x:e.clientX,y:e.clientY,trigger:e.currentTarget};
}
export function menuFromControl(trigger:HTMLElement|SVGElement):CanvasMenuAnchor{
 const r=trigger.getBoundingClientRect();return {x:r.left,y:r.bottom,trigger};
}
export const menuKey=(e:KeyboardEvent)=>e.key==="ContextMenu"||(e.shiftKey&&e.key==="F10");

/** Accessible viewport-clamped context menu. Nothing is run on open. */
export function CanvasContextMenu({anchor,title,items,onClose}:{anchor:CanvasMenuAnchor;title:string;items:CanvasMenuItem[];onClose:()=>void}){
 const box=useRef<HTMLDivElement>(null),[place,setPlace]=useState({left:anchor.x,top:anchor.y});
 const callback=useRef(onClose);callback.current=onClose;
 function close(restore:boolean){callback.current();if(restore&&anchor.trigger.isConnected)anchor.trigger.focus();}
 useLayoutEffect(()=>{
   const el=box.current!,r=el.getBoundingClientRect();
   setPlace({left:Math.max(8,Math.min(anchor.x,innerWidth-r.width-8)),top:Math.max(8,Math.min(anchor.y,innerHeight-r.height-8))});
   (el.querySelector<HTMLElement>('button:not([disabled])')??el).focus();
   const outside=(e:PointerEvent)=>{if(!el.contains(e.target as Node)){callback.current();}};
   const resize=()=>close(true);
   document.addEventListener("pointerdown",outside,true);window.addEventListener("resize",resize);document.addEventListener("fullscreenchange",resize);
   return ()=>{document.removeEventListener("pointerdown",outside,true);window.removeEventListener("resize",resize);document.removeEventListener("fullscreenchange",resize);};
 },[anchor]);
 function navigate(e:KeyboardEvent){
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close(true);return;}
  if(e.key==="Tab"){e.preventDefault();close(true);return;}
  const buttons=Array.from(box.current?.querySelectorAll<HTMLButtonElement>("button:not([disabled])")??[]);
  if(!buttons.length)return;
  const idx=buttons.findIndex(b=>b===document.activeElement);
  if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)){e.preventDefault();const next=e.key==="Home"?0:e.key==="End"?buttons.length-1:(idx+(e.key==="ArrowUp"?-1:1)+buttons.length)%buttons.length;buttons[next]?.focus();}
 }
 return createPortal(<div ref={box} role="menu" aria-label={title} tabIndex={-1} className="canvas-context-menu" style={place} onKeyDown={navigate}>
  <strong>{title}</strong>
  {items.map(item=><button key={item.id??item.label} data-graph-command={item.id} role="menuitem" disabled={item.disabled} title={item.disabled?item.reason:undefined} onClick={()=>{close(true);item.run();}}>{item.label}{item.disabled&&item.reason&&<small>{item.reason}</small>}</button>)}
 </div>,document.fullscreenElement??document.body);
}
