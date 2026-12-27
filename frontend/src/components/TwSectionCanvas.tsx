import {useRef,useState,useEffect,type PointerEvent,type ReactNode} from 'react';
import type {FieldValues} from '../engineering/values';
import type {Method} from '../engineering/runner';
import {dragValue,finite,profileIssues,sectionContext,sectionKeys,type Handle} from '../workspace/twSection';
import type {EngineeringResult} from '../engineering/values';
import sourceRecord from '../../qualification/thermowell/source-crosswalk.json';
import {fingerprint} from '../workspace/acousticVisual';
import {menuKey,menuFromControl,menuFromPointer,type CanvasMenuAnchor} from './CanvasContextMenu';
type Props={method:Method;values:FieldValues;hot:(key:string,x:number,y:number,label:string)=>ReactNode;onPropose:(key:string,value:number,trigger:SVGElement)=>void;onParent:()=>void;onParentMenu:(anchor:CanvasMenuAnchor)=>void};
export function TwSectionPicture({method,values,hot,onPropose,onParent,onParentMenu}:Props){
 const fp=fingerprint(values),drag=useRef<{key:Handle;x:number;y:number;basis:string;trigger:SVGElement;id:number}|null>(null),[preview,setPreview]=useState<{key:Handle;value:number}|null>(null);
 useEffect(()=>{drag.current=null;setPreview(null)},[fp]);
 const n=(k:string)=>finite(values[k]),L=n('length_m'),D=n('root_od_m'),B=n('tip_od_m'),d=n('bore_m'),s=n('reduced_length_m'),loc=n('sensor_point_location_m'),shape=method==='TW_EI'?values.shape:values.geometry;
 const valid=!!L&&!!D&&!!B&&d!==undefined&&profileIssues(method,values).length===0&&(shape==='stepped'?!!s:shape==='straight'||shape==='tapered');
 const rootR=31,tipR=valid?31*B!/D!:17,boreR=valid?31*d!/D!:0,x=105,y=119,end=410,step=valid&&shape==='stepped'?end-305*s!/L!:270;
 const section=sectionContext(values),parentKnown=section.id!==undefined;
 const pipeEnd=parentKnown&&L?Math.min(489,Math.max(120,x+305*section.id!/L)):480;
 const coord=(e:PointerEvent<SVGCircleElement>)=>{const svg=e.currentTarget.ownerSVGElement!,pt=svg.createSVGPoint();pt.x=e.clientX;pt.y=e.clientY;return pt.matrixTransform(svg.getScreenCTM()!.inverse());};
 const handle=(key:Handle,hx:number,hy:number,label:string)=>n(key)!==undefined&&valid?<circle data-tw-handle={key} cx={hx} cy={hy} r="7" role="button" tabIndex={0} aria-label={'Drag '+label+' or press Enter to edit'} className="tw-dimension-handle"
 onPointerDown={e=>{if(e.button!==0)return;const p=coord(e);e.currentTarget.setPointerCapture(e.pointerId);drag.current={key,x:p.x,y:p.y,basis:fp,trigger:e.currentTarget,id:e.pointerId};setPreview(null);e.preventDefault();}}
 onPointerMove={e=>{const a=drag.current;if(!a||a.id!==e.pointerId||a.basis!==fp)return;const p=coord(e),v=dragValue(key,values,p.x-a.x,p.y-a.y);if(v!==undefined)setPreview({key,value:v});}}
 onPointerUp={e=>{const a=drag.current;drag.current=null;setPreview(null);if(!a||a.id!==e.pointerId||a.basis!==fp)return;const p=coord(e),v=dragValue(key,values,p.x-a.x,p.y-a.y);onPropose(key,Math.hypot(p.x-a.x,p.y-a.y)<2?n(key)!:v??n(key)!,e.currentTarget);}}
 onPointerCancel={()=>{drag.current=null;setPreview(null)}} onKeyDown={e=>{if(e.key==='Escape'){drag.current=null;setPreview(null)}if(e.key==='Enter'||e.key===' '){e.preventDefault();onPropose(key,n(key)!,e.currentTarget)}}}><title>{label}: exact preview only; apply to change case</title></circle>:null;
 const profile=shape==='stepped'?`M${x} ${y-rootR}H${step}V${y-tipR}H${end}V${y+tipR}H${step}V${y+rootR}H${x}Z`:`M${x} ${y-rootR}L${end} ${y-tipR}V${y+tipR}L${x} ${y+rootR}Z`;
 return <>
  <g role="button" tabIndex={0} aria-label="Thermowell parent pipe context" data-v17-tw-parent className="r15-svg-hot" onClick={onParent} onContextMenu={e=>onParentMenu(menuFromPointer(e))} onKeyDown={e=>{if(menuKey(e)){e.preventDefault();onParentMenu(menuFromControl(e.currentTarget));}else if(e.key==="Enter"||e.key===" "){e.preventDefault();onParent();}}}><rect x="75" y="40" width="30" height="154" className="r15-parent"/><rect x={pipeEnd} y="40" width="12" height="154" className="r15-parent"/><rect x="4" y="10" width="112" height="21" rx="4"/><text x="10" y="25">Parent section</text><title>Edit parent section evidence; context menu offers nominal catalog when selected</title></g>
  <path d={`M105 40H${pipeEnd} M105 194H${pipeEnd}`} className="r15-centerline"/>
  <text x="119" y="25" className="r15-axis">{parentKnown?'Parent bore / declared insertion axis':'Parent pipe context · wall and ID unentered'}</text>
  {n('velocity_m_s')!>0&&<path d="M445 65V95l-5 -8m5 8 5 -8 M445 143V173l-5 -8m5 8 5 -8" className="r15-force"><title>Declared process velocity, crossflow schematic</title></path>}
  <rect x="91" y="81" width="14" height="76" className="r15-parent"/><path d={profile} className="r15-pipe"/>
  {valid&&boreR>0&&<path d={`M105 ${y-boreR}H${end-4}V${y+boreR}H105Z`} className="r15-bore"/>}
  {method==='TW'&&values.mounting==='springs'&&<path d="M77 100h7l4 -9 5 18 5 -9h7 M77 138h7l4 -9 5 18 5 -9h7" className="r15-spring" fill="none"/>}
  {method==='TW'&&values.mounting==='fixed'&&<line x1="104" x2="104" y1="71" y2="164" className="r15-boundary-fixed"/>}
  {method==='TW_EI'&&values.gussets==='yes'&&<path d="M105 87V65l30 22Z M105 151v22l30 -22Z" className="r15-gusset"><title>Four-way welded gussets declared; two visible, no stiffness inferred</title></path>}
  <path d="M105 119H410 M105 180H410 M105 175v10 M410 175v10" className="r15-centerline"/>
  {hot(method==='TW_EI'?'parent_schedule':'mounting',8,40,method==='TW_EI'?'Parent schedule':'Root mount')}
  {method==='TW_EI'&&hot('gussets',8,213,'Gussets')}
  {hot('root_od_m',135,60,'Root OD')}{hot('tip_od_m',332,60,'Tip OD')}{hot('length_m',181,205,'Insertion length')}{hot('bore_m',145,234,'Bore diameter')}
  {shape==='stepped'&&hot('reduced_length_m',332,234,'Reduced length')}
  {handle('root_od_m',105,y-rootR,'root OD')}{handle('tip_od_m',end,y-tipR,'tip OD')}{handle('bore_m',x+60,y-boreR,'bore diameter')}{handle('length_m',end,180,'insertion length')}{shape==='stepped'&&handle('reduced_length_m',step,y-tipR,'step station')}
  {method==='TW'&&n('sensor_point_mass_kg')!>0&&loc!==undefined&&L&&loc>=0&&loc<=L&&<>{handle('sensor_point_location_m',x+305*loc/L,y,'point sensor station')}<text x={x+305*loc/L} y={y+45} textAnchor="middle" className="r15-axis">Sensor</text></>}
  {method==='TW'&&Number.isFinite(n('tip_force_n'))&&n('tip_force_n')!==0&&<path d={n('tip_force_n')!>0?'M430 70V110l-5 -8m5 8 5 -8':'M430 170V130l-5 8m5 -8 5 8'} className="r15-force"/>}
  {preview&&<text x="260" y="79" textAnchor="middle" className="r15-axis" data-tw-drag-preview>{preview.key}: {preview.value.toFixed(5)} m · preview</text>}
  {!valid&&<text x="260" y="163" textAnchor="middle" className="r15-axis">Illustrative · profile incomplete or invalid</text>}
 </>;
}
export function TwParentContext({values,onApply,method,editSignal=0}:{values:FieldValues;onApply:(v:FieldValues)=>void;method:Method;editSignal?:number}){
 const [draft,setDraft]=useState<FieldValues|null>(null),fp=fingerprint(values),[basis,setBasis]=useState(''),panel=useRef<HTMLElement>(null),lastSignal=useRef(0);
 const begin=()=>{if(!draft){setDraft(Object.fromEntries(sectionKeys.map(k=>[k,values[k]??''])));setBasis(fp);}requestAnimationFrame(()=>{const target=panel.current?.querySelector<HTMLInputElement>('[aria-label="Parent OD (m)"]');target?.scrollIntoView({block:'center'});target?.focus({preventScroll:true});});};
 useEffect(()=>{if(editSignal!==lastSignal.current&&editSignal>0){lastSignal.current=editSignal;begin();}},[editSignal]);
 useEffect(()=>{if(draft&&basis!==fp)setDraft(null)},[fp,basis,draft]);
 const ctx=sectionContext(values),next=sectionContext(draft??values);
 const labels=['Parent OD (m)','Parent wall (m)','Parent dimension / schedule source','Root attachment / engagement basis','Operating pressure / temperature / material source'];
 return <section ref={panel} className="tw-context engineering-receipt" data-v6-tw aria-label="Thermowell parent section and authority">
  <h4>Parent pipe section &amp; mounting evidence</h4><p>Parent dimensions and stated mounting / process provenance are case context only. No schedule, gusset engagement, spring stiffness, fluid added mass, closed-tip thickness or pressure capacity is inferred.</p>
  <p data-tw-parent-status>{typeof values.tw_parent_basis==='string'&&values.tw_parent_basis.startsWith('Nominal catalog parent context (not plant geometry):')?'Nominal catalog-derived parent context; see field provenance for overrides, actual plant geometry unverified':ctx.assessed?'Explicit parent geometry and basis recorded':'Parent engineering context unassessed'}{ctx.id!==undefined?' · OD '+(ctx.od!*1000).toFixed(3)+' mm · wall '+(ctx.wall!*1000).toFixed(3)+' mm · bore '+(ctx.id*1000).toFixed(3)+' mm':''}{ctx.clearance!==undefined?' · nominal bore minus insertion '+(ctx.clearance*1000).toFixed(3)+' mm (not true tip clearance)':''}</p>
  {ctx.clearance!==undefined&&ctx.clearance<=0&&<p role="alert">Insertion exceeds or equals declared bore; review actual nozzle offset and opposite wall. No automatic geometry correction.</p>}
  {ctx.issues.length>0&&<p role="alert">{ctx.issues.join(' ')}</p>}
  <button onClick={begin}>Edit parent section evidence</button>
  {draft&&<div className="canvas-precision-editor" aria-label="Parent section precision editor" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();setDraft(null)}}}>
   {sectionKeys.map((k,i)=><label key={k}>{labels[i]}<input aria-label={labels[i]} value={String(draft[k]??'')} onChange={e=>setDraft({...draft,[k]:e.target.value})}/></label>)}
   {next.issues.length>0&&<p role="alert">{next.issues.join(' ')}</p>}<div className="local-actions"><button disabled={!!next.issues.length} onClick={()=>{const v={...values};for(const k of sectionKeys){const x=draft[k];if(String(x??'').trim())v[k]=x;else delete v[k]}onApply(v);setDraft(null)}}>Apply parent context</button><button onClick={()=>setDraft(null)}>Cancel parent context</button></div>
  </div>}
  <p>{method==='TW_EI'?'Historical EI T4: dry frequency and categorical parent-wall modifier remain the existing screening correlation.':'Beam FEM: fixed or explicitly positive springs; dry includes declared sensor mass; added mass is separately declared. No EI LOF.'}</p>
  <details><summary>Source authority and unresolved method evidence</summary><p><strong>Controlled T4 master {sourceRecord.sourceStatus.replace(/_/g,' ')}.</strong> Candidate record at 3D_Converters {sourceRecord.commit.slice(0,7)}, Table T4-1: controlled-source reconciliation and rights still required. Schedule categorical; no interpolation or inferred gussets.</p><p>Source record SHA-256: <code>{sourceRecord.sources[0].sha256}</code></p><p>Independent ASME example evidence only partial (Reynolds {sourceRecord.asmeIndependentReynolds} vs {sourceRecord.asmePublishedReynolds}; shedding {sourceRecord.asmeIndependentSheddingHz} vs {sourceRecord.asmePublishedSheddingHz} Hz). Full ASME PTC 19.3 TW structural, pressure, stress, fatigue and LOF not implemented/qualified. No design/plant authority.</p></details>
 </section>
}

export function TwModeProbe({result}:{result:EngineeringResult}){
 const series=result.series?.find(s=>s.label==='Normalized fundamental mode');
 const [index,setIndex]=useState(0);
 if(!series||series.x.length!==series.y.length||!series.x.length)return null;
 const i=Math.min(index,series.x.length-1);
 return <div className="tw-mode-probe"><label>Probe exact computed mode node<select aria-label="Probe exact computed mode node" value={i} onChange={e=>setIndex(Number(e.target.value))}>{series.x.map((x,j)=><option value={j} key={j}>{j} · {(x*1000).toPrecision(7)} mm</option>)}</select></label><p data-tw-mode-probe={i}>Station {series.x[i]} m · normalized displacement {series.y[i]} (dimensionless)</p><p>Dry incl. sensor: {String(result.values.dry_frequency_hz??'not assessed')} Hz · mass-adjusted: {String(result.values.wet_reduced_frequency_hz??'not assessed')} Hz · excitation: {String(result.values.shedding_hz??'not assessed')} Hz. No inferred wet mass or absolute dynamic amplitude.</p></div>
}
