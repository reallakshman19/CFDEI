// CAD authoring transactions. Geometry is explicit XYZ mm; no screen lengths or
// proximity-based joins. Preview is a pure proposed draft, commit is one undo step.
import {blankAuthorDraft,blankAuthorComponent,addAuthorNode,addAuthorProfile,addAuthorComponent,addAuthorSupportRow,validateAuthorDraft,terminalKinds,type AuthorDraft,type AuthorComponent,type AuthorNode} from './pipingAuthoring.ts';
import {plus,sub,scale,unit,dot,distance,interpolate,type PointMm} from './model.ts';
import {bindCatalogue,componentValues,type Entry} from './authorCatalogue.ts';
const need=(ok:boolean,message:string)=>{if(!ok)throw Error(message)};
const getNode=(d:AuthorDraft,id:string)=>{const n=d.nodes.find(n=>n.id===id);if(!n)throw Error('Choose existing exact joint '+id);return n};
const getComponent=(d:AuthorDraft,id:string)=>{const c=d.components.find(c=>c.id===id);if(!c)throw Error('Choose existing component '+id);return c};
const positive=(v:number)=>Number.isFinite(v)&&v>0;
export type SignedAxis='X+'|'X-'|'Y+'|'Y-'|'Z+'|'Z-';
export const axisVector=(axis:SignedAxis):PointMm=>{need(['X+','X-','Y+','Y-','Z+','Z-'].includes(axis),'Choose an explicit signed axis');const v={x:0,y:0,z:0};v[axis[0]!.toLowerCase() as keyof PointMm]=axis.endsWith('+')?1:-1;return v};
const isValid=(d:AuthorDraft)=>{try{validateAuthorDraft(d);return true}catch{return false}};
function revalidate(d:AuthorDraft,base:AuthorDraft):AuthorDraft{
 let x={...blankAuthorDraft(),name:d.name,basis:d.basis};for(const n of d.nodes)x=addAuthorNode(x,n);for(const p of d.profiles)x=addAuthorProfile(x,p);for(const c of [...d.components.filter(c=>c.kind==='PIPE'),...d.components.filter(c=>c.kind!=='PIPE')])x=addAuthorComponent(x,c);for(const s of d.supports)for(const r of s.rows)x=addAuthorSupportRow(x,s.id,s.hostPipeId,s.stationMm,r);
 if(isValid(base))validateAuthorDraft(d);return {...d,revision:base.revision+1};
}
export type RouteSpec={id:string;line:string;profileId:string;startId:string;endId:string;end:'existing'|'new';point?:PointMm;axis?:SignedAxis;lengthMm?:number};
export type CadPreview={draft:AuthorDraft;paths:PointMm[][];summary:string;revision:number};
export function previewPipeRoute(d:AuthorDraft,s:RouteSpec):CadPreview{
 const start=getNode(d,s.startId);let end:AuthorNode,next=d;
 if(s.end==='existing')end=getNode(d,s.endId);else {const point=s.point??(s.axis&&positive(s.lengthMm??NaN)?plus(start,scale(axisVector(s.axis),s.lengthMm!)):undefined);if(!point)throw Error('Enter exact XYZ or signed-axis length');need(!d.nodes.some(n=>distance(n,point)<1e-6),'Endpoint already exists; explicitly pick that joint instead');end={id:s.endId,...point};next=addAuthorNode(next,end)}
 next=addAuthorComponent(next,{...blankAuthorComponent('PIPE'),id:s.id,line:s.line,profileId:s.profileId,from:start.id,to:end.id});
 return {draft:{...next,revision:d.revision+1},paths:[[start,end]],summary:'New exact pipe '+s.id+' · '+distance(start,end).toFixed(3)+' mm · '+start.id+' → '+end.id,revision:d.revision};
}
export type BranchSpec={hostId:string;prefix:string;stationMm:number;runCenterMm:number;branchCenterMm:number;branchAxis:SignedAxis;secondaryProfileId:string;catalogueRow?:Entry;dryMassKg?:number|null};
export function previewBranchInsertion(d:AuthorDraft,s:BranchSpec):CadPreview{
 const host=getComponent(d,s.hostId);need(host.kind==='PIPE','Branch insertion requires exact straight pipe host');const a=getNode(d,host.from),b=getNode(d,host.to),L=distance(a,b),axis=unit(sub(b,a)),normal=axisVector(s.branchAxis);need(Math.abs(dot(axis,normal))<1e-9,'Branch axis must be perpendicular to host pipe');need(positive(s.stationMm)&&positive(s.runCenterMm)&&positive(s.branchCenterMm),'Exact positive center station and tee center-to-end dimensions required');const cutA=s.stationMm-s.runCenterMm,cutB=s.stationMm+s.runCenterMm;need(cutA>.002&&cutB<L-.002,'Tee cutback must be strictly inside host straight pipe');
 const hosted=d.supports.filter(x=>x.hostPipeId===host.id),outlets=d.components.filter(x=>x.hostPipeId===host.id);need(!hosted.some(x=>x.stationMm>=cutA-1e-6&&x.stationMm<=cutB+1e-6)&&!outlets.some(x=>x.hostStationMm===null||x.hostStationMm>=cutA-1e-6&&x.hostStationMm<=cutB+1e-6),'Support or outlet lies on tee body; relocate explicitly before insertion');
 const center=interpolate(a,b,s.stationMm),from={id:s.prefix+'.IN',...interpolate(a,b,cutA)},cp={id:s.prefix+'.CP',...center},to={id:s.prefix+'.OUT',...interpolate(a,b,cutB)},branch={id:s.prefix+'.BR',...plus(center,scale(normal,s.branchCenterMm))};
 let next=d;for(const n of [from,cp,to,branch]){need(!next.nodes.some(x=>distance(x,n)<1e-6),'Tee port coincides with existing joint; explicit topology review required');next=addAuthorNode(next,n)}
 const downstreamId=s.prefix+'.PIPE',teeId=s.prefix+'.TEE';need(!d.components.some(c=>c.id===downstreamId||c.id===teeId)&&!d.supports.some(x=>x.id===downstreamId||x.id===teeId),'Branch transaction IDs already used');
 const values=s.catalogueRow?{...componentValues(s.catalogueRow),catalogue:bindCatalogue(s.catalogueRow)}:{dryMassKg:s.dryMassKg??null};
 const tee:AuthorComponent={...blankAuthorComponent('TEE'),id:teeId,line:host.line,profileId:host.profileId,secondaryProfileId:s.secondaryProfileId,from:from.id,center:cp.id,to:to.id,branch:branch.id,...values};
 const up={...host,to:from.id},down={...host,id:downstreamId,from:to.id};
 const comps=d.components.flatMap(c=>c.id===host.id?[up,tee,down]:[c.hostPipeId===host.id&&c.hostStationMm!>cutB?{...c,hostPipeId:downstreamId,hostStationMm:c.hostStationMm!-cutB}:c]);
 const supports=d.supports.map(r=>r.hostPipeId===host.id&&r.stationMm>cutB?{...r,hostPipeId:downstreamId,stationMm:r.stationMm-cutB}:r);
 next=revalidate({...next,components:comps,supports},d);
 return {draft:next,paths:[[a,from],[from,cp,to],[cp,branch],[to,b]],summary:`Insert ${teeId}: cut ${(cutB-cutA).toFixed(3)} mm at ${s.stationMm} mm; retain ${host.id}, add ${downstreamId}; preserve ${hosted.length} support and ${outlets.length} outlet physical stations.`,revision:d.revision}
}
export function previewJointEdit(d:AuthorDraft,id:string,point:PointMm):CadPreview{
 const old=getNode(d,id);need([point.x,point.y,point.z].every(Number.isFinite),'Enter exact finite XYZ');need(!d.nodes.some(n=>n.id!==id&&distance(n,point)<1e-6),'Edit would overlap a distinct existing joint; review topology instead');
 const incident=d.components.filter(c=>[c.from,c.to,c.center,c.branch].includes(id)),pipes=incident.filter(c=>c.kind==='PIPE');
 need(!pipes.some(c=>d.supports.some(s=>s.hostPipeId===c.id)||d.components.some(x=>x.hostPipeId===c.id)),'Hosted support or outlet would move; edit that geometry explicitly before changing host joint');
 const next=revalidate({...d,nodes:d.nodes.map(n=>n.id===id?{id,...point}:n)},d);
 const paths=incident.flatMap(c=>[c.from,c.to,c.center,c.branch].filter(k=>k&&k!==id).map(k=>[point,getNode(d,k)]));
 return {draft:next,paths,summary:`Move ${id} from (${old.x}, ${old.y}, ${old.z}) to (${point.x}, ${point.y}, ${point.z}) mm; ${incident.length} incident components checked.`,revision:d.revision}
}
const ports=(c:AuthorComponent)=>c.kind==='ELBOW'?['center']:c.kind==='TEE'?['from','center','to','branch']:terminalKinds.includes(c.kind)?['from','to','closed']:['from','to'];
export function previewComponentReplacement(d:AuthorDraft,id:string,replacement:AuthorComponent):CadPreview{
 const existing=getComponent(d,id);need(replacement.id===id&&replacement.line===existing.line,'Replacement must keep component identity and line');need(JSON.stringify(ports(existing))===JSON.stringify(ports(replacement))&&['from','to','center','branch'].every(k=>existing[k as keyof AuthorComponent]===replacement[k as keyof AuthorComponent]),'Replacement must preserve exact existing port topology');need(existing.hostPipeId===replacement.hostPipeId&&existing.hostStationMm===replacement.hostStationMm,'Do not silently move outlet host station');need(!d.supports.some(s=>s.hostPipeId===id)&&!d.components.some(c=>c.hostPipeId===id)||existing.kind===replacement.kind&&existing.profileId===replacement.profileId,'Hosted pipe cannot be replaced by incompatible fitting/profile');
 const next=revalidate({...d,components:d.components.map(c=>c.id===id?replacement:c)},d),paths=existing.from&&existing.to?[[getNode(d,existing.from),getNode(d,existing.to)]]:[];
 return {draft:next,paths,summary:'Replace '+id+' ('+existing.kind+' → '+replacement.kind+'); exact port coordinates and identity unchanged.',revision:d.revision};
}
