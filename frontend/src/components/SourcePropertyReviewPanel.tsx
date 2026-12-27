import {useState} from 'react';
import type {FieldValues} from '../engineering/values';
import type {Method} from '../engineering/runner';
import {reviewMaterial,reviewGamma,reviewValve,reviewMainLof,materialData,type SourcePropertyReview,type SourcePropertyKind,type FitMainWitness} from '../engineering/sourcePropertyReview';
type Props={method:Method;values:FieldValues;active:SourcePropertyReview[];fitMain?:FitMainWitness;disabled:boolean;onApply:(r:SourcePropertyReview)=>void;onRemove:(k:SourcePropertyKind)=>void};
export function SourcePropertyReviewPanel({method,values,active,fitMain,disabled,onApply,onRemove}:Props){
 const [temp,T]=useState(''),[valve,V]=useState(''),[confirm,C]=useState(false),[preview,P]=useState<{r:SourcePropertyReview;key:string}|null>(null),[error,E]=useState('');
 const key=JSON.stringify(values),current=preview?.key===key?preview.r:null;
 const isMaterial=method==='TW'||method==='TW_EI'||method==='SBC';
 function reset(){P(null);C(false);E('');}
 function propose(kind:SourcePropertyKind){try{
   if(kind==='material'&&isMaterial)P({r:reviewMaterial(method,values,temp.trim()===''?NaN:Number(temp)),key});
   else if(kind==='gamma')P({r:reviewGamma(values),key});
   else if(kind==='valve')P({r:reviewValve(values,valve),key});
   else if(kind==='main_lof'&&fitMain)P({r:reviewMainLof(values,fitMain),key});
   else throw Error('No eligible source for this method.');
   C(false);E('');
 }catch(e){P(null);C(false);E(String(e))}}
 return <details className="case-fields ta-source-review" aria-label="Reviewed source-property proposals">
 <summary>Reviewed source-property proposals{active.length?' · '+active.length+' active':''}</summary>
 <p>Optional, explicit proposals only. Manual inputs stay stored; an input edit or case change removes active source proposals.</p>
 {isMaterial&&<section><h4>Product-specific material at 20 °C</h4><a href={materialData(method,20).source.url} target="_blank" rel="noreferrer">{materialData(method,20).source.title} · source</a><label>Declared material temperature (°C)<input aria-label="Reviewed material temperature C" inputMode="decimal" value={temp} onChange={e=>{T(e.target.value);reset()}}/></label><button disabled={disabled} onClick={()=>propose('material')}>Preview source-backed modulus and density</button><small>Only this exact product and 20 °C record; other grades, temperatures or conditions remain manual.</small></section>}
 {method==='AIV'&&<section><h4>Pure methane ideal-gas heat capacity ratio</h4><p>Uses declared gas T and molar mass. No real-fluid or mixture inference.</p><button disabled={disabled} onClick={()=>propose('gamma')}>Preview NIST methane ideal-gas gamma</button></section>}
 {method==='CAV_FLASH'&&<section><h4>Valve recovery factor source</h4><label>Valve datasheet / model / trim / revision or locator<input aria-label="Valve recovery factor source" maxLength={300} value={valve} onChange={e=>{V(e.target.value);reset()}}/></label><button disabled={disabled} onClick={()=>propose('valve')}>Preview valve factor source</button><small>This records the declared user evidence, not an independently verified valve manufacturer value.</small></section>}
 {method==='SBC'&&<section><h4>Reviewed main-line FIT score</h4>{fitMain?<><p>Previous FIT case {fitMain.caseId}: {fitMain.lof.toPrecision(7)}.</p><button disabled={disabled} onClick={()=>propose('main_lof')}>Preview main-line LOF from FIT</button></>:<p>Calculate and review the actual main-line FIT case, then switch directly to SBC. No valid prior FIT result available here.</p>}<p>Use geometry and location scores from the applicable EI T3 source; this app does not infer them from geometry.</p></section>}
 {error&&<p role="alert">{error}</p>}
 {preview&&!current&&<p role="status">Case inputs changed after preview. Review again.</p>}
 {current&&<section aria-label="Source property preview" data-reviewed-property-preview={current.kind}>
  <p><strong>{current.source.title}</strong> · {current.source.locator}. {current.source.url&&<a href={current.source.url} target="_blank" rel="noreferrer">Open source</a>}</p><p>{current.source.basis}</p>
  <table><thead><tr><th>Field</th><th>Retained manual</th><th>Reviewed proposal</th></tr></thead><tbody>{Object.entries(current.applied).map(([k,v])=><tr key={k}><td>{k}</td><td>{String(current.manual[k]??'not entered')}</td><td>{typeof v==='number'?v.toPrecision(8):String(v)}</td></tr>)}</tbody></table>
  {current.limitations.map(x=><small key={x} className="field-hint">{x}</small>)}
  <label><input type="checkbox" checked={confirm} onChange={e=>C(e.target.checked)}/> I reviewed the source, units, actual product/state or case association and applicability. Use these values only in this bounded calculation.</label>
  <button disabled={!confirm||disabled} onClick={()=>{onApply(current);reset()}}>Apply reviewed source property</button><button onClick={reset}>Cancel source preview</button>
 </section>}
 {active.map(r=><p key={r.kind} data-reviewed-property-active={r.kind}>{r.source.title} · active reviewed proposal <button disabled={disabled} onClick={()=>onRemove(r.kind)}>Remove {r.kind} proposal</button></p>)}
 </details>
}
