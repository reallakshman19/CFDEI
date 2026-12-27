import type {DirectToolsProps} from './DirectAuthoringTools';
import {directAxialSequence,type DirectAxialRow,type DirectPoint} from '../engineering/uxml/directAuthoring';
import {defineAssembly,placeAssembly,type ReviewedAssembly} from '../engineering/uxml/directAssemblies';
import {norm,type PointMm} from '../engineering/uxml/model';

export type PrecisionSession={startId:string;x:string;y:string;z:string;dx:string;dy:string;dz:string;independent:boolean;reverse:boolean;name:string;rows:DirectAxialRow[];templates:ReviewedAssembly[];templateName:string;pipeLength:string;pipeMass:string};
export const emptyPrecision=():PrecisionSession=>({startId:'',x:'',y:'',z:'',dx:'',dy:'',dz:'',independent:false,reverse:false,name:'',rows:[],templates:[],templateName:'',pipeLength:'',pipeMass:''});
const number=(v:string,label:string)=>{if(!v.trim()||!Number.isFinite(Number(v)))throw Error('Enter finite '+label);return Number(v)};
export function DirectPrecisionPanel({p}:{p:DirectToolsProps}){
 const s=p.precision;if(!s||!p.setPrecision)return null;const set=p.setPrecision;
 const draft=p.draft,profile=p.defaults.profileId;
 const input=(label:string,key:keyof Pick<PrecisionSession,'x'|'y'|'z'|'dx'|'dy'|'dz'|'pipeLength'|'pipeMass'>)=><label>{label}<input type="number" step="any" aria-label={label} value={s[key]} onChange={e=>set({[key]:e.target.value})}/></label>;
 const point=():DirectPoint=>{if(s.startId){const n=draft.nodes.find(n=>n.id===s.startId);if(!n)throw Error('Selected start port no longer exists; select again');return {...n,nodeId:n.id}}return {x:number(s.x,'start X'),y:number(s.y,'start Y'),z:number(s.z,'start Z')}};
 const vector=():PointMm=>({x:number(s.dx,'direction X'),y:number(s.dy,'direction Y'),z:number(s.dz,'direction Z')});
 const fitting=():DirectAxialRow=>({kind:p.placement.kind,length:p.placement.length,mass:p.placement.mass,profileId:profile,secondaryProfileId:p.placement.kind==='REDUCER'?p.placement.secondaryProfileId:undefined,reverse:s.reverse,catalogue:p.placement.catalogue});
 const pipe=(length:number):DirectAxialRow=>({kind:'PIPE',length,mass:s.pipeMass.trim()?number(s.pipeMass,'pipe dry mass'):null,profileId:profile,reverse:s.reverse});
 const apply=(rows:DirectAxialRow[],template?:ReviewedAssembly)=>p.perform(()=>{const start=point(),v=vector();const r=template?placeAssembly(draft,p.defaults,start,v,template,s.independent):directAxialSequence(draft,p.defaults,start,v,rows,s.independent);p.apply(r.draft,'Placed exact '+r.generated.length+' physical member(s)'+(template?' from reviewed assembly '+template.name:''));set({startId:r.endId,independent:false});p.select({kind:'node',id:r.endId});p.focusExact?.(r.draft.nodes.find(n=>n.id===r.endId)!);});
 const selected=s.templates.find(t=>t.name===s.templateName);
 return <details className="direct-insert"><summary>Exact 3D routing &amp; assemblies</summary><small>Set an explicit world start or existing port. Vector is the pipe displacement; for fittings and assemblies it is the direction, while reviewed face-to-face lengths determine the end.</small>
 <div className="direct-fields"><label>Exact active profile<select aria-label="Exact active profile" value={p.defaults.profileId} onChange={e=>p.setDefaults({profileId:e.target.value})}><option value="">Choose profile</option>{draft.profiles.map(pr=><option key={pr.id} value={pr.id}>{pr.id} · {pr.odMm} × {pr.wallMm}</option>)}</select></label><label>Turn radius mm<input type="number" step="any" aria-label="Exact routing elbow radius mm" value={p.defaults.elbowRadius} onChange={e=>p.setDefaults({elbowRadius:e.target.value})}/></label></div>
 <label>Start port<select aria-label="Exact route start port" value={s.startId} onChange={e=>set({startId:e.target.value})}><option value="">New exact world start</option>{draft.nodes.map(n=><option key={n.id} value={n.id}>{n.id} · {n.x}, {n.y}, {n.z}</option>)}</select></label>
 {!s.startId&&<div className="direct-fields">{input('Exact start X mm','x')}{input('Exact start Y mm','y')}{input('Exact start Z mm','z')}</div>}
 {p.selected?.kind==='node'&&<button onClick={()=>set({startId:p.selected!.id})}>Use selected exact port</button>}
 <button onClick={()=>p.perform(()=>p.focusExact?.(point()))}>Center drawing at exact start</button>
 <label><input type="checkbox" aria-label="Independent coincident exact ports" checked={s.independent} onChange={e=>set({independent:e.target.checked})}/>Keep coincident new ports independent (explicit)</label>
 <div className="direct-fields">{input('Exact vector X mm','dx')}{input('Exact vector Y mm','dy')}{input('Exact vector Z mm','dz')}{input('Exact pipe dry mass kg (optional)','pipeMass')}</div>
 <label><input type="checkbox" aria-label="Reverse exact member FROM TO" checked={s.reverse} onChange={e=>set({reverse:e.target.checked})}/>Reverse member FROM/TO, retain direction of placement</label>
 <small>Active fitting: {p.placement.kind} · {p.placement.length||'length unknown'} mm · {p.placement.mass===null?'mass unknown':p.placement.mass+' kg'}</small>
 <div className="local-actions"><button onClick={()=>p.perform(()=>apply([pipe(norm(vector()))]))}>Place exact pipe</button><button onClick={()=>apply([fitting()])}>Place exact fitting</button></div>
 <hr/><h4>Reusable axial assembly</h4><small>Build one reviewed template from explicit individual component choices; no schedule paste. Scope is the open project session.</small>
 <div className="direct-fields"><label>Assembly name<input aria-label="Assembly name" value={s.name} onChange={e=>set({name:e.target.value})}/></label>{input('Assembly pipe length mm','pipeLength')}</div>
 <div className="local-actions"><button onClick={()=>p.perform(()=>set({rows:[...s.rows,pipe(number(s.pipeLength,'assembly pipe length'))]}))}>Append pipe to assembly</button><button onClick={()=>set({rows:[...s.rows,fitting()]})}>Append current fitting</button></div>
 <ol>{s.rows.map((row,i)=><li key={i}>{row.kind} · {row.length} mm · {row.profileId}{row.secondaryProfileId?' → '+row.secondaryProfileId:''} · {row.mass===null?'mass unknown':row.mass+' kg'}{row.reverse?' · reversed':''} <button aria-label={'Remove assembly row '+(i+1)} onClick={()=>set({rows:s.rows.filter((_,j)=>j!==i)})}>×</button></li>)}</ol>
 <p>{s.rows.length} members · {s.rows.reduce((n,r)=>n+r.length,0)} mm</p><div className="local-actions"><button onClick={()=>p.perform(()=>{const a=defineAssembly(draft,s.name,s.rows);if(s.templates.some(t=>t.name===a.name))throw Error('Choose a unique assembly name');set({templates:[...s.templates,a],templateName:a.name,rows:[],name:''})})}>Save reviewed assembly</button><button onClick={()=>set({rows:[]})}>Clear assembly builder</button></div>
 <label>Saved assembly<select aria-label="Saved reviewed assembly" value={s.templateName} onChange={e=>set({templateName:e.target.value})}><option value="">Choose reviewed assembly</option>{s.templates.map(t=><option key={t.name}>{t.name}</option>)}</select></label>
 {selected&&<><small>{selected.rows.map(r=>r.kind+' '+r.length+' mm').join(' + ')}</small><div className="local-actions"><button onClick={()=>apply(selected.rows,selected)}>Place reviewed assembly</button><button onClick={()=>set({name:selected.name+' copy',rows:structuredClone(selected.rows)})}>Copy assembly to builder</button><button onClick={()=>set({templates:s.templates.filter(t=>t.name!==selected.name),templateName:''})}>Remove template</button></div></>}
 </details>;
}
