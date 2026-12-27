import {useEffect,useMemo,useState,useRef} from 'react';
import type {FieldValues} from '../engineering/values';
import {emptyRow,editRow,parseVisual,serializeVisual,validateVisual,segmentKeys,nodeKeys,edgeKeys,type VisualDocument,type VisualRow,type VisualKind} from '../workspace/acousticVisual';

const labels:Record<string,string>={id:'Node ID',condition:'Boundary condition',from:'From node',to:'To node',length_m:'Length (m)',area_m2:'Area (m²)',density_kg_m3:'Density (kg/m³)',sound_m_s:'Sound speed (m/s)',elements:'Elements'};
type Table='segments'|'nodes'|'edges';
function AreaReview({value,table,index,onApply}:{value:unknown;table:string;index:number;onApply:(area:string)=>void}){
 const [diameter,D]=useState('');const valid=diameter.trim()!==''&&Number.isFinite(Number(diameter))&&Number(diameter)>0;
 const area=Number(value);const derived=area>0&&Number.isFinite(area)?Math.sqrt(4*area/Math.PI)*1000:undefined;
 return <details className="acoustic-area-review"><summary>From reviewed ID (mm)</summary>
  {derived!==undefined&&<small>Current area equivalent ID {Number(derived.toPrecision(8))} mm (circular assumption).</small>}
  <label>ID mm<input aria-label={table+' '+(index+1)+' reviewed ID mm'} inputMode="decimal" value={diameter} onChange={e=>D(e.target.value)}/></label>
  <button disabled={!valid} onClick={()=>{const a=Math.PI*(Number(diameter)/1000)**2/4;if(Number.isFinite(a)&&a>0){onApply(String(a));D('')}}}>Use circular ID → area</button>
 </details>;
}

type Session={doc:VisualDocument;basis:string;raw:FieldValues[string];preview:boolean};
export function AcousticTableEditor({kind,raw,basis,onApply,onInspect,selection,selectionSeq}:{kind:VisualKind;raw:FieldValues[string];basis:string;onApply:(v:FieldValues[string])=>void;onInspect:()=>void;selection?:{table:Table;index:number};selectionSeq:number}){
 const [session,setSession]=useState<Session|null>(null),[notice,setNotice]=useState('');const trigger=useRef<HTMLButtonElement>(null),body=useRef<HTMLDivElement>(null);
 const parsed=useMemo(()=>{try{return {doc:parseVisual(kind,raw),error:''};}catch(e){return {doc:null,error:String(e)};}},[kind,raw]);
 const current=session?.basis===basis?session:null;
 useEffect(()=>{if(session&&session.basis!==basis){setSession(null);setNotice('Draft cancelled: committed case inputs changed.');}},[basis,session]);
 const begin=(target?:{table:Table;index:number})=>{if(!parsed.doc)return;setSession({doc:structuredClone(parsed.doc),basis,raw,preview:false});setNotice('Draft only; the exact case JSON has not changed.');if(target)requestAnimationFrame(()=>body.current?.querySelector<HTMLElement>('[data-r15-row="'+target.table+'-'+target.index+'"] input, [data-r15-row="'+target.table+'-'+target.index+'"] select')?.focus());};
 useEffect(()=>{if(selection){if(current&&JSON.stringify(current.doc)!==JSON.stringify(parsed.doc)){setNotice('An edited draft is open. Apply or cancel it before selecting a different committed diagram row.');}else if(current){requestAnimationFrame(()=>body.current?.querySelector<HTMLElement>('[data-r15-row="'+selection.table+'-'+selection.index+'"] input, [data-r15-row="'+selection.table+'-'+selection.index+'"] select')?.focus());}else begin(selection);}},[selectionSeq]);
 const cancel=()=>{setSession(null);setNotice('Draft cancelled; existing raw JSON and result retained.');trigger.current?.focus();};
 const errors=current?validateVisual(current.doc):[];
 function update(table:Table,rows:VisualRow[]){if(!current)return;setSession({...current,doc:{...current.doc,[table]:rows} as VisualDocument,preview:false});}
 function renderTable(table:Table,rows:VisualRow[],keys:readonly string[],limit:number){
  const title=table==='segments'?'Additional segments':table==='nodes'?'Acoustic nodes':'Acoustic edges';
  function move(i:number,delta:number){const a=[...rows];[a[i],a[i+delta]]=[a[i+delta],a[i]];update(table,a);}
  return <section aria-label={title}><h4>{title}</h4><p>{table==='segments'?'Ordered after the primary segment. No initial values are inferred.':table==='nodes'?'Explicit identity and boundary condition. Renaming does not silently reassign incident edges.':'Each edge needs existing distinct endpoints and explicit properties.'}</p>
   <div className="r15-table-scroll" role="region" aria-label={title+' table viewport'} tabIndex={0}><table><thead><tr><th>Row</th>{keys.map(k=><th key={k}>{labels[k]}</th>)}<th>Draft actions</th></tr></thead><tbody>
   {rows.map((r,i)=><tr key={i} data-r15-row={table+'-'+i}><th scope="row">{table==='segments'?i+2:i+1}</th>{keys.map(k=><td key={k}>
    {k==='condition'?<select aria-label={table+' '+(i+1)+' '+labels[k]} value={r[k]??''} onChange={e=>update(table,rows.map((x,j)=>j===i?editRow(x,k,e.target.value,kind==='graph'):x))}><option value="">Select</option>{['junction','open','rigid'].map(x=><option key={x}>{x}</option>)}</select>:
    <input aria-label={table+' '+(i+1)+' '+labels[k]} value={r[k]??''} inputMode={['id','from','to'].includes(k)?'text':'decimal'} onChange={e=>update(table,rows.map((x,j)=>j===i?editRow(x,k,e.target.value,kind==='graph'):x))}/>}
    {k==='area_m2'&&<AreaReview key={JSON.stringify(r)} value={r[k]} table={table} index={i} onApply={v=>update(table,rows.map((x,j)=>j===i?editRow(x,k,v,kind==='graph'):x))}/>}</td>)}
   <td><div className="r15-row-actions">{table==='segments'&&<><button aria-label={'Move segment '+(i+2)+' up'} disabled={i===0} onClick={()=>move(i,-1)}>↑</button><button aria-label={'Move segment '+(i+2)+' down'} disabled={i===rows.length-1} onClick={()=>move(i,1)}>↓</button></>}<button aria-label={'Remove '+table+' '+(i+1)} disabled={table==='nodes'&&current?.doc.kind==='graph'&&current.doc.edges.some(e=>e.from===r.id||e.to===r.id)} title={table==='nodes'?'Remove connected edges before deleting a node.':undefined} onClick={()=>update(table,rows.filter((_,j)=>j!==i))}>Remove</button></div></td></tr>)}
   </tbody></table></div><button disabled={rows.length>=limit} onClick={()=>update(table,[...rows,emptyRow(keys)])}>{table==='segments'?'Add additional segment':table==='nodes'?'Add acoustic node':'Add acoustic edge'}</button></section>;
 }
 return <div className="r15-network-editor">
  <div className="local-actions"><button ref={trigger} disabled={!!parsed.error||!!current} onClick={()=>begin()}>{kind==='segments'?'Edit ordered segments':'Edit acoustic graph'}</button><button onClick={onInspect}>Inspect exact JSON input</button></div>
  {parsed.error&&<p role="alert">{parsed.error}</p>}{notice&&<p role="status" data-r15-network-status>{notice}</p>}
  {current&&<div className="canvas-precision-editor" ref={body} aria-label="Acoustic network draft" role="region" onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();}}}>
   {current.doc.kind==='segments'?renderTable('segments',current.doc.segments,segmentKeys,29):<>{renderTable('nodes',current.doc.nodes,nodeKeys,80)}{renderTable('edges',current.doc.edges,edgeKeys,120)}</>}
   {errors.length>0&&<div role="alert" data-r15-network-invalid><strong>Draft incomplete or invalid</strong><ul>{errors.slice(0,12).map(x=><li key={x}>{x}</li>)}</ul>{errors.length>12&&<p>{errors.length-12} additional errors.</p>}</div>}
   {current.preview&&<section aria-label="Acoustic JSON preview"><h4>Proposed exact JSON</h4><p>Only this JSON field will be changed. Unchanged source stays byte-for-byte intact. No physical result is calculated during preview.</p><pre className="r15-json" data-r15-json-preview>{String(serializeVisual(current.doc,current.raw)??'(empty)')}</pre></section>}
   <div className="local-actions"><button disabled={errors.length>0} onClick={()=>setSession({...current,preview:true})}>Preview acoustic input</button><button disabled={!current.preview||errors.length>0} onClick={()=>{const next=serializeVisual(current.doc,current.raw);if(next!==current.raw){onApply(next);setNotice('Acoustic input applied; recalculate.');}else setNotice('No input change; original raw JSON retained.');setSession(null);trigger.current?.focus();}}>Apply acoustic input</button><button onClick={cancel}>Cancel acoustic draft</button></div>
  </div>}
 </div>;
}
