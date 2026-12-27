import {useState} from 'react';
import type {Method} from '../engineering/runner';
import type {FieldValues} from '../engineering/values';
import {profiles} from '../engineering/profiles';
import {reviewSharedInputs,type SharedInputSource} from '../engineering/sharedInputReview';
export function SharedInputReviewPanel({source,method,values,onApply}:{source:SharedInputSource;method:Method;values:FieldValues;onApply:(next:FieldValues,label:string)=>void}){
 const rows=reviewSharedInputs(source,method,values),[open,Open]=useState(false),[selected,Selected]=useState<Record<string,boolean>>({});
 if(!rows.length)return null;
 const checked=(key:string)=>selected[key]!==false;
 const label=(key:string)=>profiles[method].fields.find(f=>f.key===key)?.label??key;
 return <details className="catalogue-source" open={open} onToggle={e=>Open(e.currentTarget.open)} aria-label="Review shared case inputs"><summary>Review compatible inputs from {profiles[source.method].title} ({rows.length})</summary>
  <p>Source: {source.name||source.caseId} · {source.origin??'declared manual inputs'}. Confirm same line, geometry and fluid state as appropriate. Only selected declared values in destination input units will transfer. No result, adopted property, modal evidence, or automatic case replacement.</p>
  <div className="shared-input-review">{rows.map(r=><label key={r.key}><input type="checkbox" aria-label={'Transfer '+r.key} checked={checked(r.key)} onChange={e=>Selected(v=>({...v,[r.key]:e.target.checked}))}/><span>{label(r.key)} · current {String(r.previous??'blank')} → proposed <strong>{String(r.value)}</strong><small>{r.basis}{method==='FIT'&&values.units==='US'?' · destination US input units':''}</small></span></label>)}</div>
  <button disabled={!rows.some(r=>checked(r.key))} onClick={()=>{const chosen=rows.filter(r=>checked(r.key));onApply({...values,...Object.fromEntries(chosen.map(r=>[r.key,r.value]))},'Reviewed explicit transfer from '+profiles[source.method].title+' · '+source.caseId+' · '+chosen.map(r=>r.key).join(', '));Open(false);Selected({})}}>Apply reviewed compatible inputs</button>
 </details>;
}
