import {useMemo,useState} from 'react';
import type {GeometryDraft} from '../engineering/uxml/model.ts';
import type {ReadinessMethod} from '../engineering/uxml/calculationCheckCatalog.ts';
import {checkSourceReadiness,type SourceCheckTarget} from '../workspace/sourceReadiness.ts';
import type {SpatialTopology} from '../workspace/sourceSpatialTopology.ts';

const methods:{value:ReadinessMethod;label:string}[]=[
 {value:'DIRECT',label:'General model'},{value:'FIT',label:'FIT'},{value:'FIP',label:'FIP'},
 {value:'AIV',label:'AIV'},{value:'TW',label:'Thermowell'},{value:'SBC',label:'SBC'},
 {value:'TRANS',label:'Transient'},{value:'CAV_FLASH',label:'Cavitation / flashing'},
];
export function SourceReadinessPanel({draft,topology,onLocate}:{draft:GeometryDraft;topology:SpatialTopology;onLocate:(target:SourceCheckTarget)=>void}){
 const [method,Method]=useState<ReadinessMethod>('DIRECT'),[expanded,Expanded]=useState(false);
 const [category,Category]=useState<'all'|'topology'|'weight'|'metadata'>('all'),[search,Search]=useState('');
 const report=useMemo(()=>checkSourceReadiness(draft,topology,method),[draft,topology,method]);
 const filtered=useMemo(()=>{const q=search.trim().toLowerCase();return report.issues.filter(i=>(category==='all'||i.category===category)&&(!q||[i.code,i.sourceId??'',i.message,i.action].some(v=>v.toLowerCase().includes(q))))},[report,category,search]);
 const shown=expanded?filtered:filtered.slice(0,100);
 return <section aria-label="Imported source model checks" className="authoring-checks">
  <h3>Source model checks</h3>
  <p>Warnings describe source evidence and the current working topology; they do not change the source or restrict download.</p>
  <label>Calculation<select aria-label="Calculation for source model checks" value={method} onChange={e=>Method(e.target.value as ReadinessMethod)}>{methods.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}</select></label>
  <div className="direct-fields"><label>Category<select aria-label="Source warning category" value={category} onChange={e=>{Category(e.target.value as typeof category);Expanded(false)}}><option value="all">All</option><option value="topology">Topology</option><option value="weight">Weight</option><option value="metadata">Metadata</option></select></label><label>Find warning<input aria-label="Find source warning" value={search} onChange={e=>{Search(e.target.value);Expanded(false)}} placeholder="Source ID or text"/></label></div>
  <p role="status">{report.issues.length} source warning{report.issues.length===1?'':'s'} · {report.connectedGroups} working group{report.connectedGroups===1?'':'s'} · {filtered.length} matching</p>
  {report.issues.length===0&&<p>No source warnings were found by these checks. Calculation inputs and mass basis may still need review.</p>}
  {report.issues.length>0&&filtered.length===0&&<p>No matching source warnings.</p>}
  {filtered.length>0&&<ul aria-label="Source model check findings">{shown.map((issue,i)=><li key={`${issue.code}:${issue.sourceId??''}:${i}`}><strong>Warning · {issue.category}</strong><div>{issue.message}</div><small>{issue.action}</small>{issue.target&&<button type="button" aria-label={`Locate source ${issue.sourceId??issue.target.id}`} onClick={()=>onLocate(issue.target!)}>Locate {issue.sourceId??issue.target.id}</button>}</li>)}</ul>}
  {filtered.length>100&&<button type="button" onClick={()=>Expanded(v=>!v)}>{expanded?'Show first 100 findings':`Show all ${filtered.length} matching findings`}</button>}
  {report.methodChecks.length>0&&<section aria-label="Source calculation input review"><h4>Calculation inputs</h4><p>Separate calculation workspace inputs are not assessed from this geometry source.</p><ul>{report.methodChecks.map((check,i)=><li key={`${check.location}:${check.label}:${i}`}><strong>Not assessed:</strong> {check.label} <small>({check.location})</small></li>)}</ul></section>}
 </section>;
}
