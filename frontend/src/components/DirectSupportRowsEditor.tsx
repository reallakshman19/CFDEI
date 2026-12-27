import {useEffect,useState} from 'react';
import {directSupportRows,directEditSupportRow,directSupport,type DirectSupportOverride} from '../engineering/uxml/directAuthoring';
import type {AuthorSupportRow} from '../engineering/uxml/pipingAuthoring';
import type {DirectToolsProps} from './DirectAuthoringTools';

const numFields=[['frictionCoefficient','friction coefficient'],['gapMm','gap mm'],['stiffnessNPerMm','stiffness N/mm'],['springRateNPerMm','spring rate N/mm']] as const;
function OptionalNumber({label,value,commit}:{label:string;value:number|null|undefined;commit:(v:number|null)=>void}){
 const [text,Text]=useState(value==null?'':String(value));
 useEffect(()=>Text(value==null?'':String(value)),[value]);
 const apply=()=>{const before=value==null?'':String(value);if(text===before)return;const v=text.trim()?Number(text):null;if(v!==null&&(!Number.isFinite(v)||v<0)){Text(before);return;}commit(v);};
 return <label>{label}<input type="number" min="0" step="any" aria-label={label} value={text} placeholder="Unknown" onChange={e=>Text(e.target.value)} onBlur={apply} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}if(e.key==='Escape'){Text(value==null?'':String(value));e.stopPropagation()}}}/></label>;
}
const orientations=(kind:AuthorSupportRow['kind']):string[]=>kind==='ANCHOR'?['GLOBAL anchor']:['REST','HOLDDOWN','SPRING','SPRINGHANGER'].includes(kind)?['GLOBAL Z']:kind==='GUIDE'?['PIPE LATERAL','PIPE LATERAL_2']:['LINESTOP','LIMITSTOP'].includes(kind)?['PIPE AXIAL','PIPE AXIAL+','PIPE AXIAL-']:[];
function RowFields({row,prefix,commit}:{row:AuthorSupportRow;prefix:string;commit:(v:DirectSupportOverride)=>void}){
 const dirs=orientations(row.kind),dir=row.orientation?row.orientation.frame+' '+(row.orientation.direction??'anchor'):'';
 return <fieldset className="direct-insert" style={{minWidth:0,padding:'6px'}}><legend>{row.kind}</legend><div className="direct-fields">
 {numFields.filter(([k])=>k!=='springRateNPerMm'||['SPRING','SPRINGHANGER'].includes(row.kind)).map(([k,label])=><OptionalNumber key={k} label={prefix+' '+label} value={row[k]} commit={v=>commit({[k]:v})}/>)}
 {dirs.length>0&&<label>{prefix} direction<select aria-label={prefix+' direction'} value={dir} onChange={e=>{const v=e.target.value;if(!v){commit({orientation:null,unilateral:false});return;}const [frame,direction]=v.split(' ');commit({orientation:{frame:frame as 'GLOBAL'|'PIPE',direction:direction==='anchor'?null:direction!},...(['LINESTOP','LIMITSTOP'].includes(row.kind)?{unilateral:/[+-]$/.test(direction??'')}:{} )})}}><option value="">Undeclared</option>{dirs.map(v=><option key={v}>{v}</option>)}</select></label>}
 {['REST','SPRING','SPRINGHANGER'].includes(row.kind)&&<label><input type="checkbox" aria-label={prefix+' unilateral'} checked={row.unilateral} onChange={e=>commit({unilateral:e.target.checked})}/>Unilateral</label>}
 </div></fieldset>;
}
export function DirectPresetRowsEditor({p}:{p:DirectToolsProps}){
 if(!p.defaults.supportPreset)return null;
 let rows:AuthorSupportRow[];try{rows=directSupportRows(p.defaults.supportPreset,p.defaults)}catch{return <p role="alert">Review invalid restraint defaults.</p>}
 return <details><summary>Individual restraint properties</summary><small>Row values override the shared preset. Blank is unknown, not zero; enter 0 explicitly.</small>{rows.map(row=><RowFields key={row.kind} row={row} prefix={'Default '+row.kind} commit={patch=>p.setDefaults({supportRowOverrides:{...p.defaults.supportRowOverrides,[row.kind]:{...p.defaults.supportRowOverrides[row.kind],...patch}}})}/>)}<button onClick={()=>p.setDefaults({supportRowOverrides:{}})}>Clear individual restraint overrides</button></details>;
}
export function DirectSelectedRowsEditor({p,id}:{p:DirectToolsProps;id:string}){
 const support=p.draft.supports.find(x=>x.id===id);if(!support)return null;
 return <details><summary>Edit placed restraint rows</summary><small>Each row is the source declaration at the shared exact host/station.</small>{support.rows.map((row,index)=><RowFields key={id+':'+row.kind} row={row} prefix={'Selected '+row.kind} commit={patch=>p.perform(()=>{const {orientation,...rest}=patch;p.apply(directEditSupportRow(p.draft,id,index,{...rest,...('orientation' in patch?{orientation:orientation??undefined}:{})}),'Updated '+id+' '+row.kind+' restraint properties')})}/>)}</details>;
}

export function DirectExactSupportPanel({p}:{p:DirectToolsProps}){
 const [host,Host]=useState(''),[station,Station]=useState('');
 const selected=p.selected?.kind==='component'?p.draft.components.find(c=>c.id===p.selected!.id):undefined;
 const hosts=p.draft.components.filter(c=>c.kind==='PIPE'||(c.kind==='RIGID'&&p.defaults.supportPreset==='ANCHOR'));
 const chosen=hosts.some(c=>c.id===host)?host:selected&&hosts.some(c=>c.id===selected.id)?selected.id:'';
 return <details><summary>Exact support host / station</summary><small>Use when projected hosts overlap or a station needs exact dimensions. Rigid anchor endpoints remain geometry-only.</small>
 <label>Host<select aria-label="Exact support host" value={chosen} onChange={e=>Host(e.target.value)}><option value="">Choose exact host</option>{hosts.map(c=><option key={c.id} value={c.id}>{c.id} · {c.kind} · {c.line}</option>)}</select></label>
 <label>Station mm<input type="number" step="any" min="0" aria-label="Exact support station mm" value={station} onChange={e=>Station(e.target.value)}/></label>
 <button onClick={()=>p.perform(()=>{if(!chosen||!station.trim()||!Number.isFinite(Number(station)))throw Error('Choose exact host and finite station');const r=directSupport(p.draft,chosen,Number(station),p.defaults.supportPreset,p.defaults);p.apply(r.draft,'Placed exact restraint '+r.id+(r.stationAdjusted?' · numerical tolerance resolved station to exact endpoint '+r.stationMm+' mm':''));p.select({kind:'support',id:r.id});})}>Place support at exact station</button></details>;
}
