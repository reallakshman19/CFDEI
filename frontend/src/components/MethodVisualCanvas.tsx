import {useEffect,useMemo,useRef,useState,type KeyboardEvent,type ReactNode,type RefObject} from 'react';
import type {Field} from '../engineering/profiles';
import type {Method} from '../engineering/runner';
import type {FieldValues,EngineeringResult} from '../engineering/values';
import {canonicalValue,displayValue,displayUnitLabel,inputDisplayUnit} from '../engineering/workbenchPresentation';
import {CanvasContextMenu,menuFromControl,menuFromPointer,menuKey,type CanvasMenuAnchor} from './CanvasContextMenu';
import {AcousticTableEditor} from './AcousticTableEditor';
import {fieldValue,fingerprint,parseVisual,type VisualRow,type VisualDocument} from '../workspace/acousticVisual';

export const r15Methods=['FIP_EI','FIP','BRANCH_ACOUSTIC','TW_EI','TW','SBC'] as const;
export type VisualMethod=typeof r15Methods[number];
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const nonnegative=new Set(['bore_m','end_correction_m','velocity_m_s','sensor_mass_kg_m','added_mass_kg_m','sensor_point_mass_kg','sensor_point_location_m','tip_mass_kg','geometry_score','location_score','main_lof','source_pressure_pa','attenuation_np_m','termination_r','id_m']);
const signed=new Set(['tip_force_n','termination_x']);
const integers=new Set(['modes','elements','iterations','sweeps']);
type Edit={field:Field;original:string;draft:string;basis:string;trigger:HTMLElement|SVGElement};
type History={before:FieldValues;after:FieldValues};
type Target={table:'nodes'|'edges'|'segments';index:number};
type Props={method:VisualMethod;values:FieldValues;fields:Field[];engineeringUnits:boolean;result:EngineeringResult|null;hasAdoption:boolean;onEdit:(next:FieldValues)=>void;onInspect:(key:string)=>void};
const definition:Record<VisualMethod,{title:string;sub:string;keys:string[];results:string[]}>={
 FIP_EI:{title:'Sidebranch screening',sub:'EI quarter-wave / turbulence screening; not a lock-in or pressure-amplitude prediction.',keys:['main_id_m','diameter_m','length_m','sound_m_s','density_kg_m3','viscosity_pa_s','velocity_m_s'],results:['acoustic_hz','excitation_hz','lof']},
 FIP:{title:'Segmented acoustic transmission line',sub:'Primary tube plus ordered additional segments. End correction and terminations are explicit; forcing is separate.',keys:['length_m','diameter_m','end_correction_m','left','right','sound_m_s','density_kg_m3','modes','strouhal','velocity_m_s','throat_m','forcing_hz','source_pressure_pa','attenuation_np_m','forced_termination','termination_r','termination_x'],results:['fundamental_hz','second_mode_hz','excitation_hz','travel_time_s']},
 BRANCH_ACOUSTIC:{title:'Metric acoustic network',sub:'Topology schematic only. Shared junction pressure and natural volume-flow conservation; node and edge properties are explicit.',keys:['modes','tolerance','sweeps'],results:['fundamental_hz','nodes','edges','pressure_dofs','maximum_eigen_residual']},
 TW_EI:{title:'Historical EI thermowell profile',sub:'Historical screening; parent schedule and four-way gussets are categorical inputs, not an inferred spring stiffness.',keys:['shape','length_m','root_od_m','tip_od_m','bore_m','reduced_length_m','parent_schedule','gussets','velocity_m_s','density_kg_m3','young_pa','solid_density'],results:['dry_structural_hz','mounted_frequency_hz','excitation_hz','frequency_ratio','lof']},
 TW:{title:'Thermowell beam model',sub:'Explicit root condition, material, sensor / added mass, signed force. Normalized mode is not absolute deflection.',keys:['geometry','length_m','root_od_m','tip_od_m','bore_m','reduced_length_m','mounting','root_translation_n_m','root_rotation_nm_rad','sensor_point_mass_kg','sensor_point_location_m','sensor_mass_kg_m','added_mass_kg_m','tip_force_n','young_pa','solid_density','elements'],results:['fundamental_hz','dry_frequency_hz','wet_reduced_frequency_hz','tip_deflection_m','nominal_root_bending_pa']},
 SBC:{title:'Small-bore cantilever and EI inputs',sub:'Optional tubular cantilever and independent supplied EI scores. Ideal attachment; no weld fatigue or restraint inference.',keys:['od_m','id_m','length_m','tip_mass_kg','tip_force_n','young_pa','density_kg_m3','geometry_score','location_score','main_lof'],results:['first_rayleigh_hz','tip_displacement_m','nominal_stress_pa','lof']}
};
const displayText=(method:Method,f:Field,values:FieldValues,eng:boolean)=>{const u=eng?inputDisplayUnit(method,f.key,values):undefined;return u?displayValue(values[f.key],u):String(values[f.key]??'');};
function conditionText(raw:unknown){return raw==='open'?'Open · pressure release':raw==='rigid'?'Rigid · zero flow':raw==='junction'?'Junction':'Not entered';}
const finitePositive=(x:number|undefined):x is number=>x!==undefined&&Number.isFinite(x)&&x>0;

export default function MethodVisualCanvas({method,fields,values,engineeringUnits,result,hasAdoption,onEdit,onInspect}:Props){
 const def=definition[method],fp=fingerprint(values),basis=fp+'|'+engineeringUnits;
 const [editor,setEditor]=useState<Edit|null>(null),[menu,setMenu]=useState<{field:Field;anchor:CanvasMenuAnchor}|null>(null),[networkMenu,setNetworkMenu]=useState<{target:Target;anchor:CanvasMenuAnchor}|null>(null);
 const [target,setTarget]=useState<Target|undefined>(),[selectionSeq,setSelectionSeq]=useState(0);
 const [past,setPast]=useState<History[]>([]),[future,setFuture]=useState<History[]>([]),[notice,setNotice]=useState('');const editControl=useRef<HTMLInputElement|HTMLSelectElement>(null);
 const h=past[past.length-1],r=future[future.length-1],canUndo=!!h&&fingerprint(h.after)===fp,canRedo=!!r&&fingerprint(r.before)===fp;
 const isGraph=method==='BRANCH_ACOUSTIC',isLine=method==='FIP',isNetwork=isGraph||isLine,rawKey=isGraph?'graph_json':'segments_json';
 const parsed=useMemo(()=>{if(!isNetwork)return null;try{return parseVisual(isGraph?'graph':'segments',values[rawKey]);}catch{return null;}},[isNetwork,isGraph,values[rawKey]]);
 const field=(k:string)=>fields.find(f=>f.key===k);
 const fieldName=(f:Field)=>{const u=engineeringUnits?inputDisplayUnit(method,f.key,values):undefined;return u?displayUnitLabel(f.label,u):f.label;};
 const available=def.keys.map(field).filter((f):f is Field=>!!f);
 useEffect(()=>{if(editor&&editor.basis!==basis){setEditor(null);setNotice('Preview cancelled: input or display-unit basis changed.');}if(menu&& !field(menu.field.key))setMenu(null);},[basis,editor,fields,menu]);
 useEffect(()=>{if(editor)editControl.current?.focus();},[editor?.field.key,editor?.trigger]);
 const open=(f:Field,trigger:HTMLElement|SVGElement)=>{const original=displayText(method,f,values,engineeringUnits);setEditor({field:f,original,draft:original,basis,trigger});setNotice('');};
 const close=()=>{const trigger=editor?.trigger;setEditor(null);trigger?.isConnected&&trigger.focus();};
 const apply=(next:FieldValues)=>{if(fingerprint(next)===fp){setNotice('No input change; result retained.');return;}setPast(p=>[...(canUndo?p:[]).slice(-19),{before:{...values},after:next}]);setFuture([]);onEdit(next);setNotice('Exact case input changed; recalculate. Undo restores values, not prior results or adopted evidence.');};
 const invalid=!!editor&&editor.draft!==''&&(editor.field.options?!editor.field.options.includes(editor.draft):!numeric.test(editor.draft.trim())||!Number.isFinite(Number(editor.draft))||(!signed.has(editor.field.key)&&(nonnegative.has(editor.field.key)?Number(editor.draft)<0:Number(editor.draft)<=0))||integers.has(editor.field.key)&&!Number.isSafeInteger(Number(editor.draft)));
 function commit(){if(!editor||editor.basis!==basis||invalid)return;const f=editor.field,u=engineeringUnits?inputDisplayUnit(method,f.key,values):undefined;const candidate=u?canonicalValue(editor.draft,u):editor.draft;
  if(editor.original===editor.draft||!f.options&&editor.draft!==''&&editor.original!==''&&Number(candidate)===Number(values[f.key])){close();setNotice('No input change; result retained.');return;}apply({...values,[f.key]:candidate});close();}
 const undo=()=>{if(!canUndo||!h)return;setEditor(null);setPast(p=>p.slice(0,-1));setFuture(p=>[...p,h]);onEdit({...h.before});setNotice('Visual input restored; review and recalculate.');};
 const redo=()=>{if(!canRedo||!r)return;setEditor(null);setFuture(p=>p.slice(0,-1));setPast(p=>[...p,r]);onEdit({...r.after});setNotice('Visual edit redone; recalculate.');};
 const selectRow=(t:Target)=>{setTarget(t);setSelectionSeq(s=>s+1);};
 const hot=(k:string,x:number,y:number,labelText:string):ReactNode=>{const f=field(k);if(!f)return <text x={x} y={y} className="r15-axis">{labelText}</text>;
  return <g role="button" tabIndex={0} data-visual-hotspot={k} className="r15-svg-hot" aria-label={'Diagram: edit '+fieldName(f)} onClick={e=>open(f,e.currentTarget)} onContextMenu={e=>setMenu({field:f,anchor:menuFromPointer(e)})} onKeyDown={(e:KeyboardEvent<SVGGElement>)=>{if(menuKey(e)){e.preventDefault();setMenu({field:f,anchor:menuFromControl(e.currentTarget)});}else if(e.key==='Enter'||e.key===' '){e.preventDefault();open(f,e.currentTarget);}}}><rect x={x-4} y={y-15} width={Math.min(205,Math.max(52,labelText.length*7+10))} height="21" rx="4"/><text x={x+2} y={y}>{labelText}</text><title>{fieldName(f)} · {displayText(method,f,values,engineeringUnits)||'not entered'}</title></g>;};
 const rowHot=(t:Target,inner:ReactNode,label:string)=> <g role="button" tabIndex={0} aria-label={label} data-visual-row={t.table+'-'+t.index} className="r15-graph-object" onClick={()=>selectRow(t)} onContextMenu={e=>setNetworkMenu({target:t,anchor:menuFromPointer(e)})} onKeyDown={(e:KeyboardEvent<SVGGElement>)=>{if(menuKey(e)){e.preventDefault();setNetworkMenu({target:t,anchor:menuFromControl(e.currentTarget)});}else if(e.key==='Enter'||e.key===' '){e.preventDefault();selectRow(t);}}}>{inner}<title>{label}</title></g>;
 const num=(k:string)=>fieldValue(values,k);
 const L=num('length_m'),D=num(method==='SBC'?'od_m':'root_od_m'),d=num(method==='SBC'?'id_m':'bore_m'),tip=method==='SBC'?D:num('tip_od_m'),step=num('reduced_length_m'),shape=method==='TW_EI'?values.shape:values.geometry;
 const geometryValid=(method==='SBC'||(method==='TW_EI'?['straight','tapered','stepped']:['tapered','stepped']).includes(String(shape)))&&finitePositive(L)&&finitePositive(D)&&finitePositive(tip)&&d!==undefined&&Number.isFinite(d)&&d>=0&&d<Math.min(D,tip)&&tip<=D&&(shape!=='stepped'||finitePositive(step)&&step<L)&&(shape!=='straight'||D===tip);
 const rootR=31,tipR=geometryValid?Math.max(3,rootR*tip!/D!):18,boreR=geometryValid?rootR*d!/D!:0,stepX=geometryValid&&shape==='stepped'?90+340*(L!-step!)/L!:270;
 const profile=shape==='stepped'? `M90 ${114-rootR}H${stepX}V${114-tipR}H430V${114+tipR}H${stepX}V${114+rootR}H90Z`:`M90 ${114-rootR}L430 ${114-tipR}V${114+tipR}L90 ${114+rootR}Z`;
 function graphPicture(doc:Extract<VisualDocument,{kind:'graph'}>){
  if(!doc.nodes.length)return <text x="260" y="110" textAnchor="middle" className="r15-axis">No nodes declared · open graph editor</text>;
  if(doc.nodes.length>16||doc.edges.length>25)return <text x="260" y="110" textAnchor="middle" className="r15-axis">Large graph: open exact node / edge tables</text>;
  const positions=doc.nodes.map((_,i)=>({x:260+195*Math.cos(2*Math.PI*i/doc.nodes.length-Math.PI/2),y:130+76*Math.sin(2*Math.PI*i/doc.nodes.length-Math.PI/2)}));
  const locate=(id:unknown)=>doc.nodes.findIndex(n=>n.id===id);
  return <>{doc.edges.map((e,i)=>{const a=positions[locate(e.from)],b=positions[locate(e.to)];if(!a||!b)return null;return <g key={i}>{rowHot({table:'edges',index:i},<><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} strokeWidth="15" stroke="transparent"/><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="r15-network-edge"/><text x={(a.x+b.x)/2} y={(a.y+b.y)/2-5} className="r15-axis" textAnchor="middle">E{i+1}</text></>,'Edit edge '+(i+1)+' '+String(e.from)+' to '+String(e.to))}</g>;})}
   {doc.nodes.map((n,i)=>{const a=positions[i];return <g key={i}>{rowHot({table:'nodes',index:i},<><circle cx={a.x} cy={a.y} r="13" className={'r15-node '+(n.condition==='open'?'r15-node-open':n.condition==='rigid'?'r15-node-rigid':'')}/><text x={a.x} y={a.y+4} textAnchor="middle" className="r15-node-label">{String(n.id??'?').slice(0,8)}</text><text x={a.x} y={a.y+27} textAnchor="middle" className="r15-axis">{String(n.condition||'?')}</text></>,'Edit node '+(i+1)+' '+String(n.id??'not entered'))}</g>;})}</>;
 }
 function linePicture(){
  const segs=parsed?.kind==='segments'?parsed.segments:[],count=Math.min(segs.length+1,9),spacing=406/count;
  return <>{Array.from({length:count},(_,i)=>{const x=57+i*spacing;return <g key={i}>{i===0?<><rect x={x} y="92" width={spacing-2} height="44" className="r15-pipe"/><text x={x+spacing/2} y="119" className="r15-axis" textAnchor="middle">1</text></>:rowHot({table:'segments',index:i-1},<><rect x={x} y="92" width={spacing-2} height="44" className="r15-pipe"/><text x={x+spacing/2} y="119" className="r15-axis" textAnchor="middle">{i+1}</text></>,'Edit additional segment '+(i+1))}</g>;})}
   <line x1="57" y1="85" x2="57" y2="148" className={values.left==='rigid'?'r15-boundary-fixed':values.left==='open'?'r15-boundary-open':'r15-boundary-unknown'}/><line x1="463" y1="85" x2="463" y2="148" className={values.right==='rigid'?'r15-boundary-fixed':values.right==='open'?'r15-boundary-open':'r15-boundary-unknown'}/>
   {hot('left',57,49,values.left==='open'?'Open mouth':values.left==='rigid'?'Rigid mouth':'Mouth not entered')}{hot('right',331,49,values.right==='open'?'Open end':values.right==='rigid'?'Rigid end':'End not entered')}
   {hot('length_m',57,173,'Primary length')}{hot('diameter_m',242,173,'Primary diameter')}{hot('end_correction_m',57,205,'Explicit correction')}
   <text x="463" y="206" textAnchor="end" className="r15-axis">{segs.length>8?'+'+(segs.length-8)+' more in table':segs.length+' additional segments'}</text></>;
 }
 const mode=method==='TW'?result?.series?.find(s=>s.label==='Normalized fundamental mode'):undefined;
 const points=mode&&mode.x.length===mode.y.length&&mode.x.length>1&&mode.x.every(Number.isFinite)&&mode.y.every(Number.isFinite)&&mode.x[mode.x.length-1]!>0?mode.x.map((x,i)=>`${42+426*x/mode.x[mode.x.length-1]!},${71-46*mode.y[i]/Math.max(1,...mode.y.map(Math.abs))}`).join(' '):'';
 return <div className="r15-visual-pane" data-method-visual={method}>
  <div className="canvas-caption"><strong>{def.title}</strong><span>Input schematic · not to scale</span></div><p className="r15-visual-sub">{def.sub}</p>
  <svg viewBox="0 0 520 247" role="group" aria-label={def.title+' interactive schematic'} className="r15-diagram">
   <rect x="1" y="1" width="518" height="245" rx="7" className="canvas-sheet"/>
   {method==='FIP_EI'?<><rect x="35" y="145" width="450" height="55" className="r15-pipe"/><rect x="230" y="52" width="62" height="95" className="r15-pipe"/><line x1="227" y1="52" x2="295" y2="52" className="r15-boundary-fixed"/><path d="M45 172H207 M310 172H470" className="r15-centerline"/>{num("velocity_m_s")!>0&&<path d="M110 166l12 6-12 6 M399 166l12 6-12 6" className="r15-flow"/>}
     {hot('length_m',314,100,'Branch length')}{hot('diameter_m',72,94,'Branch ID')}{hot('main_id_m',50,221,'Main ID')}{hot('velocity_m_s',310,221,'Main velocity')}
     <text x="260" y="34" textAnchor="middle" className="r15-axis">Sidebranch · EI screening basis</text></>:isLine?linePicture():isGraph?parsed?.kind==='graph'?graphPicture(parsed):<text x="260" y="110" textAnchor="middle" className="r15-axis">Repair graph JSON in exact inputs</text>:<>
     <rect x="49" y="56" width="41" height="116" className="r15-parent"/>
     {method==='TW'&&values.mounting==='springs'?<path d="M49 100H60l4 -12 6 24 6 -12H90M49 133H60l4 -12 6 24 6 -12H90" fill="none" className="r15-spring"/>:method==='TW'&&values.mounting==='fixed'||method==='SBC'?<line x1="88" y1="55" x2="88" y2="174" className="r15-boundary-fixed"/>:null}
     <path d={profile} className="r15-pipe"/>{method==="TW_EI"&&values.gussets==="yes"&&<path d="M90 83L90 65L118 83Z M90 145L90 163L118 145Z" className="r15-gusset"><title>Four-way gussets explicitly declared; two visible in this schematic, not inferred stiffness.</title></path>}{geometryValid&&boreR>0&&<path d={`M90 ${114-boreR}H430V${114+boreR}H90Z`} className="r15-bore"/>}
     <path d="M90 114H430 M90 170H430 M90 165v12 M430 165v12" className="r15-centerline"/>
     {hot('length_m',193,189,'Insertion / span length')}{hot(method==='SBC'?'od_m':'root_od_m',95,57,method==='SBC'?'Branch OD':'Root OD')}{hot(method==='SBC'?'id_m':'tip_od_m',332,57,method==='SBC'?'Branch bore':'Tip OD')}
     {method!=='SBC'&&hot('bore_m',157,219,'Bore diameter')}{method!=='SBC'&&shape==='stepped'&&hot('reduced_length_m',332,219,'Reduced length')}
     {method==='TW'&&num('sensor_point_mass_kg')!>0&&finitePositive(L)&&num('sensor_point_location_m')!==undefined&&num('sensor_point_location_m')!>=0&&num('sensor_point_location_m')!<=L&&<circle cx={90+340*num('sensor_point_location_m')!/L} cy="114" r="7" className="r15-mass"><title>Explicit entered point sensor mass</title></circle>}
     {method==='SBC'&&num('tip_mass_kg')!>0&&<rect x="428" y="97" width="20" height="34" className="r15-mass"/>}
     {(method==='TW'||method==='SBC')&&Number.isFinite(num('tip_force_n'))&&num('tip_force_n')!==0&&<path d={num('tip_force_n')!>0?'M461 55V100l-6 -10m6 10 6 -10':'M461 170V125l-6 10m6 -10 6 10'} className="r15-force"><title>Signed entered tip force, schematic positive down</title></path>}
     <text x="260" y="29" textAnchor="middle" className="r15-axis">{geometryValid?'Profile follows entered diameter / step ratio':'Profile illustrative · incomplete or invalid dimensions'}</text>
    </>}
  </svg>
  {isGraph&&<p className="r15-visual-sub">Open = pressure release; rigid = zero volume flow; junction = shared pressure. Layout is not physical geometry.</p>}
  <div className="r15-field-chips" aria-label="Diagram precision fields">{available.map(f=><button key={f.key} data-visual-field={f.key} type="button" onClick={e=>open(f,e.currentTarget)} onContextMenu={e=>setMenu({field:f,anchor:menuFromPointer(e)})} onKeyDown={e=>{if(menuKey(e)){e.preventDefault();setMenu({field:f,anchor:menuFromControl(e.currentTarget)});}}}><span>{fieldName(f)}</span><strong>{displayText(method,f,values,engineeringUnits)||'Not entered'}</strong></button>)}</div>
  <div className="local-actions canvas-history"><button disabled={!canUndo} onClick={undo}>Undo visual edit</button><button disabled={!canRedo} onClick={redo}>Redo visual edit</button>{available[0]&&<button onClick={e=>setMenu({field:editor?.field??available[0],anchor:menuFromControl(e.currentTarget)})}>Visual actions ⋮</button>}</div>
  {notice&&<p data-visual-status role="status">{notice}</p>}
  {editor&&<section aria-label="Visual precision editor" className="canvas-precision-editor" data-visual-editor={editor.field.key} onKeyDown={e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}else if(e.key==='Enter'&&e.target===editControl.current&&editor.field.options===undefined){e.preventDefault();commit();}}}>
   <h4>{fieldName(editor.field)} · proposed value</h4><label>{fieldName(editor.field)}{editor.field.options?<select ref={editControl as RefObject<HTMLSelectElement>} aria-label="Proposed visual value" value={editor.draft} onChange={e=>setEditor({...editor,draft:e.target.value})}><option value="">Not entered</option>{editor.field.options.map(o=><option key={o}>{o}</option>)}</select>:<input ref={editControl as RefObject<HTMLInputElement>} aria-label="Proposed visual value" inputMode="decimal" value={editor.draft} onChange={e=>setEditor({...editor,draft:e.target.value})} aria-invalid={invalid||undefined}/>}</label>
   <p>Committed: {editor.original||'not entered'} → Proposed: {editor.draft||'not entered'}. The existing solver remains authoritative.</p>{invalid&&<p role="alert">Enter a valid finite number in the displayed units, or leave blank; select explicit options.</p>}{hasAdoption&&<p className="case-risk">Applying changes removes the existing fluid overlay; review before recalculation.</p>}
   <div className="local-actions"><button disabled={invalid} onClick={commit}>Apply visual change</button><button onClick={close}>Cancel visual change</button></div></section>}
  {isNetwork&&<AcousticTableEditor kind={isGraph?'graph':'segments'} raw={values[rawKey]} basis={fp} onApply={v=>apply({...values,[rawKey]:v})} onInspect={()=>onInspect(rawKey)} selection={target} selectionSeq={selectionSeq}/>}
  {points&&<section aria-label="Current normalized thermowell mode"><h4>Current computed normalized first mode</h4><svg viewBox="0 0 510 140" className="r15-diagram" role="img" aria-label="Normalized mode shape, not actual displacement"><line x1="42" y1="71" x2="468" y2="71" className="r15-centerline"/><polyline points={points} className="r15-mode-plot"/><text x="42" y="125" className="r15-axis">Root</text><text x="468" y="125" textAnchor="end" className="r15-axis">Tip</text></svg><p>Normalized shape only; signed static tip deflection remains in calculated results.</p></section>}
  {result&&<details className="r15-current-results"><summary>Current calculated metrics (read-only)</summary><dl>{def.results.filter(k=>k in result.values).map(k=><div key={k}><dt>{k.replace(/_/g,' ')}</dt><dd>{String(result.values[k]??'not assessed')}</dd></div>)}</dl></details>}
  {menu&&<CanvasContextMenu anchor={menu.anchor} title={fieldName(menu.field)} onClose={()=>setMenu(null)} items={[{label:'Edit exact value…',run:()=>open(menu.field,menu.anchor.trigger)},{label:'Inspect input field',run:()=>onInspect(menu.field.key)}]}/>}
  {networkMenu&&<CanvasContextMenu anchor={networkMenu.anchor} title="Acoustic topology" onClose={()=>setNetworkMenu(null)} items={[{label:'Edit selected table row…',run:()=>selectRow(networkMenu.target)},{label:'Inspect exact JSON',run:()=>onInspect(rawKey)}]}/>}
 </div>;
}
