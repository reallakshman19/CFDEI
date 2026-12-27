import {useMemo} from 'react';
import {checkCalculationInputs} from '../engineering/calculationInputChecks';
import type {Field} from '../engineering/profiles';
import type {Method} from '../engineering/runner';
import type {FieldValues} from '../engineering/values';

export function CalculationInputChecks({method,fields,values,effective,onFocus}:{method:Method;fields:Field[];values:FieldValues;effective:FieldValues;onFocus:(key:string)=>void}){
 const issues=useMemo(()=>checkCalculationInputs(method,fields,values,effective),[method,fields,values,effective]);
 return <details className="catalogue-source" aria-label="Calculation input checks">
  <summary>Calculation input checks · {issues.length} warning{issues.length===1?'':'s'}</summary>
  <p>These checks use the active case and effective adopted values. Existing solver validation remains authoritative; inputs and export remain editable.</p>
  {issues.length?<ul>{issues.map((issue,index)=><li key={`${issue.code}:${issue.key}:${index}`}><button type="button" onClick={()=>onFocus(issue.key)}>{issue.message}</button></li>)}</ul>:<p>No missing or invalid visible inputs found by these checks. Calculation-specific domain validation and review still apply.</p>}
 </details>;
}
