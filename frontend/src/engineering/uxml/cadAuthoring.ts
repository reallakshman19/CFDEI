// CAD authoring transactions. Geometry is explicit XYZ mm; no screen lengths or
// proximity-based joins. Preview is a pure proposed draft, commit is one undo step.
import {blankAuthorDraft,blankAuthorComponent,addAuthorNode,addAuthorProfile,addAuthorComponent,addAuthorSupportRow,isTrueArcElbow,validateAuthorDraft,terminalKinds,type AuthorDraft,type AuthorComponent,type AuthorNode,type EquipmentMeta,type NozzleMeta} from './pipingAuthoring.ts';
import {plus,sub,scale,unit,dot,distance,interpolate,type PointMm} from './model.ts';
import {bindCatalogue,componentValues,type Entry} from './authorCatalogue.ts';
import {invalidateChangedDryMass,dryMassChangeNotice} from './authorMassCustody.ts';
const need=(ok:boolean,message:string)=>{if(!ok)throw Error(message)};
const getNode=(d:AuthorDraft,id:string)=>{const n=d.nodes.find(n=>n.id===id);if(!n)throw Error('Choose existing exact joint '+id);return n};
const getComponent=(d:AuthorDraft,id:string)=>{const c=d.components.find(c=>c.id===id);if(!c)throw Error('Choose existing component '+id);return c};
const positive=(v:number)=>Number.isFinite(v)&&v>0;
export type SignedAxis='X+'|'X-'|'Y+'|'Y-'|'Z+'|'Z-';
export const axisVector=(axis:SignedAxis):PointMm=>{need(['X+','X-','Y+','Y-','Z+','Z-'].includes(axis),'Choose an explicit signed axis');const v={x:0,y:0,z:0};v[axis[0]!.toLowerCase() as keyof PointMm]=axis.endsWith('+')?1:-1;return v};
const isValid=(d:AuthorDraft)=>{try{validateAuthorDraft(d);return true}catch{return false}};
function revalidate(d:AuthorDraft,base:AuthorDraft):AuthorDraft{
 let x={...blankAuthorDraft(),name:d.name,basis:d.basis};for(const n of d.nodes)x=addAuthorNode(x,n);for(const p of d.profiles)x=addAuthorProfile(x,p);for(const c of [...d.components.filter(c=>c.kind==='PIPE'||c.kind==='EQUIPMENT'),...d.components.filter(c=>c.kind!=='PIPE'&&c.kind!=='EQUIPMENT')])x=addAuthorComponent(x,c);for(const s of d.supports)for(const r of s.rows)x=addAuthorSupportRow(x,s.id,s.hostPipeId,s.stationMm,r);
 if(isValid(base))validateAuthorDraft(d);return {...d,revision:base.revision+1};
}
export type RouteSpec={id:string;line:string;profileId:string;startId:string;endId:string;end:'existing'|'new';point?:PointMm;axis?:SignedAxis;lengthMm?:number;autoInsertElbow?:boolean;elbowRadiusMm?:number;elbowId?:string;elbowCatalogueRow?:Entry};
export type CadPreview={draft:AuthorDraft;paths:PointMm[][];summary:string;revision:number};
export function previewPipeRoute(d:AuthorDraft,s:RouteSpec):CadPreview{
 const start=getNode(d,s.startId);let end:AuthorNode,next=d;
 if(s.end==='existing')end=getNode(d,s.endId);else {const point=s.point??(s.axis&&positive(s.lengthMm??NaN)?plus(start,scale(axisVector(s.axis),s.lengthMm!)):undefined);if(!point)throw Error('Enter exact XYZ or signed-axis length');need(!d.nodes.some(n=>distance(n,point)<1e-6),'Endpoint already exists; explicitly pick that joint instead');end={id:s.endId,...point};next=addAuthorNode(next,end)}
 if(s.autoInsertElbow){
  const incident=d.components.filter(c=>c.kind==='PIPE'&&(c.from===start.id||c.to===start.id));
  const allIncident=d.components.filter(c=>[c.from,c.to,c.center,c.branch,c.branchOpposite??''].includes(start.id));
  if(incident.length===1&&allIncident.length===1){
   const prev=incident[0]!,otherId=prev.from===start.id?prev.to:prev.from,prevOther=getNode(d,otherId);
   const inVec=unit(sub(start,prevOther)),outVec=unit(sub(end,start)),cos=Math.max(-1,Math.min(1,dot(inVec,outVec))),angRad=Math.acos(cos),angDeg=angRad*180/Math.PI;
   if(angDeg>=1&&angDeg<179){
    const prof=d.profiles.find(p=>p.id===s.profileId);need(!!prof&&prev.profileId===s.profileId,'Auto-elbow requires identical upstream and new route profile '+s.profileId);
    const catVals=s.elbowCatalogueRow?componentValues(s.elbowCatalogueRow):undefined;
    const radiusMm=s.elbowRadiusMm??catVals?.radiusMm??undefined;
    need(positive(radiusMm??NaN)&&radiusMm!>prof!.odMm/2,'Provide explicit bend radius > OD/2 or select catalogue elbow for auto-insertion');
    const cut=radiusMm!*Math.tan(angRad/2),prevLen=distance(prevOther,start),nextLen=distance(start,end);
    need(prevLen>cut+.002&&nextLen>cut+.002,'Elbow tangent cutback exceeds adjoining straight pipe length');
    need(!d.supports.some(r=>r.hostPipeId===prev.id&&(prev.to===start.id?r.stationMm>prevLen-cut-1e-6:r.stationMm<cut+1e-6))&&!d.components.some(c=>c.hostPipeId===prev.id&&c.hostStationMm!==null&&(prev.to===start.id?c.hostStationMm>prevLen-cut-1e-6:c.hostStationMm<cut+1e-6)),'Hosted support or outlet lies within auto-elbow cutback; relocate first');
    const elbowId=s.elbowId?.trim()||(s.id+'.EL');need(!next.components.some(c=>c.id===elbowId)&&!next.supports.some(x=>x.id===elbowId),'Elbow ID already exists '+elbowId);
    const ep1Pt=plus(start,scale(inVec,-cut)),ep2Pt=plus(start,scale(outVec,cut));
    const ep1Node:AuthorNode={id:elbowId+'.EP1',...ep1Pt},ep2Node:AuthorNode={id:elbowId+'.EP2',...ep2Pt};
    need(!next.nodes.some(n=>n.id===ep1Node.id||n.id===ep2Node.id),'Auto-elbow tangent joint IDs already exist');
    next=addAuthorNode(addAuthorNode(next,ep1Node),ep2Node);
    const trimmedPrev:AuthorComponent=prev.to===start.id?{...prev,to:ep1Node.id}:{...prev,from:ep1Node.id};
    const newElbow:AuthorComponent={...blankAuthorComponent('ELBOW'),id:elbowId,line:s.line,profileId:s.profileId,from:ep1Node.id,center:start.id,to:ep2Node.id,elbowRepresentation:'true-arc',radiusMm:radiusMm!,angleDeg:angDeg,dryMassKg:catVals?.dryMassKg??null,...(s.elbowCatalogueRow?{catalogue:bindCatalogue(s.elbowCatalogueRow)}:{})};
    const newPipe:AuthorComponent={...blankAuthorComponent('PIPE'),id:s.id,line:s.line,profileId:s.profileId,from:ep2Node.id,to:end.id};
    // A station is measured from the stored FROM port, not the visual route direction.
    // When the FROM tangent is trimmed, retain world positions by transporting the station.
    const shifted=prev.from===start.id?cut:0;
    const supports=next.supports.map(r=>r.hostPipeId===prev.id?{...r,stationMm:r.stationMm-shifted}:r);
    const components=next.components.map(c=>c.id===prev.id?trimmedPrev:c.hostPipeId===prev.id&&c.hostStationMm!==null?{...c,hostStationMm:c.hostStationMm-shifted}:c);
    const updated=revalidate(invalidateChangedDryMass(d,{...next,supports,components:[...components,newElbow,newPipe]}),d);
    return {draft:updated,paths:[[prevOther,ep1Node,ep2Node,end]],summary:`Route ${s.id} with true-arc ${elbowId} (${angDeg.toFixed(1)}°, R=${radiusMm!.toFixed(1)} mm, cut=${cut.toFixed(1)} mm): ${prev.id} trimmed, EP1→CP→EP2 inserted`+dryMassChangeNotice(d,updated),revision:d.revision};
   }
  }
 }
 next=addAuthorComponent(next,{...blankAuthorComponent('PIPE'),id:s.id,line:s.line,profileId:s.profileId,from:start.id,to:end.id});
 return {draft:{...next,revision:d.revision+1},paths:[[start,end]],summary:'New exact pipe '+s.id+' · '+distance(start,end).toFixed(3)+' mm · '+start.id+' → '+end.id,revision:d.revision};
}
export function previewConvertVisualElbowsToTrueArc(d:AuthorDraft):CadPreview{
 const corners=d.components.filter(c=>c.kind==='ELBOW'&&!isTrueArcElbow(c));
 need(corners.length>0,'No visual-corner elbows found to convert');
 let working=structuredClone(d),converted=0,shiftedSupports:string[]=[],paths:PointMm[][]=[];
 for(const c of corners){
  const center=working.nodes.find(n=>n.id===c.center);if(!center||!positive(c.radiusMm??NaN)||!positive(c.angleDeg??NaN))throw Error('Incomplete corner elbow geometry '+c.id);
  const pipes=working.components.filter(x=>x.kind==='PIPE'&&(x.from===c.center||x.to===c.center));if(pipes.length!==2)throw Error('Corner elbow requires two connected straight pipes '+c.id);
  const [p1,p2]=pipes as [AuthorComponent,AuthorComponent];
  const n1=working.nodes.find(n=>n.id===(p1.from===c.center?p1.to:p1.from))!,n2=working.nodes.find(n=>n.id===(p2.from===c.center?p2.to:p2.from))!;
  const u1=unit(sub(n1,center)),u2=unit(sub(n2,center)),cut=c.radiusMm!*Math.tan(c.angleDeg!*Math.PI/360);
  if(distance(n1,center)<=cut+.002||distance(n2,center)<=cut+.002)throw Error('Cutback exceeds adjacent pipe length at '+c.id);
  const ep1Id=c.id+'.EP1',ep2Id=c.id+'.EP2';
  need(!working.nodes.some(n=>n.id===ep1Id||n.id===ep2Id),'Tangent joint ID collision at '+c.id);
  const ep1Pt=plus(center,scale(u1,cut)),ep2Pt=plus(center,scale(u2,cut));
  working.nodes.push({id:ep1Id,...ep1Pt},{id:ep2Id,...ep2Pt});
  const trimPipe=(p:AuthorComponent,epId:string)=>{
   const L=distance(working.nodes.find(n=>n.id===p.from)!,working.nodes.find(n=>n.id===p.to)!);
   const atCornerAtStart=p.from===c.center;
   working.supports=working.supports.map(s=>{
    if(s.hostPipeId!==p.id)return s;
    const newSt=atCornerAtStart?Math.max(0,s.stationMm-cut):Math.min(L-cut,s.stationMm);
    if(atCornerAtStart&&s.stationMm<=cut+1e-6||!atCornerAtStart&&s.stationMm>=L-cut-1e-6)shiftedSupports.push(`${s.id}@${p.id}`);
    return {...s,stationMm:newSt};
   });
   return atCornerAtStart?{...p,from:epId}:{...p,to:epId};
  };
  working.components=working.components.map(x=>x.id===p1.id?trimPipe(p1,ep1Id):x.id===p2.id?trimPipe(p2,ep2Id):x.id===c.id?{...x,elbowRepresentation:'true-arc' as const,from:ep1Id,to:ep2Id}:x);
  paths.push([ep1Pt,center,ep2Pt]);converted++;
 }
 const validated=revalidate(invalidateChangedDryMass(d,working),d);
 return {draft:validated,paths,summary:`Converted ${converted} visual-corner elbow(s) to true-arc EP1/CP/EP2`+(shiftedSupports.length?`; relocated corner-zone supports onto tangent weld joints: ${shiftedSupports.join(', ')}`:'')+dryMassChangeNotice(d,validated),revision:d.revision};
}
export type EquipmentSpec={id:string;line:string;profileId:string;basePoint:PointMm;diameterMm:number;lengthMm:number;meta:EquipmentMeta};
export function previewAddEquipment(d:AuthorDraft,s:EquipmentSpec):CadPreview{
 need(Boolean(positive(s.diameterMm)&&positive(s.lengthMm)&&s.meta.tag.trim()),'Enter explicit positive vessel diameter/length and tag');
 const axis=s.meta.orientation==='VERTICAL'?{x:0,y:0,z:1}:{x:1,y:0,z:0};
 const fromNode:AuthorNode={id:s.id+'.DATUM_A',...s.basePoint},toNode:AuthorNode={id:s.id+'.DATUM_B',...plus(s.basePoint,scale(axis,s.lengthMm))};
 let next=addAuthorNode(addAuthorNode(d,fromNode),toNode);
 const eq:AuthorComponent={...blankAuthorComponent('EQUIPMENT'),id:s.id,line:s.line,profileId:s.profileId,from:fromNode.id,to:toNode.id,dimensions:{diameterMm:s.diameterMm,lengthMm:s.lengthMm},equipmentMeta:s.meta};
 next=addAuthorComponent(next,eq);
 return {draft:{...next,revision:d.revision+1},paths:[[fromNode,toNode]],summary:`Add ${s.meta.equipmentType} ${s.meta.tag} (OD=${s.diameterMm} mm, L=${s.lengthMm} mm)`,revision:d.revision};
}
export type NozzleSpec={id:string;line:string;profileId:string;pipeJointId:string;equipmentId:string;projectionMm?:number;meta:NozzleMeta};
export function previewAttachNozzle(d:AuthorDraft,s:NozzleSpec):CadPreview{
 const j=getNode(d,s.pipeJointId),eq=getComponent(d,s.equipmentId);need(eq.kind==='EQUIPMENT','Choose an authored equipment shell');
 const shellAnchor=getNode(d,eq.from);
 const noz:AuthorComponent={...blankAuthorComponent('NOZZLE'),id:s.id,line:s.line,profileId:s.profileId,from:j.id,to:shellAnchor.id,dimensions:s.projectionMm&&positive(s.projectionMm)?{nozzleProjectionMm:s.projectionMm}:{},nozzleMeta:s.meta};
 const next=addAuthorComponent(d,noz);
 return {draft:{...next,revision:d.revision+1},paths:[[j,shellAnchor]],summary:`Attach nozzle ${s.meta.nozzleTag} from ${j.id} to ${eq.equipmentMeta?.tag??eq.id}`,revision:d.revision};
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
 const up={...host,to:from.id,dryMassKg:null},down={...host,id:downstreamId,from:to.id,dryMassKg:null};
 const comps=d.components.flatMap(c=>c.id===host.id?[up,tee,down]:[c.hostPipeId===host.id&&c.hostStationMm!>cutB?{...c,hostPipeId:downstreamId,hostStationMm:c.hostStationMm!-cutB}:c]);
 const supports=d.supports.map(r=>r.hostPipeId===host.id&&r.stationMm>cutB?{...r,hostPipeId:downstreamId,stationMm:r.stationMm-cutB}:r);
 next=revalidate({...next,components:comps,supports},d);
 return {draft:next,paths:[[a,from],[from,cp,to],[cp,branch],[to,b]],summary:`Insert ${teeId}: cut ${(cutB-cutA).toFixed(3)} mm at ${s.stationMm} mm; retain ${host.id}, add ${downstreamId}; preserve ${hosted.length} support and ${outlets.length} outlet physical stations.`+(host.dryMassKg===null?'':' Original pipe dry mass was cleared from both remaining spans; enter independently verified masses.'),revision:d.revision}
}
export function previewJointEdit(d:AuthorDraft,id:string,point:PointMm):CadPreview{
 const old=getNode(d,id);need([point.x,point.y,point.z].every(Number.isFinite),'Enter exact finite XYZ');need(!d.nodes.some(n=>n.id!==id&&distance(n,point)<1e-6),'Edit would overlap a distinct existing joint; review topology instead');
 const incident=d.components.filter(c=>[c.from,c.to,c.center,c.branch,c.branchOpposite??''].includes(id)),pipes=incident.filter(c=>c.kind==='PIPE');
 need(!pipes.some(c=>d.supports.some(s=>s.hostPipeId===c.id)||d.components.some(x=>x.hostPipeId===c.id)),'Hosted support or outlet would move; edit that geometry explicitly before changing host joint');
 const next=revalidate(invalidateChangedDryMass(d,{...d,nodes:d.nodes.map(n=>n.id===id?{id,...point}:n)}),d);
 const paths=incident.flatMap(c=>[c.from,c.to,c.center,c.branch,c.branchOpposite??''].filter(k=>k&&k!==id).map(k=>[point,getNode(d,k)]));
 return {draft:next,paths,summary:`Move ${id} from (${old.x}, ${old.y}, ${old.z}) to (${point.x}, ${point.y}, ${point.z}) mm; ${incident.length} incident components checked.`+dryMassChangeNotice(d,next),revision:d.revision}
}
const ports=(c:AuthorComponent)=>c.kind==='ELBOW'?(isTrueArcElbow(c)?['from','center','to']:['center']):c.kind==='TEE'?['from','center','to','branch']:c.kind==='CROSS'?['from','center','to','branch','branchOpposite']:terminalKinds.includes(c.kind)?['from','to','closed']:['from','to'];
export function previewComponentReplacement(d:AuthorDraft,id:string,replacement:AuthorComponent):CadPreview{
 const existing=getComponent(d,id);need(replacement.id===id&&replacement.line===existing.line,'Replacement must keep component identity and line');need(JSON.stringify(ports(existing))===JSON.stringify(ports(replacement))&&['from','to','center','branch','branchOpposite'].every(k=>existing[k as keyof AuthorComponent]===replacement[k as keyof AuthorComponent]),'Replacement must preserve exact existing port topology');need(existing.hostPipeId===replacement.hostPipeId&&existing.hostStationMm===replacement.hostStationMm,'Do not silently move outlet host station');need(!d.supports.some(s=>s.hostPipeId===id)&&!d.components.some(c=>c.hostPipeId===id)||existing.kind===replacement.kind&&existing.profileId===replacement.profileId,'Hosted pipe cannot be replaced by incompatible fitting/profile');
 const next=revalidate({...d,components:d.components.map(c=>c.id===id?replacement:c)},d),paths=existing.from&&existing.to?[[getNode(d,existing.from),getNode(d,existing.to)]]:[];
 return {draft:next,paths,summary:'Replace '+id+' ('+existing.kind+' → '+replacement.kind+'); exact port coordinates and identity unchanged.',revision:d.revision};
}
