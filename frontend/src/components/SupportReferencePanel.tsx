import {useEffect,useState} from "react";
import type {ImportedGeometry} from "../engineering/uxml/parse";
import {restoreGeometry} from "../engineering/uxml/storage";
import type {ViewMode} from "../engineering/geometry/supportGraphics";
import {SupportDiagram} from "./SupportDiagram";
import {SupportInspector} from "./SupportInspector";
export function SupportReferencePanel({geometry,onChange}:{geometry:ImportedGeometry|null;onChange?:(next:ImportedGeometry)=>void}){
 const [local,setLocal]=useState<ImportedGeometry|null>(null),d=(geometry??local)?.draft;
 const [mode,setMode]=useState<ViewMode>("Isometric"),[selected,setSelected]=useState(""),[row,setRow]=useState(""),[error,setError]=useState("");
 useEffect(()=>{setSelected(d?.supports[0]?.componentId??"");setRow("");},[d?.id,d?.revision]);
 const support=d?.supports.find(x=>x.componentId===selected);
 async function restore(){try{const saved=await restoreGeometry();if(!saved){setError("No saved FIT geometry draft in this browser. Import UXML in FIT first.");return;}setLocal(saved);onChange?.(saved);setError("");}catch(e){setError(String(e));}}
 return <details className="connected-section support-reference" aria-label="Shared support geometry reference">
  <summary>Shared support geometry (read-only)</summary>
  <p>Observe the same UXML support graphics used by FIT. This does not populate this mechanism's scalar inputs or introduce solver conditions.</p>
  {!d?<button onClick={()=>void restore()}>Load saved support geometry</button>:<>
   <p data-shared-geometry-revision>{d.source.fileName} · revision {d.revision} · {d.supports.length} support records</p>
   <div className="local-actions">{(["Plan","Elevation","Isometric"] as const).map(x=><button key={x} aria-pressed={mode===x} onClick={()=>setMode(x)}>{x}</button>)}</div>
   <SupportDiagram draft={d} selected={selected} onSelect={setSelected} selectedRow={row} onSelectRow={setRow} mode={mode}/>
   <label>Source support<select aria-label="Shared source support" value={selected} onChange={e=>{setSelected(e.target.value);setRow("");}}>{d.supports.map(s=><option key={s.id} value={s.componentId}>{s.kind} · {s.id}</option>)}</select></label>
   {support&&<SupportInspector draft={d} support={support} rowId={row} onSelectRow={setRow} allowReview={false}/>}
  </>}
  {error&&<p role="alert">{error}</p>}
 </details>;
}
