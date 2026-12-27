import {canonicalAuthorSupportStation} from './directEndpointCustody.ts';
// Direct-model commands: immutable, exact mm, one transaction per gesture.
// The validated AuthorDraft remains the interchange graph; generated nodes are not UI inputs.
import {blankAuthorDraft,blankAuthorComponent,addAuthorNode,addAuthorProfile,addAuthorComponent,addAuthorSupportRow,removeAuthorObject,validateAuthorDraft,isTrueArcElbow,type AuthorDraft,type AuthorComponent,type AuthorProfile,type AuthorSupportRow,type SupportKind,type ComponentKind} from './pipingAuthoring.ts';
import {previewJointEdit,previewBranchInsertion,previewComponentReplacement,axisVector,type SignedAxis} from './cadAuthoring.ts';
import {distance,plus,sub,scale,dot,norm,unit,interpolate,type PointMm} from './model.ts';
import {componentValues,bindCatalogue,type Entry} from './authorCatalogue.ts';
import {invalidateChangedDryMass} from './authorMassCustody.ts';
const need=(v:boolean,m:string)=>{if(!v)throw Error(m)};
export type DirectSupportOverride=Partial<Pick<AuthorSupportRow,'frictionCoefficient'|'unilateral'|'gapMm'|'stiffnessNPerMm'|'springRateNPerMm'>>&{orientation?:AuthorSupportRow['orientation']|null};
export type DirectSupportOverrides=Partial<Record<SupportKind,DirectSupportOverride>>;
export type DirectDefaults={supportRowOverrides:DirectSupportOverrides;line:string;profileId:string;rating:string;facing:string;valveType:string;elbowRadius:string;supportPreset:string;supportFriction:string;supportGap:string;restUnilateral:boolean;restDirection:string;remember:boolean};
export const emptyDirectDefaults=():DirectDefaults=>({supportRowOverrides:{},line:'',profileId:'',rating:'',facing:'',valveType:'',elbowRadius:'',supportPreset:'',supportFriction:'',supportGap:'',restUnilateral:false,restDirection:'',remember:true});
export type DirectPoint=PointMm&{nodeId?:string};
export type DirectMode='select'|'pipe'|'component'|'support';
export const directSupportPresets=['REST','REST+GUIDE','ANCHOR','REST+LINESTOP','GUIDE','LINESTOP','HOLDDOWN'] as const;
export const directInlineKinds=['RIGID','VALVE','FLANGE','GASKET','REDUCER','COUPLING','UNION','STRAINER','ORIFICE','EXPANSION_JOINT','INSTRUMENT','TEE','OLET'] as const;
export type DirectInlineKind=typeof directInlineKinds[number];
const getNode=(d:AuthorDraft,id:string)=>{const n=d.nodes.find(n=>n.id===id);if(!n)throw Error('Unknown exact port '+id);return n};
const getComponent=(d:AuthorDraft,id:string)=>{const c=d.components.find(c=>c.id===id);if(!c)throw Error('Unknown component '+id);return c};
const getProfile=(d:AuthorDraft,id:string)=>{const p=d.profiles.find(p=>p.id===id);if(!p)throw Error('Select a reviewed pipe profile in Project setup');return p};
export function nextDirectId(d:AuthorDraft,prefix:string){let i=1;const used=new Set([...d.nodes,...d.components,...d.supports,...d.profiles].map(x=>x.id));while(used.has(prefix+i))i++;return prefix+i}
export function directProfile(d:AuthorDraft,p:{nps:string;schedule:string;od:number;wall:number;bore:number;rating:string;facing:string;description:string;catalogue?:AuthorProfile['catalogue']}):{draft:AuthorDraft;profileId:string}{
 const id=nextDirectId(d,'P');const profile:AuthorProfile={id,geometryOnly:true,geometryUnknownOperating:true,description:p.description,material:'',metalDensity:0,nps:p.nps,schedule:p.schedule,odMm:p.od,wallMm:p.wall,nominalBoreMm:p.bore,pressureClass:p.rating,facing:p.facing,temperatureC:0,pressureKPa:0,fluidDensity:0,insulationMm:0,insulationDensity:0,corrosionMm:0,...(p.catalogue?{catalogue:p.catalogue}:{})};
 return {draft:addAuthorProfile(d,profile),profileId:id}
}
function fullIfComplete(before:AuthorDraft,after:AuthorDraft){try{validateAuthorDraft(before,true)}catch{return after}validateAuthorDraft(after,true);return after}
function pointPort(d:AuthorDraft,p:DirectPoint,independentCoincident=false):{d:AuthorDraft;id:string}{
 if(p.nodeId){const n=getNode(d,p.nodeId);need(distance(n,p)<1e-6,'Selected port coordinate changed; reselect');return {d,id:n.id}}
 need(independentCoincident||!d.nodes.some(n=>distance(n,p)<1e-6),'Coincident distinct port: explicitly select existing port or change coordinate');
 const id=nextDirectId(d,'J');return {d:addAuthorNode(d,{id,x:p.x,y:p.y,z:p.z}),id}
}
function corner(d:AuthorDraft,nodeId:string,profileId:string,line:string,radius:number){
 const incident=d.components.filter(c=>c.kind==='PIPE'&&(c.from===nodeId||c.to===nodeId));
 if(incident.length!==2)return d;
 if(d.components.some(c=>c.kind==='ELBOW'&&c.center===nodeId))return d;
 const [a,b]=incident; if(!a||!b)return d;
 need(a.profileId===profileId&&b.profileId===profileId,'Different pipe sections require a reviewed transition');
 const cp=getNode(d,nodeId),u=unit(sub(getNode(d,a.from===nodeId?a.to:a.from),cp)),v=unit(sub(getNode(d,b.from===nodeId?b.to:b.from),cp));
 const turn=180-Math.acos(Math.max(-1,Math.min(1,dot(u,v))))*180/Math.PI;
 if(turn<1e-5)return d;
 need(turn>=1&&turn<179,'Corner angle outside explicit elbow range');
 need(Number.isFinite(radius)&&radius>getProfile(d,profileId).odMm/2,'Project setup needs explicit elbow radius for this turn');
 const id=nextDirectId(d,'EL');return addAuthorComponent(d,{...blankAuthorComponent('ELBOW'),id,line,profileId,center:nodeId,radiusMm:radius,angleDeg:turn,elbowRepresentation:'visual-corner'})
}
export function directRoute(d:AuthorDraft,settings:DirectDefaults,points:DirectPoint[]){
 getProfile(d,settings.profileId);need(!!settings.line.trim(),'Enter active line in Project setup');need(points.length>=2,'Route needs at least two exact points');
 let next=d;const ids:string[]=[];
 for(const p of points){const r=pointPort(next,p);next=r.d;ids.push(r.id)}
 for(let i=1;i<ids.length;i++){
  const from=ids[i-1]!,to=ids[i]!;need(from!==to,'Zero-length route segment');
  next=addAuthorComponent(next,{...blankAuthorComponent('PIPE'),id:nextDirectId(next,'E'),line:settings.line,profileId:settings.profileId,from,to});
 }
 for(const id of ids)next=corner(next,id,settings.profileId,settings.line,Number(settings.elbowRadius));
 return fullIfComplete(d,{...next,revision:d.revision+1})
}
export function validateSupportOverrides(raw:unknown):asserts raw is DirectSupportOverrides{
 need(!!raw&&typeof raw==='object'&&!Array.isArray(raw),'Invalid individual support defaults');
 for(const [kind,row] of Object.entries(raw!)){
  need(directSupportPresets.some(preset=>preset.split('+').includes(kind))&&!!row&&typeof row==='object'&&!Array.isArray(row),'Invalid individual restraint default');
  for(const [key,value] of Object.entries(row)){
   if(['frictionCoefficient','gapMm','stiffnessNPerMm','springRateNPerMm'].includes(key))need(value===null||typeof value==='number'&&Number.isFinite(value)&&value>=0,'Invalid individual restraint numeric property');
   else if(key==='unilateral')need(typeof value==='boolean','Invalid individual restraint directionality');
   else if(key==='orientation')need(value===null||typeof value==='object'&&['GLOBAL','PIPE'].includes((value as any).frame)&&((value as any).direction===null||typeof (value as any).direction==='string'),'Invalid individual restraint orientation');
   else throw Error('Unknown individual restraint default '+key);
  }
 }
}
export function directSupportRows(preset:string,options?:DirectDefaults):AuthorSupportRow[]{
 need((directSupportPresets as readonly string[]).includes(preset),'Choose reviewed support preset in Project setup');
 if(options?.supportRowOverrides)validateSupportOverrides(options.supportRowOverrides);
 return preset.split('+').map(raw=>{
 const kind=raw as SupportKind,gap=kind==='LINESTOP'&&options?.supportGap.trim()?Number(options.supportGap):null;
 const friction=options?.supportFriction.trim()?Number(options.supportFriction):undefined;
 const base:AuthorSupportRow={kind,unilateral:kind==='REST'&&!!options?.restUnilateral,gapMm:gap,stiffnessNPerMm:null,springRateNPerMm:null,...(friction!==undefined?{frictionCoefficient:friction}:{}),...(kind==='REST'&&options?.restDirection?{orientation:{frame:'GLOBAL',direction:options.restDirection}}:kind==='GUIDE'?{orientation:{frame:'PIPE',direction:'LATERAL'}}:kind==='LINESTOP'?{orientation:{frame:'PIPE',direction:'AXIAL'}}:{})};
 const override=options?.supportRowOverrides?.[kind];const merged={...base,...override,kind};return {...merged,orientation:merged.orientation??undefined};
 });
}
export function directSupport(d:AuthorDraft,hostId:string,station:number,preset:string,options?:DirectDefaults){
 const id=nextDirectId(d,'S');let next=d;
 const exactStation=canonicalAuthorSupportStation(d,hostId,station);
 for(const row of directSupportRows(preset,options))next=addAuthorSupportRow(next,id,hostId,exactStation,row);
 const stationMm=next.supports.find(s=>s.id===id)!.stationMm;
 return {draft:fullIfComplete(d,{...next,revision:d.revision+1}),id,stationMm,stationAdjusted:stationMm!==station}
}
export function directEditSupportRow(d:AuthorDraft,id:string,index:number,patch:Partial<Omit<AuthorSupportRow,'kind'>>){
 const s=d.supports.find(x=>x.id===id);need(!!s&&Number.isInteger(index)&&index>=0&&index<s!.rows.length,'Choose an existing restraint row');
 const support=s!;let next={...d,supports:d.supports.filter(x=>x.id!==id)};
 for(const [i,row] of support.rows.entries())next=addAuthorSupportRow(next,id,support.hostPipeId,canonicalAuthorSupportStation(d,support.hostPipeId,support.stationMm),i===index?{...row,...patch,kind:row.kind}:row);
 return fullIfComplete(d,{...next,revision:d.revision+1});
}
export function directMoveSupport(d:AuthorDraft,id:string,station:number){
 const s=d.supports.find(x=>x.id===id);if(!s)throw Error('Unknown support');
 let next={...d,supports:d.supports.filter(x=>x.id!==id)};
 for(const row of s.rows)next=addAuthorSupportRow(next,id,s.hostPipeId,canonicalAuthorSupportStation(d,s.hostPipeId,station),row);
 return fullIfComplete(d,{...next,revision:d.revision+1})
}
export function directEditPipeEnd(d:AuthorDraft,id:string,side:'from'|'to',point:PointMm){
 const c=getComponent(d,id);need(c.kind==='PIPE','Only straight pipe endpoints are editable here; use exact fitting inspector');
 return fullIfComplete(d,previewJointEdit(d,c[side],point).draft)
}
export function directEditPipeLength(d:AuthorDraft,id:string,length:number){
 const c=getComponent(d,id);need(c.kind==='PIPE'&&Number.isFinite(length)&&length>0,'Choose positive straight pipe length');
 const a=getNode(d,c.from),b=getNode(d,c.to);
 return directEditPipeEnd(d,id,'to',plus(a,scale(unit(sub(b,a)),length)))
}
export type InlinePlacement={extend?:boolean;kind:DirectInlineKind;length:number;mass:number|null;secondaryProfileId?:string;branchAxis?:SignedAxis;branchLength?:number;catalogue?:Entry};
function twoPortFitting(d:AuthorDraft,id:string,line:string,profileId:string,from:string,to:string,s:InlinePlacement):AuthorComponent{
 need(!['TEE','OLET'].includes(s.kind),'Branch fitting needs explicit reviewed branch geometry and host');
 need((directInlineKinds as readonly string[]).includes(s.kind)&&Number.isFinite(s.length)&&s.length>=.002,'Enter reviewed positive fitting face-to-face length');
 need(Math.abs(distance(getNode(d,from),getNode(d,to))-s.length)<=1e-6,'Exact fitting endpoints do not match declared length');
 if(s.kind==='REDUCER')getProfile(d,s.secondaryProfileId??'');
 const cat=s.catalogue?componentValues(s.catalogue):undefined;
 const dimensions=cat?.dimensions??(s.kind==='VALVE'?{faceToFaceMm:s.length}:s.kind==='GASKET'?{gasketThicknessMm:s.length}:['COUPLING','UNION','STRAINER','ORIFICE','EXPANSION_JOINT','INSTRUMENT'].includes(s.kind)?{overallLengthMm:s.length}:{});
 return {...blankAuthorComponent(s.kind),id,line,profileId,secondaryProfileId:s.kind==='REDUCER'?s.secondaryProfileId!:'',from,to,dryMassKg:cat?cat.dryMassKg:s.mass,dimensions,...(s.catalogue?{catalogue:bindCatalogue(s.catalogue)}:{})};
}
function assertJoin(d:AuthorDraft,nodeId:string,profileId:string){
 const p=getProfile(d,profileId);
 const attached=d.components.filter(c=>c.from===nodeId||c.to===nodeId||c.branch===nodeId||c.branchOpposite===nodeId);
 need(attached.length<2,'Selected port already has two physical members; use explicit branch');
 for(const c of attached){const secondary=(['REDUCER','ECCENTRIC_REDUCER'].includes(c.kind)&&c.to===nodeId||c.branch===nodeId||c.branchOpposite===nodeId);const q=getProfile(d,secondary?c.secondaryProfileId||c.profileId:c.profileId);need(Math.abs(p.nominalBoreMm-q.nominalBoreMm)<=1e-6,'Mismatched nominal ports; select reviewed matching profile or reducer')}
}
export function directStandaloneFitting(d:AuthorDraft,settings:DirectDefaults,start:DirectPoint,end:DirectPoint,s:InlinePlacement,independent=false){
 need(!!settings.line.trim(),'Enter active line in Project setup');getProfile(d,settings.profileId);
 const a=pointPort(d,start,independent);assertJoin(a.d,a.id,settings.profileId);
 const b=pointPort(a.d,end,independent);assertJoin(b.d,b.id,s.kind==='REDUCER'?s.secondaryProfileId??'':settings.profileId);
 const id=nextDirectId(b.d,'F');const next=addAuthorComponent(b.d,twoPortFitting(b.d,id,settings.line,settings.profileId,a.id,b.id,s));
 return {draft:fullIfComplete(d,{...next,revision:d.revision+1}),id,endId:b.id};
}
export type DirectAxialRow={kind:'PIPE'|DirectInlineKind;length:number;mass:number|null;profileId:string;secondaryProfileId?:string;reverse?:boolean;catalogue?:Entry};
/** Explicit exact straight sequence. A named assembly is constructed from individual reviewed rows;
 * every placement builds new component/port identities and is one undo transaction. */
export function directAxialSequence(d:AuthorDraft,settings:DirectDefaults,start:DirectPoint,vector:PointMm,rows:readonly DirectAxialRow[],independent=false){
 need(!!settings.line.trim()&&rows.length>0&&rows.length<=64,'Enter active line and 1–64 reviewed assembly rows');
 need([vector.x,vector.y,vector.z].every(Number.isFinite)&&norm(vector)>1e-8,'Enter a nonzero finite 3D direction vector');
 let next=d;let a=pointPort(next,start,independent);next=a.d;const origin=getNode(next,a.id),axis=unit(vector),ids:string[]=[],joints=[a.id];let station=0;
 for(const row of rows){
  need(Number.isFinite(row.length)&&row.length>=.002,'Each physical segment requires reviewed positive length');getProfile(next,row.profileId);
  need(!['TEE','OLET'].includes(row.kind),'Branch or radial fitting requires explicit host/branch geometry');
  if(row.kind==='REDUCER')getProfile(next,row.secondaryProfileId??'');
  const inProfile=row.kind==='REDUCER'&&row.reverse?row.secondaryProfileId!:row.profileId,outProfile=row.kind==='REDUCER'&&!row.reverse?row.secondaryProfileId!:row.profileId;
  assertJoin(next,a.id,inProfile);station+=row.length;
  const b=pointPort(next,plus(origin,scale(axis,station)),independent);next=b.d;assertJoin(next,b.id,outProfile);
  const from=row.reverse?b.id:a.id,to=row.reverse?a.id:b.id,id=nextDirectId(next,row.kind==='PIPE'?'E':'F');
  next=addAuthorComponent(next,row.kind==='PIPE'?{...blankAuthorComponent('PIPE'),id,line:settings.line,profileId:row.profileId,from,to,dryMassKg:row.mass}:twoPortFitting(next,id,settings.line,row.profileId,from,to,{kind:row.kind,length:row.length,mass:row.mass,secondaryProfileId:row.secondaryProfileId,catalogue:row.catalogue}));
  ids.push(id);joints.push(b.id);a=b;
 }
 for(const id of joints){const pipe=next.components.find(c=>c.kind==='PIPE'&&(c.from===id||c.to===id));if(pipe)next=corner(next,id,pipe.profileId,settings.line,Number(settings.elbowRadius));}
 const result={...next,revision:d.revision+1};
 if(result.components.some(c=>c.kind==='PIPE'))validateAuthorDraft(result,true);
 return {draft:result,generated:ids,endId:a.id};
}
export function directInline(d:AuthorDraft,hostId:string,station:number,s:InlinePlacement){
 const host=getComponent(d,hostId);need(host.kind==='PIPE','Drop inline fitting onto an exact straight pipe');
 const a=getNode(d,host.from),b=getNode(d,host.to),L=distance(a,b);
 need((directInlineKinds as readonly string[]).includes(s.kind)&&Number.isFinite(s.length)&&s.length>.002,'Enter reviewed positive fitting face-to-face length');
 if(s.kind==='TEE'){
  need(!!s.branchAxis&&Number.isFinite(s.branchLength)&&s.branchLength!>0,'Choose exact tee branch axis and center-to-end length');
  getProfile(d,s.secondaryProfileId??'');
  let i=1;while(d.components.some(c=>c.id.startsWith('BR'+i+'.'))||d.nodes.some(n=>n.id.startsWith('BR'+i+'.')))i++;
  const prefix='BR'+i,prev=previewBranchInsertion(d,{hostId,stationMm:station,prefix,runCenterMm:s.length/2,branchCenterMm:s.branchLength!,branchAxis:s.branchAxis!,secondaryProfileId:s.secondaryProfileId!,catalogueRow:s.catalogue,dryMassKg:s.mass});
  return {draft:fullIfComplete(d,prev.draft),id:prefix+'.TEE',warning:host.dryMassKg===null?'':'Original pipe dry mass was cleared from both remaining spans; enter independently verified masses.'}
 }
 if(s.kind==='OLET'){
  need(station>.002&&station<L-.002&&!!s.branchAxis,'Radial outlet requires an interior host station and explicit axis');
  getProfile(d,s.secondaryProfileId??'');need(!s.catalogue,'Direct radial outlet catalogue mapping requires separately reviewed header/branch binding; use explicit outlet profile and dimensions');const axis=axisVector(s.branchAxis!);need(Math.abs(dot(unit(sub(b,a)),axis))<1e-9,'Outlet axis must be perpendicular to host');
  const cp=interpolate(a,b,station),root=plus(cp,scale(axis,getProfile(d,host.profileId).odMm/2)),end=plus(root,scale(axis,s.length));
  let next=d;const one=pointPort(next,root);next=one.d;const two=pointPort(next,end);next=two.d;
  const id=nextDirectId(next,'F'),cat=s.catalogue?componentValues(s.catalogue):undefined;
  next=addAuthorComponent(next,{...blankAuthorComponent('OLET'),id,line:host.line,profileId:s.secondaryProfileId!,secondaryProfileId:'',from:one.id,to:two.id,hostPipeId:hostId,hostStationMm:station,dimensions:cat?.dimensions??{oletHeightMm:s.length},dryMassKg:cat?.dryMassKg??s.mass,...(s.catalogue?{catalogue:bindCatalogue(s.catalogue)}:{})});
  return {draft:fullIfComplete(d,{...next,revision:d.revision+1}),id}
 }
 const tol=1e-6,rawL=station-s.length/2,rawR=station+s.length/2;
 need(Number.isFinite(station)&&rawL>=-tol&&rawR<=L+tol,'Component does not fit within straight pipe');
 const l=Math.abs(rawL)<=tol?0:rawL,r=Math.abs(rawR-L)<=tol?L:rawR;
 need((l===0||l>=.002)&&(r===L||L-r>=.002),'Residual pipe below minimum length; choose the exact fitting face');
 need(!d.components.some(c=>c.hostPipeId===hostId&&c.hostStationMm!==null&&c.hostStationMm>=l-tol&&c.hostStationMm<=r+tol),'Hosted outlet conflicts with drop');
 need(!d.supports.some(x=>x.hostPipeId===hostId&&x.stationMm>=l-tol&&x.stationMm<=r+tol),'Hosted support conflicts with drop');
 need(!d.components.some(c=>c.hostPipeId===hostId&&c.hostStationMm!==null&&c.hostStationMm>r),'Downstream outlet needs explicit host review');
 // An existing visual elbow must retain its two pipe tangents at the CP.
 need(!d.components.some(c=>c.kind==='ELBOW'&&!isTrueArcElbow(c)&&(l===0&&c.center===host.from||r===L&&c.center===host.to)),'Fitting at visual elbow CP needs explicit tangent review');
 const id=nextDirectId(d,'F'),tail=l===0?hostId:nextDirectId(d,'E');
 let next=d;let n1=host.from,n2=host.to;
 if(l>0){n1=nextDirectId(next,'J');next=addAuthorNode(next,{id:n1,...interpolate(a,b,l)})}
 if(r<L){n2=nextDirectId(next,'J');next=addAuthorNode(next,{id:n2,...interpolate(a,b,r)})}
 next={...next,components:next.components.filter(c=>c.id!==hostId),supports:next.supports.filter(x=>x.hostPipeId!==hostId)};
 if(l>0)next=addAuthorComponent(next,{...host,to:n1,dryMassKg:null});
 assertJoin(next,n1,host.profileId);assertJoin(next,n2,s.kind==='REDUCER'?s.secondaryProfileId??'':host.profileId);
 next=addAuthorComponent(next,twoPortFitting(next,id,host.line,host.profileId,n1,n2,s));
 if(r<L)next=addAuthorComponent(next,{...host,id:tail,from:n2,profileId:s.kind==='REDUCER'?s.secondaryProfileId!:host.profileId,dryMassKg:null});
 for(const support of d.supports.filter(x=>x.hostPipeId===hostId))for(const row of support.rows)next=addAuthorSupportRow(next,support.id,support.stationMm<l?hostId:tail,support.stationMm<l?support.stationMm:support.stationMm-r,row);
 // A fittings-only editing draft is permitted but cannot be validated/exported until it has piping.
 const result={...next,revision:d.revision+1};
 return {draft:result.components.some(c=>c.kind==='PIPE')?fullIfComplete(d,result):result,id,warning:host.dryMassKg===null?'':'Original pipe dry mass was cleared; enter independently verified masses.'}

}


// A physical route schedule is a table of user-entered stations, not a node list,
// saved model, import or automatic reconstruction. Each row generates the next
// physical segment. Repeated line/profile fields inherit explicit project setup.
export type ChainSegment={end:DirectPoint;kind:'PIPE'|'RIGID'|'REDUCER';profileId?:string;secondaryProfileId?:string;mass?:number|null;reverse?:boolean;elbowRadiusAfter?:number|null};
export function directChain(d:AuthorDraft,settings:DirectDefaults,start:DirectPoint,segments:ChainSegment[],independentCoincident=false){
 need(!!settings.line.trim()&&segments.length>0,'Enter active line and physical segment rows');getProfile(d,settings.profileId);
 let next=d;let from=pointPort(next,start,independentCoincident);next=from.d;
 const generated:string[]=[];const turns:{id:string;profileId:string;radius:number}[]=[];
 for(const row of segments){
  const target=pointPort(next,row.end,independentCoincident);next=target.d;
  const id=nextDirectId(next,'E'),profileId=row.profileId||settings.profileId;getProfile(next,profileId);
  if(row.kind==='REDUCER')getProfile(next,row.secondaryProfileId??'');
  next=addAuthorComponent(next,{...blankAuthorComponent(row.kind),id,line:settings.line,profileId,secondaryProfileId:row.secondaryProfileId??'',from:row.reverse?target.id:from.id,to:row.reverse?from.id:target.id,dryMassKg:row.mass??null});
  generated.push(id);
  if(row.elbowRadiusAfter!==undefined&&row.elbowRadiusAfter!==null){turns.push({id:target.id,profileId,radius:row.elbowRadiusAfter})}
  from=target;
 }
 for(const turn of turns){const beforeCount=next.components.length;next=corner(next,turn.id,turn.profileId,settings.line,turn.radius);need(next.components.length>beforeCount,'Declared elbow requires two non-collinear straight pipes at '+turn.id)}
 return {draft:fullIfComplete(d,{...next,revision:d.revision+1}),generated}
}
export type SupportScheduleRow={id:string;hostId:string;stationMm:number;row:AuthorSupportRow};
export function directSupportSchedule(d:AuthorDraft,rows:SupportScheduleRow[]){
 need(rows.length>0,'Enter explicit support schedule rows');let next=d;
 const ids=new Map<string,string>();
 for(const s of rows){if(!ids.has(s.id))ids.set(s.id,nextDirectId(next,'S'));next=addAuthorSupportRow(next,ids.get(s.id)!,s.hostId,canonicalAuthorSupportStation(d,s.hostId,s.stationMm),s.row)}
 return {draft:fullIfComplete(d,{...next,revision:d.revision+1}),ids}
}


// Group edits rebuild the exact graph through the same primitive validators.
export function directAssignPipes(d:AuthorDraft,ids:string[],line:string,profileId:string){
 need(ids.length>0&&!!line.trim(),'Select straight pipes and an explicit line');getProfile(d,profileId);
 const chosen=new Set(ids);need(ids.every(id=>d.components.some(c=>c.id===id&&c.kind==='PIPE')),'Group profile assignment is limited to straight pipes');
 const next=invalidateChangedDryMass(d,{...d,components:d.components.map(c=>chosen.has(c.id)?{...c,line,profileId}:c),revision:d.revision+1});
 let check={...blankAuthorDraft(),name:next.name,basis:next.basis};for(const q of next.nodes)check=addAuthorNode(check,q);for(const q of next.profiles)check=addAuthorProfile(check,q);for(const q of [...next.components.filter(c=>c.kind==='PIPE'),...next.components.filter(c=>c.kind!=='PIPE')])check=addAuthorComponent(check,q);for(const q of next.supports)for(const row of q.rows)check=addAuthorSupportRow(check,q.id,q.hostPipeId,q.stationMm,row);
 return fullIfComplete(d,next)
}
export function directReversePipe(d:AuthorDraft,id:string):AuthorDraft{
 const host=getComponent(d,id);need(host.kind==='PIPE','Only straight pipes can reverse FROM/TO orientation cleanly');
 const a=getNode(d,host.from),b=getNode(d,host.to),L=distance(a,b);
 const hostedSupports=d.supports.filter(s=>s.hostPipeId===id);
 for(const s of hostedSupports)for(const row of s.rows){const dir=row.orientation?.direction??'';if(row.orientation?.frame==='PIPE'&&(dir.includes('+')||dir.includes('-')))throw Error('Signed pipe-frame support direction requires manual review before reversing host');}
 let next:AuthorDraft={...d,components:d.components.map(c=>c.id===id?{...c,from:host.to,to:host.from}:c.hostPipeId===id&&c.hostStationMm!==null?{...c,hostStationMm:Math.max(0,Math.min(L,L-c.hostStationMm))}:c),supports:d.supports.filter(s=>s.hostPipeId!==id)};
 for(const s of hostedSupports){const reversedStation=Math.max(0,Math.min(L,L-s.stationMm));for(const row of s.rows)next=addAuthorSupportRow(next,s.id,id,reversedStation,row)}
 return fullIfComplete(d,{...next,revision:d.revision+1});
}
export function directSplitPipe(d:AuthorDraft,hostId:string,stationMm:number):{draft:AuthorDraft;jointId:string;tailPipeId:string;warning:string}{
 const host=getComponent(d,hostId);need(host.kind==='PIPE','Only straight pipes can be split at an exact station');
 const a=getNode(d,host.from),b=getNode(d,host.to),L=distance(a,b);
 need(Number.isFinite(stationMm)&&stationMm>.002&&stationMm<L-.002,'Split station must lie strictly inside straight pipe length');
 need(!d.supports.some(s=>s.hostPipeId===hostId&&Math.abs(s.stationMm-stationMm)<=1e-6),'Hosted support sits on split station; relocate support first');
 need(!d.components.some(c=>c.hostPipeId===hostId&&c.hostStationMm!==null&&Math.abs(c.hostStationMm-stationMm)<=1e-6),'Hosted outlet sits on split station; relocate outlet first');
 const jointId=nextDirectId(d,'J');let next=addAuthorNode(d,{id:jointId,...interpolate(a,b,stationMm)});
 const tailPipeId=nextDirectId(next,'E');
 next={...next,components:next.components.filter(c=>c.id!==hostId),supports:next.supports.filter(s=>s.hostPipeId!==hostId)};
 next=addAuthorComponent(next,{...host,to:jointId,dryMassKg:null});
 next=addAuthorComponent(next,{...host,id:tailPipeId,from:jointId,dryMassKg:null});
 next={...next,components:next.components.map(c=>c.hostPipeId===hostId&&c.hostStationMm!==null&&c.hostStationMm>stationMm?{...c,hostPipeId:tailPipeId,hostStationMm:c.hostStationMm-stationMm}:c)};
 for(const s of d.supports.filter(x=>x.hostPipeId===hostId)){
  const downstream=s.stationMm>stationMm;const targetPipe=downstream?tailPipeId:hostId;const targetStation=downstream?s.stationMm-stationMm:s.stationMm;
  for(const row of s.rows)next=addAuthorSupportRow(next,s.id,targetPipe,targetStation,row);
 }
 return {draft:fullIfComplete(d,{...next,revision:d.revision+1}),jointId,tailPipeId,warning:host.dryMassKg===null?'':'Original pipe dry mass was cleared from both segments; enter independently verified masses.'};
}
const twoPortReplaceable:readonly ComponentKind[]=['PIPE','RIGID','VALVE','FLANGE','GASKET','COUPLING','UNION','STRAINER','ORIFICE','EXPANSION_JOINT','INSTRUMENT','LINE_BLANK'];
function mappedReplacementDimensions(nextKind:ComponentKind,len:number):Record<string,number>{
 // Preserve the endpoint span only where its engineering meaning is unambiguous.
 const kept:Record<string,number>={};
 if(nextKind==='VALVE')return {...kept,faceToFaceMm:len};
 if(nextKind==='GASKET')return {...kept,gasketThicknessMm:len};
 if(['COUPLING','UNION','STRAINER','ORIFICE','EXPANSION_JOINT','INSTRUMENT','LINE_BLANK'].includes(nextKind))return {...kept,overallLengthMm:len};
 return kept;
}
/** Explicit dry mass correction changes no dimensions, port or source binding. */
export function directEditDeclaredMass(d:AuthorDraft,id:string,mass:number|null){
 const c=getComponent(d,id);need(mass===null||Number.isFinite(mass)&&mass>=0,'Declared dry mass must be nonnegative or explicitly unknown');
 need(!c.catalogue||mass===c.dryMassKg,'Catalogue-bound mass belongs to the reviewed product; detach in component editor before custom mass');
 return previewComponentReplacement(d,id,{...c,dryMassKg:mass}).draft;
}
export function directReplaceComponent(d:AuthorDraft,id:string,patch:{kind?:ComponentKind;line?:string;dryMassKg?:number|null;dimensions?:Record<string,number>;matingFace?:string}):AuthorDraft{
 const existing=getComponent(d,id);const nextKind=patch.kind??existing.kind;
 need(twoPortReplaceable.includes(existing.kind)&&twoPortReplaceable.includes(nextKind),'Replacement restricted to compatible two-port components');
 const len=distance(getNode(d,existing.from),getNode(d,existing.to));
 const nextDims=patch.dimensions??(nextKind===existing.kind?existing.dimensions:mappedReplacementDimensions(nextKind,len));
 const nextMating=nextKind==='FLANGE'?(patch.matingFace??existing.matingFace):'';
 const {catalogue,...unbound}=existing;
 const nextComp:AuthorComponent={...unbound,...(nextKind===existing.kind&&catalogue?{catalogue}:{}),kind:nextKind,line:patch.line?.trim()||existing.line,dryMassKg:patch.dryMassKg!==undefined?patch.dryMassKg:nextKind===existing.kind?existing.dryMassKg:null,dimensions:nextDims,matingFace:nextMating};
 const proposal=patch.dryMassKg===undefined?invalidateChangedDryMass(d,{...d,components:d.components.map(c=>c.id===id?nextComp:c)}).components.find(c=>c.id===id)!:nextComp;
 return fullIfComplete(d,previewComponentReplacement(d,id,proposal).draft);
}
const componentRefs=(c:AuthorComponent)=>[c.from,c.to,c.center,c.branch,c.branchOpposite??''].filter(Boolean);
export function directDeleteDependencies(d:AuthorDraft,id:string):string[]{
 const c=getComponent(d,id);
 return c.kind==='PIPE'?d.components.filter(x=>x.kind==='ELBOW'&&!isTrueArcElbow(x)&&[c.from,c.to].includes(x.center)).map(x=>x.id).sort():[];
}
/** A CAD deletion is an editing transaction, not an export. Remove exclusively
 * orphaned joints from the selected component (and explicitly reviewed visual
 * corners) only; never join across the removed component or cascade to a
 * physical hosted object. The last pipe may be removed; validation/export still
 * requires an actual model before an engineering operation. */
export function directDeleteObject(d:AuthorDraft,target:{kind:'node'|'profile'|'component'|'support';id:string},reviewedCornerIds:readonly string[]=[]):AuthorDraft{
 if(target.kind!=='component'){
  const rows=target.kind==='node'?d.nodes:target.kind==='profile'?d.profiles:d.supports;
  need(rows.some(x=>x.id===target.id),'Select an existing '+target.kind);
  const removed=removeAuthorObject(d,target.kind,target.id);
  return fullIfComplete(d,{...removed,revision:d.revision+1});
 }
 const selected=getComponent(d,target.id),cornerIds=directDeleteDependencies(d,target.id);
 // Invoke the existing hosted restraint/outlet/nozzle guards before planning
 // any dependent corner removal. Nothing is published until all checks pass.
 let removed=removeAuthorObject(d,'component',selected.id);
 need(JSON.stringify(cornerIds)===JSON.stringify([...reviewedCornerIds].sort()),
  cornerIds.length?'Review the dependent visual corner(s) '+cornerIds.join(', ')+' before deleting the pipe.':'Deletion dependencies changed; repeat the preview.');
 const removedRefs=new Set(componentRefs(selected));
 for(const id of cornerIds){const corner=getComponent(d,id);for(const n of componentRefs(corner))removedRefs.add(n);removed=removeAuthorObject(removed,'component',id);}
 const liveRefs=new Set(removed.components.flatMap(componentRefs));
 removed={...removed,nodes:removed.nodes.filter(n=>!removedRefs.has(n.id)||liveRefs.has(n.id)),revision:d.revision+1};
 if(!removed.components.some(c=>c.kind==='PIPE'))return removed;
 return fullIfComplete(d,removed);
}
