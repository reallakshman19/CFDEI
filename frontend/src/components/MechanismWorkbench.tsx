import {useState} from "react";
import {mechanisms,mechanismCases} from "../engineering/mechanisms";
import {readProject,type LocalDraft} from "../engineering/project";
import {LocalEngineeringWorkbench} from "./LocalEngineeringWorkbench";

const selections=["all",...mechanisms.map(m=>m.id)];
function initialSelection(draft?:LocalDraft|null){
  if(draft)return "all";
  try {
    const id=sessionStorage.getItem("cfdei-mechanism");
    if(id&&selections.includes(id))return id;
  }catch{/* Browser storage may be disabled. */}
  return "all";
}

export function MechanismWorkbench({draft,screening=false,openNative}:{draft?:LocalDraft|null;screening?:boolean;openNative?:()=>void}){
  const [selected,setSelected]=useState(()=>screening?"FIT":initialSelection(draft));
  const [entry,setEntry]=useState<{sequence:number;focus?:"benchmark"|"inputs";draft?:LocalDraft}>({sequence:0});
  const [family,setFamily]=useState("FIT");
  const [importError,setImportError]=useState("");
  const idPrefix=screening?"screening-mechanism":"local-mechanism";
  const options=screening?selections.slice(1):selections;
  const mechanism=mechanisms.find(m=>m.id===selected);
  const choose=(id:string)=>{
    setSelected(id);
    if(!screening)try{sessionStorage.setItem("cfdei-mechanism",id);}catch{/* Optional persistence. */}
  };
  const enter=(focus:"benchmark"|"inputs")=>{
    choose(family);
    setEntry(e=>({sequence:e.sequence+1,focus}));
  };
  const importCase=async(file:File)=>{
    setImportError("");
    try {
      const imported=readProject(await file.text());
      choose(selected==="all"?selected:mechanisms.find(m=>m.methods.includes(imported.method))?.id??"all");
      setEntry(e=>({sequence:e.sequence+1,focus:"inputs",draft:imported}));
    }catch(error){setImportError(error instanceof Error?error.message:String(error));}
  };
  return <section className="mechanism-workbench" aria-label="EI mechanism modules">
    {!screening&&<section className="local-workbench local-entry" aria-label="Case entry">
      <h2>Open an engineering case</h2>
      <p>Screen and calculate in this browser. The native worker is a separate execution route.</p>
      <div className="local-actions">
        <label>Case family<select aria-label="Case family" value={family} onChange={e=>setFamily(e.target.value)}>
          {["FIT","FIP","TW","AIV","TRANS","CAV_FLASH","SBC"].map(id=><option key={id} value={id}>
            {id.replace("_","/")} · {mechanisms.find(m=>m.id===id)?.title}
          </option>)}
        </select></label>
        <button onClick={()=>enter("benchmark")}>Open a benchmark</button>
        <button onClick={()=>enter("inputs")}>Start a case</button>
        <label className="local-file">Import case JSON<input aria-label="Import any local case JSON"
          type="file" accept=".json,application/json" onChange={e=>{
            const file=e.target.files?.[0];e.target.value="";if(file)void importCase(file);
          }}/></label>
      </div>
      {importError&&<p role="alert">{importError}</p>}
    </section>}
    <div className="mechanism-tabs" role="tablist" aria-label="Screening mechanisms">
      {options.map(id=><button key={id} type="button" role="tab" id={idPrefix+"-"+id}
        aria-selected={selected===id} aria-controls={idPrefix+"-panel"} tabIndex={selected===id?0:-1}
        onClick={()=>{choose(id);setEntry(e=>({sequence:e.sequence}));}} onKeyDown={event=>{
          const index=options.indexOf(id);
          const next=event.key==="Home"?0:event.key==="End"?options.length-1:
            event.key==="ArrowLeft"?(index+options.length-1)%options.length:
            event.key==="ArrowRight"?(index+1)%options.length:null;
          if(next===null)return;
          event.preventDefault();
          choose(options[next]);setEntry(e=>({sequence:e.sequence}));
          document.getElementById(idPrefix+"-"+options[next])?.focus();
        }}>{id==="all"?"All methods":id==="CAV_FLASH"?"CAV/FLASH":id}</button>)}
    </div>
    <div role="tabpanel" id={idPrefix+"-panel"} aria-labelledby={idPrefix+"-"+selected}>
      {mechanism?.reference?<section className="local-workbench">
        <h2>{mechanism.title}</h2>
        <p>Reference only in this phase. EI AVIFF 2008 {mechanism.locator}.</p>
        <p>{mechanism.reference}</p>
      </section>:<LocalEngineeringWorkbench key={selected+":"+entry.sequence} draft={entry.draft??(selected==="all"?draft:null)} entryFocus={entry.focus} openNative={openNative} hasEntryImport={!screening}
        scope={mechanism&&{id:mechanism.id,title:mechanism.title,methods:mechanism.methods,cases:mechanismCases(mechanism)}}/>}
    </div>
  </section>;
}
