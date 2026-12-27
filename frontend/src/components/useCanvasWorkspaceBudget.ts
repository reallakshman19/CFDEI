import {useLayoutEffect,type RefObject} from 'react';
// Compute the drawing's actual remaining viewport budget from the measured
// workbench ribbon and global sticky chrome, never from nominal SVG dimensions.
// Relative top is invariant to page scrolling. Resize/layout changes are
// remeasured; no source geometry, camera state or selection is modified.
export function useCanvasWorkspaceBudget(stageRef:RefObject<HTMLElement|null>,rootSelector:string){
 useLayoutEffect(()=>{
  const stage=stageRef.current,root=stage?.closest<HTMLElement>(rootSelector);if(!stage||!root)return;
  let frame=0,last=-1;
  const measure=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{
   const box=root.getBoundingClientRect(),stageBox=stage.getBoundingClientRect();if(!box.width||!stageBox.width)return;
   const strip=document.querySelector<HTMLElement>('.uxg-navigation-strip'),dock=document.querySelector<HTMLElement>('.uxg-dock');
   const chrome=(strip?.getBoundingClientRect().height??0)+(dock?.getBoundingClientRect().height??0);
   // FitNetworkModalPanel aligns the section immediately below the navigation;
   // allow the alignment margin, section border and one-pixel safety allowance.
   const budget=Math.max(260,Math.floor(window.innerHeight-chrome-Math.max(0,stageBox.top-box.top)-8));
   if(budget!==last){last=budget;root.style.setProperty('--cfdei-canvas-budget',budget+'px')}
  })};
  const observer=new ResizeObserver(measure);observer.observe(root);const strip=document.querySelector('.uxg-navigation-strip'),dock=document.querySelector('.uxg-dock');if(strip)observer.observe(strip);if(dock)observer.observe(dock);
  window.addEventListener('resize',measure);measure();
  return()=>{cancelAnimationFrame(frame);observer.disconnect();window.removeEventListener('resize',measure);root.style.removeProperty('--cfdei-canvas-budget')};
 },[stageRef,rootSelector]);
}
