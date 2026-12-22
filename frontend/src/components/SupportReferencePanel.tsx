import {useEffect,useState} from "react";
import type {ImportedGeometry} from "../engineering/uxml/parse";
import type {LocalProject} from "../engineering/project";
import type {Method} from "../engineering/runner";
import {restoreGeometry} from "../engineering/uxml/storage";
import type {ViewMode} from "../engineering/geometry/supportGraphics";
import {SupportDiagram} from "./SupportDiagram";
import {SupportInspector} from "./SupportInspector";
export function SupportReferencePanel({geometry,onChange,modalEvidence,method,namedWorkspace=false}:{geometry:ImportedGeometry|null;onChange?:(next:ImportedGeometry)=>void;modalEvidence?:LocalProject["modal_evidence"];method?:Method;namedWorkspace?:boolean}){
 const [local,setLocal]=useState<ImportedGeometry|null>(null),d=(geometry??local)?.draft;
 const [mode,setMode]=useState<ViewMode>("Isometric"),[selected,setSelected]=useState(""),[row,setRow]=useState(""),[error,setError]=useState("");
 useEffect(()=>{setSelected(d?.supports[0]?.componentId??"");setRow("");},[d?.id,d?.revision]);
 const support=d?.supports.find(x=>x.componentId===selected);
 const receipt=modalEvidence?.receipt,span=receipt?.scenario.span;
 const match=Boolean(d&&receipt&&d.id===receipt.scenario.geometryId&&d.revision===receipt.scenario.geometryRevision&&d.source.sha256===span?.sourceDigest);
 const observation=receipt?.status!=="completed"||!receipt.solution?"unassessed":modalEvidence?.application==="stale"?"stale":match?"geometry-matched-history":"unmatched-history";
 const separation=method==="FIP"||method==="FIP_EI"||method==="BRANCH_ACOUSTIC"?"This is a structural pipe bending mode, not an acoustic resonance or EI pulsation input.":method==="TW"||method==="TW_EI"?"This is a pipe bending mode, not the thermowell's mounted/dry/wet frequency.":"This structural pipe mode is contextual only; it is not an excitation, amplitude or load input.";
 async function restore(){try{const saved=await restoreGeometry();if(!saved){setError("No saved FIT geometry draft in this browser. Import UXML in FIT first.");return;}setLocal(saved);onChange?.(saved);setError("");}catch(e){setError(String(e));}}
 return <details className="connected-section support-reference" aria-label="Shared support geometry reference">
  <summary>Shared support geometry (read-only)</summary>
  <p>Observe the same UXML support graphics used by FIT. This does not populate this mechanism's scalar inputs or introduce solver conditions.</p>
  {!d?(namedWorkspace?<p>Open a named case with its stored source geometry, or import UXML in FIT.</p>:<button onClick={()=>void restore()}>Load saved support geometry</button>):<>
   <p data-shared-geometry-revision>{d.source.fileName} · revision {d.revision} · {d.supports.length} support records</p>
   <div className="local-actions">{(["Plan","Elevation","Isometric"] as const).map(x=><button key={x} aria-pressed={mode===x} onClick={()=>setMode(x)}>{x}</button>)}</div>
   <SupportDiagram draft={d} selected={selected} onSelect={setSelected} selectedRow={row} onSelectRow={setRow} mode={mode}/>
   <label>Source support<select aria-label="Shared source support" value={selected} onChange={e=>{setSelected(e.target.value);setRow("");}}>{d.supports.map(s=><option key={s.id} value={s.componentId}>{s.kind} · {s.id}</option>)}</select></label>
   {support&&<SupportInspector draft={d} support={support} rowId={row} onSelectRow={setRow} allowReview={false}/>}
  </>}
  {receipt&&<section className="engineering-receipt" aria-label="Separate FIT modal observation" data-fit-modal-observation={observation}>
   <h4>Separate FIT structural mode · observation only</h4>
   <p>{separation} No values are applied to this mechanism, and no response or compatibility assessment is inferred.</p>
   {observation==="unassessed"?<p>Last FIT modal attempt: {receipt.status}; no frequency available.</p>:<>
    <p>{observation==="geometry-matched-history"?"Same UXML identity/revision as this shared geometry; operating scenario belongs to its original FIT case only.":observation==="stale"?"Stale FIT scenario; rerun and review in FIT before use.":"Historical FIT result from a different or independent span; no geometry match established."}</p>
    <p>Recorded first mode <strong>{receipt.solution!.modeHz.toPrecision(7)} Hz</strong> · {receipt.scenario.massBasis.kind} · span {span!.lengthM.toPrecision(7)} m · plane ({[receipt.scenario.plane.x,receipt.scenario.plane.y,receipt.scenario.plane.z].map(x=>x.toPrecision(5)).join(", ")}) · geometry revision {receipt.scenario.geometryRevision}</p>
   </>}
   <p className="uxml-break">Source run {receipt.runId} · {receipt.solverRevision}. Return to FIT for a new calculation and explicit adoption.</p>
  </section>}
  {error&&<p role="alert">{error}</p>}
 </details>;
}
