import {lazy, Suspense, useState} from "react";
import type {FitModalProps} from "./FitModalPanel";

const FitModalPanelContent=lazy(()=>import("./FitModalPanel").then(m=>({default:m.FitModalPanelContent})));

// Keep the closed disclosure cheap. Mount the optional modal workbench only
// after it is requested; subsequent collapse does not unmount worker or draft.
export function FitModalPanel(props:FitModalProps){
 const [mounted,setMounted]=useState(false);
 return <details className="connected-section fit-modal" aria-label="FIT pipe-span modal solver"
   onToggle={e=>{if(e.currentTarget.open)setMounted(true);}}>
  <summary>Pipe-span modal solver (local FIT)</summary>
  {mounted&&<Suspense fallback={<p role="status">Preparing pipe-span modal solver…</p>}><FitModalPanelContent {...props}/></Suspense>}
 </details>;
}
