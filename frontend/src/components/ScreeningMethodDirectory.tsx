import {useState} from 'react';
import {mechanisms} from '../engineering/mechanisms';
import {profiles} from '../engineering/profiles';
import type {Method} from '../engineering/runner';
const ids=['FIT','FIP','TW','AIV','TRANS','CAV_FLASH','SBC','MECH','REC','RS'];
export function ScreeningMethodDirectory({open}:{open:(method:Method)=>void}){
 const [selected,setSelected]=useState('FIT');const m=mechanisms.find(m=>m.id===selected)!;
 return <section className="r161-directory" aria-label="Screening method directory">
  <p>Reference guide only. Open an editable case in the single <strong>Work on a case</strong> workspace; no second screening calculator here.</p>
  <div className="mechanism-tabs" role="tablist" aria-label="Screening mechanisms">{ids.map((id,i)=><button key={id} type="button" role="tab" id={'directory-'+id} aria-controls="screening-method-directory" aria-selected={selected===id} tabIndex={selected===id?0:-1} onClick={()=>setSelected(id)} onKeyDown={e=>{const j=e.key==='Home'?0:e.key==='End'?ids.length-1:e.key==='ArrowLeft'?(i+ids.length-1)%ids.length:e.key==='ArrowRight'?(i+1)%ids.length:null;if(j===null)return;e.preventDefault();setSelected(ids[j]);document.getElementById('directory-'+ids[j])?.focus();}}>{id==='CAV_FLASH'?'CAV/FLASH':id}</button>)}</div>
  <div id="screening-method-directory" role="tabpanel" aria-labelledby={'directory-'+selected}><h3>{m.title}</h3><p>EI AVIFF 2008 {m.locator} · {m.reference?'Reference only in this phase':m.prototype?'Bounded diagnostic prototype':'Existing screening and diagnostic methods'}</p>
   {m.prototype&&<p>{m.prototype}</p>}
   {m.reference?<p>{m.reference}</p>:<ul className="r161-method-links">{m.methods.map(method=><li key={method}><strong>{profiles[method].title}</strong><p>{profiles[method].description}</p><button onClick={()=>open(method)} data-open-register-method={method}>Open {method} in Work on a case</button></li>)}</ul>}
  </div>
 </section>;
}
