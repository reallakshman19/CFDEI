import type {DirectToolsProps} from './DirectAuthoringTools';
import {directSupportRows,type DirectAxialRow,type DirectPoint} from '../engineering/uxml/directAuthoring';
import {appendReviewedAssembly} from '../engineering/uxml/directContinuousRun';
import {appendRouteLeg,reviewedRouteLeg,bindRouteSupport,composeRouteTokens,placeRouteAssembly,type RouteAssembly,type RoutePreview} from '../engineering/uxml/directRouteAssembly';
import type {AuthorDraft} from '../engineering/uxml/pipingAuthoring';
import type {PointMm} from '../engineering/uxml/model';

type Pending={base:AuthorDraft;key:string;result:RoutePreview};
export type RouteAssemblySession={route:RouteAssembly;templates:RouteAssembly[];selected:string;command:string;commandBinding:string;host:string;station:string;preset:string;preview:Pending|null};
const emptyRoute=():RouteAssembly=>({name:'New route assembly',legs:[],supports:[]});
export const emptyRouteAssemblySession=():RouteAssemblySession=>({route:emptyRoute(),templates:[],selected:'',command:'',commandBinding:'',host:'',station:'',preset:'',preview:null});
export const routeReviewKey=(p:Pick<DirectToolsProps,'precision'|'defaults'>)=>{const s=p.precision!;return JSON.stringify([s.startId,s.x,s.y,s.z,s.independent,p.defaults.line,s.route.route,s.route.command])};
export function activeRoutePreview(draft:AuthorDraft,defaults:DirectToolsProps['defaults'],precision:NonNullable<DirectToolsProps['precision']>){
 const pending=precision.route.preview;
 return pending&&pending.base===draft&&pending.key===routeReviewKey({precision,defaults})?pending.result:null;
}
const n=(v:string,label:string)=>{if(!v.trim()||!Number.isFinite(Number(v)))throw Error('Enter finite '+label);return Number(v)};
export function DirectRouteAssemblyPanel({p,point,vector,fitting,pipe}:{p:DirectToolsProps;point:()=>DirectPoint;vector:()=>PointMm;fitting:()=>DirectAxialRow;pipe:(length:number)=>DirectAxialRow}){
 const precision=p.precision!,s=precision.route,route=s.route;
 const patch=(v:Partial<RouteAssemblySession>)=>p.setPrecision?.({route:{...s,...v}});
 const edit=(r:RouteAssembly)=>patch({route:r,preview:null});
 const append=(rows:DirectAxialRow[])=>p.perform(()=>{edit(appendRouteLeg(route,reviewedRouteLeg(p.draft,vector(),p.defaults.elbowRadius,rows)))});
 const commandBinding=JSON.stringify([p.defaults,precision.reverse,precision.templates,route]);
 const active=activeRoutePreview(p.draft,p.defaults,precision);
 const chosen=precision.templates.find(t=>t.name===precision.templateName);
 const host=s.host.split(':').map(Number),member=route.legs[host[0]!]?.assembly.rows[host[1]!];
 const place=()=>p.perform(()=>{if(!active)throw Error('Route preview is stale; review current geometry and exact start again');p.apply(active.draft,'Placed reviewed route '+route.name+' · '+active.members.flat().length+' physical members · '+active.addedSupports.length+' supports in one transaction');p.setPrecision?.({startId:active.endId,independent:false,route:{...s,preview:null}});p.select({kind:'node',id:active.endId});p.focusExact?.(active.draft.nodes.find(n=>n.id===active.endId)!);});
 return <details><summary>Multi-turn route &amp; support assemblies</summary>
  <small>Compose exact relative legs from individually entered lengths or reviewed fitting assemblies. Bind restraints to the physical member row, not a generated joint ID. Review the ghost on the canvas before one atomic placement. Directions are global; reuse translates the route without rotating global restraints.</small>
  <label>Route assembly name<input aria-label="Route assembly name" value={route.name} onChange={e=>edit({...route,name:e.target.value})}/></label>
  <label>Pipe legs: signed axes and individual lengths (mm)<input aria-label="Route pipe leg command" value={s.command} placeholder="+X 1000 500 +Z 800" onPaste={e=>e.preventDefault()} onChange={e=>patch({command:e.target.value,commandBinding:e.target.value?(s.command?s.commandBinding:commandBinding):''})} onKeyDown={e=>{if(e.key==='Enter'){e.preventDefault();p.perform(()=>{if(s.commandBinding!==commandBinding)throw Error('Route command settings changed; clear the typed command and review again');const r=composeRouteTokens(p.draft,p.defaults,route,s.command,precision.templates,precision.reverse);patch({route:r,command:'',commandBinding:'',preview:null})})}}}/></label>
  <small>Enter queues explicit spans. Optional typed tokens: =X:Y:Z direction, @1 reviewed axial template, !REST:TO support on the last physical member (FROM/TO or exact station). Each token must be entered; no clipboard input.</small>
  <div aria-label="Route command reviewed template numbers">{precision.templates.map((t,i)=><small key={t.name}>@{i+1} {t.name} · {t.rows.length} members </small>)}</div>
  <label>Exact oblique or single span length mm<input type="number" step="any" aria-label="Route single pipe length mm" value={precision.pipeLength} onChange={e=>p.setPrecision?.({pipeLength:e.target.value})}/></label>
  <div className="local-actions">
   <button disabled={!precision.pipeLength.trim()} onClick={()=>p.perform(()=>append([pipe(n(precision.pipeLength,'pipe length'))]))}>Queue exact pipe leg</button>
   <button onClick={()=>append([fitting()])}>Queue current fitting leg</button>
   <button disabled={!chosen} onClick={()=>p.perform(()=>append(appendReviewedAssembly(p.draft,[],chosen!)))}>Queue saved axial assembly</button>
  </div>
  <details><summary>Review individual route members</summary><ol aria-label="Reviewed route members">{route.legs.map((leg,i)=><li key={i}>
    <small>Leg {i+1}: {leg.axis.x},{leg.axis.y},{leg.axis.z} · R {leg.radius||'unknown'} mm</small>
    <div className="local-actions">{leg.assembly.rows.map((r,j)=><button key={j} aria-label={'Bind support to route member '+(i+1)+'.'+(j+1)} aria-pressed={s.host===i+':'+j} disabled={!['PIPE','RIGID'].includes(r.kind)} onClick={()=>patch({host:i+':'+j,station:''})}>{i+1}.{j+1} {r.kind} {r.length} mm · {r.profileId}{r.reverse?' · FROM/TO reversed':''}{r.mass===null?'':' · '+r.mass+' kg'}</button>)}</div>
    <button aria-label={'Remove route leg '+(i+1)} onClick={()=>patch({route:{...route,legs:route.legs.filter((_,j)=>j!==i),supports:route.supports.filter(x=>x.leg!==i).map(x=>({...x,leg:x.leg>i?x.leg-1:x.leg}))},host:'',preview:null})}>Remove leg &amp; its support bindings</button>
  </li>)}</ol></details>
  {member&&<div className="direct-fields"><small>Host {host[0]!+1}.{host[1]!+1} · {member.kind} · {member.length} mm (station from physical FROM)</small>
   <label>Route support station mm<input type="number" step="any" aria-label="Route support station mm" value={s.station} onChange={e=>patch({station:e.target.value})}/></label>
   <div className="local-actions">{['REST','REST+GUIDE','ANCHOR','REST+LINESTOP','GUIDE','LINESTOP','HOLDDOWN'].map(preset=><button key={preset} aria-pressed={(s.preset||p.defaults.supportPreset)===preset} aria-label={'Route support preset '+preset} onClick={()=>patch({preset})}>{preset}</button>)}</div>
   <small>Uses visible project support properties, including explicit individual-row overrides. Confirm on the restraint summary below.</small>
   <button onClick={()=>p.perform(()=>{const rows=directSupportRows(s.preset||p.defaults.supportPreset,p.defaults);patch({route:bindRouteSupport(route,{leg:host[0]!,row:host[1]!,stationMm:n(s.station,'station'),rows}),host:'',station:'',preview:null})})}>Bind reviewed route support</button>
  </div>}
  <details><summary>Review individual route support bindings</summary><ul aria-label="Route support bindings">{route.supports.map((s,i)=><li key={i}>{s.leg+1}.{s.row+1} @ {s.stationMm} mm · {s.rows.map(r=>r.kind+' '+(r.orientation?.direction??'orientation unknown')+' · friction '+(r.frictionCoefficient??'unknown')+' · gap '+(r.gapMm??'unknown')+' · stiffness '+(r.stiffnessNPerMm??'unknown')+' · spring '+(r.springRateNPerMm??'unknown')+(r.unilateral?' · unilateral':'')).join(' / ')} <button aria-label={'Remove route support '+(i+1)} onClick={()=>edit({...route,supports:route.supports.filter((_,j)=>i!==j)})}>×</button></li>)}</ul></details>
  <small>{route.legs.reduce((n,l)=>n+l.assembly.rows.length,0)} physical members · {route.supports.length} explicit support positions</small>
  <div className="local-actions">
   <button disabled={!route.legs.length||!!s.command.trim()} onClick={()=>p.perform(()=>{const result=placeRouteAssembly(p.draft,p.defaults,point(),route,precision.independent);patch({preview:{base:p.draft,key:routeReviewKey(p),result}});p.focusRoutePreview?.(result.draft)})}>Preview route on canvas</button>
   <button disabled={!active||!!s.command.trim()} onClick={place}>Place reviewed route assembly</button>
   <button onClick={()=>patch({route:emptyRoute(),command:'',commandBinding:'',host:'',station:'',preview:null,selected:''})}>Clear route builder</button>
   <button disabled={!active||!!s.command.trim()} onClick={()=>p.perform(()=>{if(s.templates.some(t=>t.name===route.name))throw Error('Use a unique route template name');patch({templates:[...s.templates,structuredClone(route)],selected:route.name})})}>Save reviewed route template</button>
  </div>
  {active&&<div role="status" aria-label="Route preview summary">{active.members.flat().length} physical members · {active.addedComponents.filter(c=>c.kind==='ELBOW').length} visual elbows · {active.addedSupports.length} support locations · geometry only. {active.warnings.join(' ')}</div>}
  {s.preview&&!active&&<small>Preview stale: review the new start, route or model before committing.</small>}
  <label>Saved route templates<select aria-label="Saved route template" value={s.selected} onChange={e=>patch({selected:e.target.value})}><option value="">Choose saved route</option>{s.templates.map(t=><option key={t.name}>{t.name}</option>)}</select></label>
  <button disabled={!s.selected} onClick={()=>{const r=s.templates.find(t=>t.name===s.selected);if(r)patch({route:structuredClone(r),preview:null,host:'',station:'',command:'',commandBinding:''})}}>Load reviewed route into builder</button>
 </details>;
}
