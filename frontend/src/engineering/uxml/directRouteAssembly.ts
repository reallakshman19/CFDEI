// Direct authoring UI boundary: reviewed relative route legs and locally bound
// support positions. Geometry-only; existing authoring validators remain authoritative.
import {directSupportSchedule,directSupportRows,type DirectAxialRow,type DirectDefaults,type DirectPoint} from './directAuthoring.ts';
import {defineAssembly,placeAssembly,type ReviewedAssembly} from './directAssemblies.ts';
import {continuousPipeRows,appendReviewedAssembly} from './directContinuousRun.ts';
import {dot,unit,norm,type PointMm} from './model.ts';
import type {AuthorDraft,AuthorSupportRow} from './pipingAuthoring.ts';

export type RouteLeg={axis:PointMm;radius:string;assembly:ReviewedAssembly};
export type RouteSupport={leg:number;row:number;stationMm:number;rows:AuthorSupportRow[]};
export type RouteAssembly={name:string;legs:RouteLeg[];supports:RouteSupport[]};
export type RoutePreview=ReturnType<typeof placeRouteAssembly>;
const need=(ok:boolean,msg:string)=>{if(!ok)throw Error(msg)};
export function reviewedRouteLeg(d:AuthorDraft,axis:PointMm,radius:string,rows:DirectAxialRow[]):RouteLeg{
 need([axis.x,axis.y,axis.z].every(Number.isFinite)&&norm(axis)>1e-8,'Choose a nonzero reviewed 3D direction');
 return {axis:structuredClone(axis),radius,assembly:defineAssembly(d,'Route leg',rows)};
}
export function appendRouteLeg(route:RouteAssembly,leg:RouteLeg):RouteAssembly{
 need(route.legs.reduce((n,l)=>n+l.assembly.rows.length,0)+leg.assembly.rows.length<=150,'Route assembly limit: 150 physical members');
 return {...route,legs:[...route.legs,structuredClone(leg)]};
}
export function bindRouteSupport(route:RouteAssembly,s:RouteSupport):RouteAssembly{
 const host=route.legs[s.leg]?.assembly.rows[s.row];
 need(!!host&&Number.isInteger(s.leg)&&Number.isInteger(s.row),'Select an existing route member');
 need(Number.isFinite(s.stationMm)&&s.stationMm>=0&&s.stationMm<=host!.length+1e-6,'Station outside reviewed physical span');
 need(s.rows.length>0&&s.rows.length<=6&&new Set(s.rows.map(r=>r.kind)).size===s.rows.length,'Review distinct support restraint rows');
 need(host!.kind==='PIPE'||host!.kind==='RIGID'&&s.rows.every(r=>r.kind==='ANCHOR')&&(s.stationMm<1e-6||Math.abs(s.stationMm-host!.length)<1e-6),'Only straight pipe supports or explicit rigid-end geometry-only anchors');
 need(!route.supports.some(t=>t.leg===s.leg&&t.row===s.row&&Math.abs(t.stationMm-s.stationMm)<1e-6),'This member/station already has a support; review the group');
 return {...route,supports:[...route.supports,structuredClone(s)]};
}
export function placeRouteAssembly(d:AuthorDraft,settings:DirectDefaults,start:DirectPoint,route:RouteAssembly,independent=false){
 need(route.name.trim().length>0&&route.legs.length>0,'Name and review at least one route leg');
 let next=d,point=start;const members:string[][]=[],warnings:string[]=[];
 for(const [i,leg] of route.legs.entries()){
  const prior=route.legs[i-1];
  if(prior&&dot(unit(prior.axis),unit(leg.axis))<1-1e-9){
   const a=prior.assembly.rows[prior.assembly.rows.length-1],b=leg.assembly.rows[0];
   if(a?.kind!=='PIPE'||b?.kind!=='PIPE')warnings.push('Turn '+i+' involves a fitting: no physical elbow inferred; review geometry-only joint.');
  }
  // Existing exact placement performs profile fingerprint, port continuity,
  // physical length and elbow checks. No identity or data from another draft.
  const r=placeAssembly(next,{...settings,elbowRadius:leg.radius},point,leg.axis,leg.assembly,independent);
  next=r.draft;members.push(r.generated);
  const end=next.nodes.find(n=>n.id===r.endId)!;point={...end,nodeId:end.id};
 }
 if(route.supports.length){
  let checked:RouteAssembly={...route,supports:[]};
  for(const s of route.supports)checked=bindRouteSupport(checked,s);
  const rows=checked.supports.flatMap((s,i)=>s.rows.map(row=>({id:'route-local-'+i,hostId:members[s.leg]![s.row]!,stationMm:s.stationMm,row})));
  next=directSupportSchedule(next,rows).draft;
 }
 const addedComponents=next.components.filter(c=>!d.components.some(old=>old.id===c.id));
 const addedSupports=next.supports.filter(s=>!d.supports.some(old=>old.id===s.id));
 return {draft:{...next,revision:d.revision+1},endId:point.nodeId!,members,addedComponents,addedSupports,warnings};
}

const vectors:Record<string,PointMm>={'+X':{x:1,y:0,z:0},'-X':{x:-1,y:0,z:0},'+Y':{x:0,y:1,z:0},'-Y':{x:0,y:-1,z:0},'+Z':{x:0,y:0,z:1},'-Z':{x:0,y:0,z:-1}};
/** User-entered direction and positive individual lengths, never source schedules.
 * A direction begins a leg; repeat lengths in that leg remain distinct members. */
export function parseRoutePipeLegs(d:AuthorDraft,settings:DirectDefaults,command:string,reverse=false):RouteLeg[]{
 const tokens=command.trim().split(/ +/),legs:RouteLeg[]=[];let axis:PointMm|undefined,lengths:number[]=[];
 const flush=()=>{if(axis){need(lengths.length>0,'Each direction requires at least one physical length');legs.push(reviewedRouteLeg(d,axis,settings.elbowRadius,continuousPipeRows(d,settings,lengths,reverse)));lengths=[];}};
 for(const token of tokens){
  if(vectors[token]){flush();axis=vectors[token];}
  else{need(!!axis&&/^\d+(?:\.\d+)?$/.test(token),'Type explicit signed axis followed by positive decimal lengths');lengths.push(Number(token));}
 }
 flush();need(legs.length>0&&tokens.length<=300,'Review up to 150 physical route members');
 return legs;
}

/** Optional command-palette composition: only typed lengths, exact directions,
 * already reviewed axial templates and explicitly selected support presets.
 * Each token is a user action; not a file/schedule importer. */
export function composeRouteTokens(d:AuthorDraft,settings:DirectDefaults,route:RouteAssembly,command:string,templates:readonly ReviewedAssembly[],reverse=false){
 let next=route,axis:PointMm|undefined,rows:DirectAxialRow[]=[];
 const tokens=command.trim().split(/ +/);
 const flush=()=>{if(rows.length){next=appendRouteLeg(next,reviewedRouteLeg(d,axis!,settings.elbowRadius,rows));rows=[];}};
 for(const token of tokens){
  if(vectors[token]){flush();axis=vectors[token];continue;}
  const oblique=/^=([+-]?\d+(?:\.\d+)?):([+-]?\d+(?:\.\d+)?):([+-]?\d+(?:\.\d+)?)$/.exec(token);
  if(oblique){flush();axis={x:Number(oblique[1]),y:Number(oblique[2]),z:Number(oblique[3])};continue;}
  if(/^\d+(?:\.\d+)?$/.test(token)){need(!!axis,'Choose an explicit direction before the first span');rows.push(...continuousPipeRows(d,settings,[Number(token)],reverse));continue;}
  const ref=/^@(\d+)$/.exec(token);
  if(ref){need(!!axis,'Choose an explicit direction before a template');const t=templates[Number(ref[1])-1];need(!!t,'Choose a reviewed template from the visible list');rows.push(...appendReviewedAssembly(d,[],t!));continue;}
  const support=/^!([A-Z+]+):(FROM|TO|\d+(?:\.\d+)?)$/.exec(token);
  if(support){flush();const leg=next.legs.length-1,row=(next.legs[leg]?.assembly.rows.length??0)-1,host=next.legs[leg]?.assembly.rows[row];
   need(!!host,'Bind only to an already reviewed member');const station=support[2]==='FROM'?0:support[2]==='TO'?host!.length:Number(support[2]);next=bindRouteSupport(next,{leg,row,stationMm:station,rows:directSupportRows(support[1]!,settings)});continue;}
  throw Error('Use signed direction, individual positive length, @reviewed-template-number or !PRESET:FROM/TO/station');
 }
 flush();need(tokens.length<=300&&next!==route,'Enter reviewed route spans or support positions');return next;
}
