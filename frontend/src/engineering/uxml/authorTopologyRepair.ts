// Source-independent authoring TopoFix. Imported-source repair remains
// source-preserving in SourceSpatialTopology; this explicitly edits only a new
// authored draft. No proximity join without selected, reviewed preview.
import {authoredGeometry,validateAuthorDraft,type AuthorDraft,type AuthorComponent} from './pipingAuthoring.ts';
import {buildSourceSpatialTopology,scanSpatialTopoFix,type SpatialNode,type TopoFixCandidate} from '../../workspace/sourceSpatialTopology.ts';
import {distance,sub,unit,dot,plus,scale,interpolate,type PointMm} from './model.ts';
import type {CadPreview} from './cadAuthoring.ts';
export type StationChange={id:string;kind:'support'|'outlet';oldMm:number;newMm:number;point:PointMm};
export type AuthorRepairReceipt={keep:string;remove:string;keepPoint:PointMm;removedPoint:PointMm;pipeId:string;gapMm:number;oldLengthMm:number;newLengthMm:number;stations:StationChange[];toleranceMm:number;reason:string};
export type AuthorFixRow={id:string;keep:string;remove:string;pipeA:string;pipeB:string;pointA:PointMm;pointB:PointMm;gapMm:number;status:'ELIGIBLE'|'BLOCKED';reason:string;deltaMm:number;stationChanges:StationChange[]};
const node=(d:AuthorDraft,id:string)=>{const n=d.nodes.find(x=>x.id===id);if(!n)throw Error('Missing exact authored joint '+id);return n};
const pipe=(d:AuthorDraft,id:string)=>{const c=d.components.find(x=>x.id===id);if(!c||c.kind!=='PIPE')throw Error('Require exact straight authored pipe '+id);return c};
const pair=(a:string,b:string)=>[a,b].sort().join('|');
const eps=1e-5;
function exactEndpoint(d:AuthorDraft,g:ReturnType<typeof authoredGeometry>,n:SpatialNode){const links=n.anchors.map(id=>g.anchors.find(a=>a.id===id)).filter(a=>a&&['EP1','EP2'].includes(a.role)&&d.components.some(c=>c.id===a.componentId&&c.kind==='PIPE'));if(links.length!==1)return null;const a=links[0]!,c=pipe(d,a.componentId),id=a.role==='EP1'?c.from:c.to;return {pipe:c,id,point:node(d,id),role:a.role};}
function stationTransform(d:AuthorDraft,c:AuthorComponent,remove:string,keepPoint:PointMm){const a=node(d,c.from),b=node(d,c.to),L=distance(a,b),A=c.from===remove?keepPoint:a,B=c.to===remove?keepPoint:b,newL=distance(A,B);if(newL<=.002||dot(unit(sub(b,a)),unit(sub(B,A)))<1-1e-10)throw Error('Repair would reverse or turn the physical pipe');const v=unit(sub(B,A)),map=(id:string,kind:StationChange['kind'],at:number):StationChange=>{const old=interpolate(a,b,at),next=dot(sub(old,A),v);if(next<-eps||next>newL+eps||distance(plus(A,scale(v,next)),old)>eps)throw Error('Repair would remove or move a hosted '+kind+' '+id+'; relocate explicitly');return {id,kind,oldMm:at,newMm:Math.max(0,Math.min(newL,next)),point:old}};const stations=[...d.supports.filter(s=>s.hostPipeId===c.id).map(s=>map(s.id,'support',s.stationMm)),...d.components.filter(x=>x.hostPipeId===c.id).map(x=>map(x.id,'outlet',x.hostStationMm!))];return {oldLengthMm:L,newLengthMm:newL,stations};}
export function scanAuthorTopoFix(d:AuthorDraft,toleranceMm=7){
 const g=authoredGeometry(d),topology=buildSourceSpatialTopology(g),scan=scanSpatialTopoFix(topology,toleranceMm),by=new Map(topology.nodes.map(n=>[n.id,n])),rows:AuthorFixRow[]=scan.candidates.map(r=>{
 const A=by.get(r.from)!,B=by.get(r.to)!,a=exactEndpoint(d,g,A),b=exactEndpoint(d,g,B);let reason=r.reason,status=r.status,delta=r.lengthDeltaMm,stationChanges:StationChange[]=[];
 if(!a||!b){status='BLOCKED';reason='Not two independent exact authored straight-pipe port identities';}
 else{const coincident=r.reason.startsWith('Coincident independent ends')&&r.gapMm<=eps,opposed=dot(unit(sub(node(d,a.pipe.from===a.id?a.pipe.to:a.pipe.from),a.point)),unit(sub(node(d,b.pipe.from===b.id?b.pipe.to:b.pipe.from),b.point)))<-1+1e-10;
 if(coincident&&opposed){status='ELIGIBLE';reason='Exact coincident independent authored ports; explicit identity join required'}
 if(status==='ELIGIBLE'){const pa=d.profiles.find(p=>p.id===a.pipe.profileId)!,pb=d.profiles.find(p=>p.id===b.pipe.profileId)!;if(pa.nominalBoreMm!==pb.nominalBoreMm){status='BLOCKED';reason='Different exact nominal connection sizes'}else try{const t=stationTransform(d,b.pipe,b.id,a.point);delta=t.newLengthMm-t.oldLengthMm;stationChanges=t.stations;reason+='; preserve '+stationChanges.length+' hosted physical station(s)'}catch(e){status='BLOCKED';reason=String(e instanceof Error?e.message:e)}}}
 return {id:a&&b?pair(a.id,b.id):'blocked:'+r.id,keep:a?.id??A.label,remove:b?.id??B.label,pipeA:a?.pipe.id??r.memberA,pipeB:b?.pipe.id??r.memberB,pointA:A.pointMm,pointB:B.pointMm,gapMm:r.gapMm,status,reason,deltaMm:delta,stationChanges};
 });
 return {revision:d.revision,toleranceMm,groups:scan.groups,terminals:scan.terminalCount,protectedTerminals:scan.protectedTerminals,duplicates:scan.duplicateGeometry,rows};
}
export function previewAuthorTopoFix(d:AuthorDraft,toleranceMm:number,ids:string[],reason:string):CadPreview{
 if(!reason.trim()||!ids.length||ids.length>25||new Set(ids).size!==ids.length)throw Error('Select up to 25 unique eligible connections and enter review basis');const scan=scanAuthorTopoFix(d,toleranceMm),used=new Set<string>(),receipts:AuthorRepairReceipt[]=[];let next=d;const paths:PointMm[][]=[];
 for(const id of ids){const row=scan.rows.find(r=>r.id===id);if(!row||row.status!=='ELIGIBLE')throw Error('Ineligible or stale authored repair '+id);if(used.has(row.pipeA)||used.has(row.pipeB))throw Error('Shared pipe in batch; apply one repair then rescan');used.add(row.pipeA);used.add(row.pipeB);
 const fresh=scanAuthorTopoFix(next,toleranceMm).rows.find(x=>x.id===id);if(!fresh||fresh.status!=='ELIGIBLE')throw Error('Repair became ineligible; rescan current topology');const c=pipe(next,fresh.pipeB),a=node(next,fresh.keep),b=node(next,fresh.remove),t=stationTransform(next,c,b.id,a);
 const stationMap=new Map(t.stations.map(s=>[s.id,s])),change=(x:AuthorComponent)=>x.id===c.id?{...x,from:x.from===b.id?a.id:x.from,to:x.to===b.id?a.id:x.to}:x.hostPipeId===c.id&&stationMap.has(x.id)?{...x,hostStationMm:stationMap.get(x.id)!.newMm}:x;
 next={...next,nodes:next.nodes.filter(n=>n.id!==b.id),components:next.components.map(change),supports:next.supports.map(s=>s.hostPipeId===c.id&&stationMap.has(s.id)?{...s,stationMm:stationMap.get(s.id)!.newMm}:s)};
 validateAuthorDraft(next);receipts.push({keep:a.id,remove:b.id,keepPoint:{x:a.x,y:a.y,z:a.z},removedPoint:{x:b.x,y:b.y,z:b.z},pipeId:c.id,gapMm:fresh.gapMm,oldLengthMm:t.oldLengthMm,newLengthMm:t.newLengthMm,stations:t.stations,toleranceMm,reason:reason.trim().slice(0,500)});paths.push([a,b])
 }
 const after=buildSourceSpatialTopology(authoredGeometry(next));if(after.groups.length!==scan.groups-ids.length)throw Error('Repair group reconciliation failed; no changes applied');
 return {draft:{...next,revision:d.revision+1,topologyRepairs:[...(d.topologyRepairs??[]),...receipts]},paths,summary:`Explicit authored TopoFix: ${scan.groups} → ${after.groups.length} connected groups; ${ids.length} selected joins; ${receipts.reduce((s,r)=>s+r.stations.length,0)} fixed physical stations preserved. New UXML includes repair history.`,revision:d.revision};
}
export function readAuthorRepairHistory(value:unknown):AuthorRepairReceipt[]|undefined{
 if(value===undefined)return undefined;if(!Array.isArray(value)||value.length>1000||value.some(x=>!x||typeof x.keep!=='string'||typeof x.remove!=='string'||typeof x.pipeId!=='string'||typeof x.reason!=='string'||!Number.isFinite(x.gapMm)||!Number.isFinite(x.oldLengthMm)||!Number.isFinite(x.newLengthMm)||!Number.isFinite(x.toleranceMm)||x.toleranceMm<0||x.toleranceMm>7||!Array.isArray(x.stations)))throw Error('Invalid authored repair history');return structuredClone(value) as AuthorRepairReceipt[];
}
