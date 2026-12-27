import {useLayoutEffect,useRef,useState,type ReactNode} from 'react';
export function CanvasFloatingForm({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const root=useRef<HTMLDivElement>(null),drag=useRef<{x:number;y:number;left:number;top:number}|null>(null);
 const [offset,Offset]=useState<{left:number;top:number}|null>(null);
 useLayoutEffect(()=>{
  const el=root.current!,parent=el.parentElement!,prior=document.activeElement instanceof HTMLElement?document.activeElement:null;
  const fit=()=>{const p=parent.getBoundingClientRect(),r=el.getBoundingClientRect(),top=Math.max(0,r.top),bottom=Math.min(innerHeight-40,p.bottom);el.style.setProperty('--cfdei-popup-max-height',Math.max(180,bottom-top-10)+'px')};
  const ro=new ResizeObserver(fit);ro.observe(parent);window.addEventListener('resize',fit);window.addEventListener('scroll',fit,{passive:true,capture:true});fit();
  el.querySelector<HTMLButtonElement>('header button')?.focus({preventScroll:true});
  return()=>{ro.disconnect();window.removeEventListener('resize',fit);window.removeEventListener('scroll',fit,true);if(prior?.isConnected)prior.focus({preventScroll:true})}
 },[]);

 return <div ref={root} className="cfdei-floating-form" role="dialog" aria-modal="false" aria-label={title} style={offset?{left:offset.left,top:offset.top,right:'auto'}:undefined}
 onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose()}}} onPointerDown={e=>e.stopPropagation()}>
  <header className="cfdei-floating-title" onPointerDown={e=>{if(e.button!==0||(e.target as Element).closest('button'))return;const box=root.current!.getBoundingClientRect(),parent=root.current!.parentElement!.getBoundingClientRect();drag.current={x:e.clientX,y:e.clientY,left:box.left-parent.left,top:box.top-parent.top};e.currentTarget.setPointerCapture(e.pointerId);e.preventDefault()}}
   onPointerMove={e=>{const d=drag.current,el=root.current;if(!d||!el)return;const box=el.getBoundingClientRect(),parent=el.parentElement!.getBoundingClientRect();Offset({left:Math.max(0,Math.min(parent.width-box.width,d.left+e.clientX-d.x)),top:Math.max(0,Math.min(parent.height-box.height,innerHeight-parent.top-box.height-40,d.top+e.clientY-d.y))})}}
   onPointerUp={()=>{drag.current=null}} onPointerCancel={()=>{drag.current=null}}>
   <strong>{title}</strong><button aria-label={'Close '+title} onClick={onClose}>×</button></header>
  <div className="cfdei-floating-body">{children}</div>
 </div>
}
