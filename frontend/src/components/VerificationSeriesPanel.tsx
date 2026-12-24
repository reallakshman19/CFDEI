import {useMemo,useState} from 'react';
import type {Method} from '../engineering/runner';
import type {Benchmark} from '../engineering/benchmarks';
import raw from '../../qualification/ir03-e/series.json';
type Metric={label:string;range:number[]|null};type Row={id:string|null;mesh:number;step_s:number|null;status:string;actual:Record<string,number|null>;receipt_sha256:string|null};type Group={id:string;method:string;methodClass:string;title:string;source:string;sourceUrl:string|null;scope:string;metrics:Record<string,Metric>;rows:Row[]};
const groups=raw.groups as unknown as Group[];
const fmt=(x:number|null|undefined)=>x===null||x===undefined?'Not assessed':Number(x.toPrecision(7)).toString();
const statusLabel:Record<string,string>={REFERENCE_DISCREPANCY:"Discrepancy",EXECUTED_SCOPE_NOT_QUALIFIED:"Executed · not qualified",NOT_RUN_OR_PENDING:"Pending / not run",INCOMPLETE:"Incomplete"};
const stepName=(v:number|null)=>v===null?'Spatial refinement':`Δt ${v} s`;
function verify(val:number|null|undefined,range:number[]|null){if(val===null||val===undefined)return 'Not assessed';if(!range)return 'Diagnostic only';return val>=range[0]&&val<=range[1]?'Within reference':'Outside reference';}
export default function VerificationSeriesPanel({method,cases,onLoad}:{method:Method;cases:readonly Benchmark[];onLoad:(b:Benchmark)=>void}){
 const relevant=useMemo(()=>groups.filter(g=>g.method===method),[method]);const [groupId,setGroupId]=useState(''),[metricId,setMetricId]=useState('');
 const g=relevant.find(x=>x.id===groupId)??relevant[0];if(!g)return <p>No matched refinement series is available for this method. Use its individual reference records; absence is not validation.</p>;
 const key=Object.prototype.hasOwnProperty.call(g.metrics,metricId)?metricId:Object.keys(g.metrics)[0],m=g.metrics[key];const n=[...new Set(g.rows.map(r=>r.mesh))].sort((a,b)=>a-b),steps=[...new Set(g.rows.map(r=>r.step_s))].sort((a,b)=>(b??0)-(a??0));
 const real=g.rows.filter(r=>typeof r.actual[key]==='number'&&Number.isFinite(r.actual[key])).map(r=>Number(r.actual[key]));const scale=[...real,...(m.range??[])];const h0=scale.length?Math.min(...scale):0,h1=scale.length?Math.max(...scale):1,pad=Math.max((h1-h0)*.12,Math.max(Math.abs(h0),Math.abs(h1),1e-9)*.02);const lo=h0-pad,hi=h1+pad;
 const left=65,right=570,top=20,bottom=185,X=(v:number)=>left+(v-n[0])/Math.max(1,n[n.length-1]-n[0])*(right-left),Y=(v:number)=>bottom-(v-lo)/(hi-lo)*(bottom-top),colors=['#1565a8','#b45e15','#187a5a','#7c45af'];
 const rows=g.rows.map(r=>{const b=cases.find(x=>x.id===r.id);return {r,b};});
 return <section aria-label="Recorded refinement evidence" className="verification-series" data-verification-group={g.id}>
  <p><strong>{g.methodClass}</strong> · <span>Archived developer solver receipts, not the current case.</span></p>
  <div className="local-actions"><label>Refinement series<select aria-label="Refinement series" value={g.id} onChange={e=>{setGroupId(e.target.value);setMetricId('');}}>{relevant.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select></label><label>Quantity<select aria-label="Refinement quantity" value={key} onChange={e=>setMetricId(e.target.value)}>{Object.entries(g.metrics).map(([k,v])=><option key={k} value={k}>{v.label}</option>)}</select></label></div>
  <p>{g.sourceUrl?<a href={g.sourceUrl} target="_blank" rel="noreferrer">{g.source}</a>:g.source}. {g.scope}</p>
  <p data-verification-count>{g.rows.filter(r=>r.receipt_sha256).length}/{g.rows.length} recorded cases · {m.range?`reference [${fmt(m.range[0])}, ${fmt(m.range[1])}]`:'no independent numerical interval'}</p>
  <svg role="img" aria-label={`${m.label}; recorded values only, missing cases have no point`} viewBox="0 0 620 235" style={{width:'100%',maxHeight:255,border:'1px solid #b8c7d4',borderRadius:6,background:'#fff'}}>
   {m.range&&<rect x={left} width={right-left} y={Y(m.range[1])} height={Math.max(1,Y(m.range[0])-Y(m.range[1]))} fill="#d6efd9"/>}
   {[lo,(lo+hi)/2,hi].map((v,i)=><g key={i}><line x1={left} x2={right} y1={Y(v)} y2={Y(v)} stroke="#d6dce2"/><text x={left-5} y={Y(v)+3} textAnchor="end" fontSize="10" fill="#30495d">{fmt(v)}</text></g>)}
   <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="#6c8598"/>{n.map(v=><text key={v} x={X(v)} y={bottom+15} textAnchor="middle" fontSize="11" fill="#30495d">{v}</text>)}
   <text x={(left+right)/2} y={bottom+33} textAnchor="middle" fontSize="11" fill="#30495d">Mesh refinement level (cells or elements)</text>
   {steps.map((step,j)=>{const rs=n.map(v=>g.rows.find(r=>r.mesh===v&&r.step_s===step));return <g key={String(step)}>{rs.map((r,i)=>{const a=r?.actual[key],prev=rs[i-1],b=prev?.actual[key];if(typeof a!=='number'||!r)return null;return <g key={r.mesh}>{typeof b==='number'&&prev&&<line x1={X(prev.mesh)} y1={Y(b)} x2={X(r.mesh)} y2={Y(a)} stroke={colors[j%colors.length]} strokeWidth="2"/>}<circle cx={X(r.mesh)} cy={Y(a)} r="4" fill={colors[j%colors.length]}><title>{stepName(step)}; mesh {r.mesh}: {fmt(a)}</title></circle></g>;})}</g>;})}
  </svg>
  <div className="local-actions" aria-label="Plot legend">{steps.map((s,i)=><span key={String(s)} style={{color:["#70baff","#f5a754","#62d3ac","#b99af2"][i%4]}}>● {stepName(s)}</span>)}</div>
  <div style={{overflowX:'auto',maxHeight:300}}><table aria-label="Refinement comparison" style={{width:"100%",borderSpacing:"0 4px",textAlign:"left"}}><thead><tr><th>Mesh</th><th>Physical time step</th><th>Recorded quantity</th><th>Reference</th><th>Case status</th><th>Load inputs</th></tr></thead><tbody>{rows.map(({r,b})=><tr key={r.id??r.mesh+':'+r.step_s} data-verification-row={r.id??''}><td>{r.mesh}</td><td>{fmt(r.step_s)}</td><td>{fmt(r.actual[key])}</td><td>{verify(r.actual[key],m.range)}</td><td title={r.receipt_sha256??'No receipt'}>{statusLabel[r.status]??r.status.replace(/_/g,' ')}{r.receipt_sha256&&<small style={{display:'block'}}>SHA {r.receipt_sha256.slice(0,12)}</small>}</td><td>{b?<button onClick={()=>onLoad(b)} aria-label={`Load ${b.id}`}>Load</button>:<span>Not available</span>}</td></tr>)}</tbody></table></div>
  <p>Loading changes inputs only. Run explicitly to obtain a current validation record. Missing cases are never treated as matches.</p>
 </section>;
}
