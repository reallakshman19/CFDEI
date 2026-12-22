import type {ImportedGeometry} from "../engineering/uxml/parse";
import {useCallback,useEffect,useState} from "react";
import {mechanisms,mechanismCases} from "../engineering/mechanisms";
import {readProject,type LocalDraft,type LocalProject} from "../engineering/project";
import {LocalEngineeringWorkbench} from "./LocalEngineeringWorkbench";

const families=["FIT","FIP","TW","AIV","TRANS","CAV_FLASH","SBC"];
const references=["MECH","REC","RS"];
const selections=[...families,...references,"all"];
export const familyFor=(method:LocalDraft["method"])=>mechanisms.find(m=>m.methods.includes(method))?.id??"all";
function initialSelection(draft?:LocalDraft|null){
  if(draft)return familyFor(draft.method);
  try{const id=sessionStorage.getItem("cfdei-mechanism");if(id&&selections.includes(id))return id;}catch{/* Optional storage */}
  return "FIT";
}

export function MechanismWorkbench({draft,screening=false,openNative,onCaseChange,openResults}:{draft?:LocalDraft|null;screening?:boolean;openNative?:()=>void;onCaseChange?:(p:LocalProject|null)=>void;openResults?:()=>void}){
  const [selected,setSelected]=useState(()=>screening?"FIT":initialSelection(draft));
  const [entry,setEntry]=useState<{sequence:number;focus?:"benchmark"|"inputs";draft?:LocalDraft}>({sequence:0,focus:draft?"inputs":undefined,draft:draft??undefined});
  const [importError,setImportError]=useState("");
  const [sharedGeometry,setSharedGeometry]=useState<ImportedGeometry|null>(null);
  const [fitObservation,setFitObservation]=useState<LocalProject["modal_evidence"]>();
  // Local-only observation of the last FIT run; it is never a field transfer.
  // A fresh/invalidated FIT case supersedes the earlier observation.
  const publishCase=useCallback((p:LocalProject|null)=>{
    onCaseChange?.(p);
    if(!screening&&p?.method==="FIT")setFitObservation(p.modal_evidence);
  },[onCaseChange,screening]);
  const idPrefix=screening?"screening-mechanism":"local-mechanism";
  const options=screening?selections.filter(x=>x!=="all"):selections;
  const mechanism=mechanisms.find(m=>m.id===selected);
  useEffect(()=>{if(!screening)try{sessionStorage.setItem("cfdei-mechanism",selected);}catch{}},[screening,selected]);
  const choose=(id:string)=>{
    setSelected(id);
    if(!screening)try{sessionStorage.setItem("cfdei-mechanism",id);}catch{/* Optional persistence. */}
  };
  const select=(id:string)=>{if(id===selected)return;choose(id);setEntry(e=>({sequence:e.sequence+1}));if(references.includes(id))onCaseChange?.(null);};
  const enter=(focus:"benchmark"|"inputs")=>setEntry(e=>({sequence:e.sequence+1,focus}));
  const importCase=async(file:File)=>{
    setImportError("");
    try{
      const imported=readProject(await file.text());
      // Ordinary cases always reopen in their actual engineering family;
      // only diagnostic methods without a family belong in Advanced.
      choose(familyFor(imported.method));
      setEntry(e=>({sequence:e.sequence+1,focus:"inputs",draft:imported}));
    }catch(error){setImportError(error instanceof Error?error.message:String(error));}
  };
  return <section className="mechanism-workbench" aria-label="EI mechanism modules">
    {!screening&&<section className="local-workbench local-entry" aria-label="Case entry">
      <div><h2>Work on a case</h2><p>Desktop browser models · no API or login required.</p></div>
      <div className="local-actions">
        <label>Case family<select aria-label="Case family" value={families.includes(selected)?selected:""} onChange={e=>select(e.target.value)}>
          {!families.includes(selected)&&<option value="" disabled>Choose an engineering family</option>}
          {families.map(id=><option key={id} value={id}>{id.replace("_","/")} · {mechanisms.find(m=>m.id===id)?.title}</option>)}
        </select></label>
        <button disabled={!families.includes(selected)} onClick={()=>enter("benchmark")}>Open a benchmark</button>
        <button disabled={!families.includes(selected)} onClick={()=>enter("inputs")}>Start a case</button>
        <label className="local-file">Import case JSON<input aria-label="Import any local case JSON" type="file" accept=".json,application/json" onChange={e=>{
          const file=e.target.files?.[0];e.target.value="";if(file)void importCase(file);
        }}/></label>
      </div>
      {importError&&<p role="alert">{importError}</p>}
    </section>}
    <div className="mechanism-tabs" role="tablist" aria-label="Screening mechanisms">
      {options.map(id=><button key={id} type="button" role="tab" id={idPrefix+"-"+id}
        className={references.includes(id)?"reference-tab":id==="all"?"advanced-tab":undefined}
        aria-selected={selected===id} aria-controls={idPrefix+"-panel"} tabIndex={selected===id?0:-1}
        onClick={()=>select(id)} onKeyDown={event=>{
          const index=options.indexOf(id);
          const next=event.key==="Home"?0:event.key==="End"?options.length-1:
            event.key==="ArrowLeft"?(index+options.length-1)%options.length:
            event.key==="ArrowRight"?(index+1)%options.length:null;
          if(next===null)return;
          event.preventDefault();select(options[next]);document.getElementById(idPrefix+"-"+options[next])?.focus();
        }}>{id==="all"?"Advanced Diagnostics":id==="CAV_FLASH"?"CAV/FLASH":id}</button>)}
    </div>
    <div role="tabpanel" id={idPrefix+"-panel"} aria-labelledby={idPrefix+"-"+selected}>
      {mechanism?.reference?<section className="local-workbench">
        <h2>{mechanism.title}</h2><p>Reference only in this phase. EI AVIFF 2008 {mechanism.locator}.</p><p>{mechanism.reference}</p>
      </section>:<LocalEngineeringWorkbench key={selected+":"+entry.sequence} draft={entry.draft} entryFocus={entry.focus} openNative={openNative} hasEntryImport={!screening}
        onCaseChange={publishCase} openResults={openResults} sharedFitObservation={screening?undefined:fitObservation} sharedGeometry={screening?null:sharedGeometry} onSharedGeometryChange={screening?undefined:setSharedGeometry}
        scope={mechanism&&{id:mechanism.id,title:mechanism.title,methods:mechanism.methods,cases:mechanismCases(mechanism)}}/>}
    </div>
  </section>;
}
