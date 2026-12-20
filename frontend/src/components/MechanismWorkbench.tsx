import {useState} from "react";
import {mechanisms,mechanismCases} from "../engineering/mechanisms";
import type {LocalDraft} from "../engineering/project";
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

export function MechanismWorkbench({draft,screening=false}:{draft?:LocalDraft|null;screening?:boolean}){
  const [selected,setSelected]=useState(()=>screening?"FIT":initialSelection(draft));
  const idPrefix=screening?"screening-mechanism":"local-mechanism";
  const options=screening?selections.slice(1):selections;
  const mechanism=mechanisms.find(m=>m.id===selected);
  const choose=(id:string)=>{
    setSelected(id);
    if(!screening)try{sessionStorage.setItem("cfdei-mechanism",id);}catch{/* Optional persistence. */}
  };
  return <section className="mechanism-workbench" aria-label="EI mechanism modules">
    <div className="mechanism-tabs" role="tablist" aria-label="Screening mechanisms">
      {options.map(id=><button key={id} type="button" role="tab" id={idPrefix+"-"+id}
        aria-selected={selected===id} aria-controls={idPrefix+"-panel"} tabIndex={selected===id?0:-1}
        onClick={()=>choose(id)} onKeyDown={event=>{
          const index=options.indexOf(id);
          const next=event.key==="Home"?0:event.key==="End"?options.length-1:
            event.key==="ArrowLeft"?(index+options.length-1)%options.length:
            event.key==="ArrowRight"?(index+1)%options.length:null;
          if(next===null)return;
          event.preventDefault();
          choose(options[next]);
          document.getElementById(idPrefix+"-"+options[next])?.focus();
        }}>{id==="all"?"All methods":id==="CAV_FLASH"?"CAV/FLASH":id}</button>)}
    </div>
    <div role="tabpanel" id={idPrefix+"-panel"} aria-labelledby={idPrefix+"-"+selected}>
      {mechanism?.reference?<section className="local-workbench">
        <h2>{mechanism.title}</h2>
        <p>Reference only in this phase. EI AVIFF 2008 {mechanism.locator}.</p>
        <p>{mechanism.reference}</p>
      </section>:<LocalEngineeringWorkbench key={selected} draft={selected==="all"?draft:null}
        scope={mechanism&&{id:mechanism.id,title:mechanism.title,methods:mechanism.methods,cases:mechanismCases(mechanism)}}/>}
    </div>
  </section>;
}
