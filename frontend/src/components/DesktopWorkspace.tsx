import {createContext,useContext,useState,type ReactNode} from 'react';
export type DesktopView='model'|'operating'|'review'|'results';
const Context=createContext(false);
export const useDesktopWorkspace=()=>useContext(Context);
export const DesktopWorkspaceProvider=Context.Provider;
export function WorkspaceDisclosure({title,children,initialOpen=false}:{title:string;children:ReactNode;initialOpen?:boolean}){
 const enabled=useDesktopWorkspace();
 // Legacy mode keeps the same controls in their original document order.
 // Compact mode only changes presentation, not owner state or solver inputs.
 const [open,setOpen]=useState(initialOpen);
 return enabled?<details className="uxg-disclosure" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>{title}</summary>{children}</details>:<>{children}</>;
}
export function jumpToWorkspaceAnchor(kind:'model'|'operating'|'review'){
 // Scope to the visible active workbench. Never navigate to the hidden scalar
 // calculator or a different project's similarly named field.
 const nodes=Array.from(document.querySelectorAll<HTMLElement>('[data-uxg-anchor]'));
 const visible=nodes.filter(x=>x.getClientRects().length>0&&!x.closest('[hidden]'));
 const el=(kind==='operating'?visible.find(x=>x.dataset.uxgAnchor===kind&&x instanceof HTMLDetailsElement):undefined)??visible.find(x=>x.dataset.uxgAnchor===kind)??(kind==='operating'?visible.find(x=>x.dataset.uxgAnchor==='inspector'):undefined);
 if(!el)return false;
 const hidden=el.closest('details:not([open])') as HTMLDetailsElement|null;
 if(hidden)hidden.open=true;
 if(el instanceof HTMLDetailsElement){el.open=true;const strip=document.querySelector<HTMLElement>('.uxg-navigation-strip');el.style.scrollMarginTop=Math.ceil((strip?.getBoundingClientRect().height??38)+8)+'px';}
 el.scrollIntoView({block:'start'});el.focus({preventScroll:true});if(kind==='operating'&&el instanceof HTMLButtonElement&&el.getAttribute('aria-pressed')==='false')el.click();return true;
}
export function DesktopModeBar({view,onView,children}:{view:DesktopView;onView:(v:DesktopView)=>void;children?:ReactNode}){
 const [hint,H]=useState('');
 return <div className="uxg-mode-bar" aria-label="Desktop workspace views"><div className="uxg-segments">{(['model','operating','review','results'] as const).map(v=><button key={v} type="button" aria-pressed={view===v} onClick={()=>{onView(v);H(v==='results'||jumpToWorkspaceAnchor(v)?'':'Open the relevant case or graph first.')}}>{v[0].toUpperCase()+v.slice(1)}</button>)}</div><button type="button" onClick={()=>{window.scrollTo({top:0,behavior:"auto"});document.querySelector<HTMLElement>(".uxg-setup-strip summary")?.focus({preventScroll:true})}}>Case / files</button>{children}{hint&&<span role="status">{hint}</span>}</div>;
}
