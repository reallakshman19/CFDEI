// Review-only working model bound to unchanged UXML source and current topology.
// No source label implies contact, restraint stiffness, mass or E(T).
import {rec,type GeometryDraft,type PointMm} from '../engineering/uxml/model.ts';
import type {SourceSupportRow} from '../engineering/geometry/supportMapping.ts';
import type {SpatialTopology,SpatialEdge} from './sourceSpatialTopology.ts';
import {sourceSpatialScenario} from './sourceSpatialScenario.ts';
import {validateReviewedSpatialScenario,type SpatialScenario,type FrameSupport,type FrameMember,type BeamMember,type ArcMember,type V3,type DirectionalRestraint} from '../engineering/modal/spatialReviewedFrameModes.ts';
export type MaterialRow={id:string;name:string;temperatureC:number|null;members:string[]};
export type SupportRow={id:string;nodeId:string;label:string;source:SourceSupportRow|null;directions:V3[];anchor:boolean;added:boolean};
export type FittingRow={id:string;kind:string;members:string[];sourceDryMassKg:number|null;massConflict:boolean;equivalentAllowed:boolean};
export type ElbowRow={id:string;nodeId:string;members:string[];radiusMm:number|null;angleDeg:number|null;geometryConflict:boolean;nativeArc?:boolean;fromNodeId?:string;toNodeId?:string;cpMm?:PointMm};
export type OperatingCatalog={sourceDigest:string;materials:MaterialRow[];supports:SupportRow[];fittings:FittingRow[];elbows:ElbowRow[];blocking:string[]};
export type MaterialReview={eGPa:string;poisson:string;basis:string};
export type SupportReview={condition:'unreviewed'|'free'|'fixed'|'spring';axes:number[];engagement:'unreviewed'|'inactive'|'engaged';stiffness:string;basis:string;manualDirection?:[string,string,string];independentGuideAxes?:boolean};
export type FittingReview={model:'unreviewed'|'rigid'|'equivalent';mass:'unreviewed'|'source'|'manual'|'estimate';massKg:string;basis:string;areaMm2:string;inertiaMm4:string;polarMm4:string;eGPa:string;poisson:string;torsionalInertiaKgM:string};
export type ElbowReview={model:'unreviewed'|'sharp'|'arc';radiusMm:string;angleDeg:string;kIn:string;kOut:string;kTorsion:string;overrideGeometry:boolean;basis:string};
export type OperatingReview={schema:'CFDEI-spatial-operating-review/1';sourceDigest:string;workingRevision:string;caseId:string;caseBasis:string;filled:boolean;insulated:boolean;materials:Record<string,MaterialReview>;supports:Record<string,SupportReview>;fittings:Record<string,FittingReview>;elbows:Record<string,ElbowReview>;addedJoints:string[];reviewed:boolean};
const fail=(m:string):never=>{throw Error(m)},num=(v:unknown):number|null=>typeof v==='number'&&Number.isFinite(v)?v:typeof v==='string'&&v.trim()&&Number.isFinite(Number(v))?Number(v):null;
const positive=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v)&&v>0;
const val=(text:string,label:string,allowZero=false)=>{const v=num(text);if(v===null||v<0||!allowZero&&v===0)throw Error(label+' requires '+(allowZero?'nonnegative':'positive')+' finite explicit value');return v};
const txt=(v:unknown)=>typeof v==='string'?v.trim():'';
const xyz=(p:PointMm):V3=>({x:p.x/1000,y:p.y/1000,z:p.z/1000});
const add=(a:V3,b:V3)=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z}),sub=(a:V3,b:V3)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z}),mul=(a:V3,s:number)=>({x:a.x*s,y:a.y*s,z:a.z*s}),dot=(a:V3,b:V3)=>a.x*b.x+a.y*b.y+a.z*b.z,norm=(a:V3)=>Math.hypot(a.x,a.y,a.z),unit=(a:V3)=>{const l=norm(a);if(!positive(l))throw Error('Zero direction');return mul(a,1/l)},cross=(a:V3,b:V3)=>({x:a.y*b.z-a.z*b.y,y:a.z*b.x-a.x*b.z,z:a.x*b.y-a.y*b.x});
export const DOF_LABELS=['TX','TY','TZ','RX','RY','RZ'] as const;
const manualVector=(a:[string,string,string])=>{const v=a.map(num);if(v.some(x=>x===null))throw Error('Enter three explicit manual direction components');return unit({x:v[0]!,y:v[1]!,z:v[2]!})};
const globalAxes:V3[]=[{x:1,y:0,z:0},{x:0,y:1,z:0},{x:0,y:0,z:1}];
const basis=(s:string,label:string)=>{if(!s.trim())throw Error(label+' requires a review basis');return s.trim()};
export const workingRevision=(g:SpatialTopology)=>JSON.stringify({sourceRevision:g.sourceRevision,repairs:g.repairs,nodes:g.nodes.map(n=>[n.id,n.pointMm]),edges:g.edges.map(e=>[e.id,e.from,e.to,e.lengthMm])});
const groupKey=(g:GeometryDraft,e:SpatialEdge)=>{const c=g.components.find(x=>x.id===e.componentId),a=rec(c?.raw.rawAttributes),d=rec(rec(c?.raw.derived).engineeringAttributes),name=txt(a.MATERIAL)||txt(d.MATERIAL),t=num(a['TEMPERATURE-1']??d['TEMPERATURE-1']);if(a.MATERIAL!==undefined&&d.MATERIAL!==undefined&&txt(a.MATERIAL)!==txt(d.MATERIAL)||a['TEMPERATURE-1']!==undefined&&d['TEMPERATURE-1']!==undefined&&num(a['TEMPERATURE-1'])!==num(d['TEMPERATURE-1']))throw Error('Conflicting source material or temperature '+e.id);return {id:JSON.stringify([name||e.componentId,t]),name:name||'Unknown source material '+e.componentId,temperatureC:t}};
export function operatingCatalog(g:GeometryDraft,t:SpatialTopology,added:string[]=[]):OperatingCatalog{
 if(g.source.sha256!==t.sourceSha256||g.revision!==t.sourceRevision)throw Error('Source and working graph revision mismatch');
 const materials=new Map<string,MaterialRow>(),comps=new Map(g.components.map(c=>[c.id,c])),supportRows:SupportRow[]=[],fittingRows:FittingRow[]=[],elbowRows:ElbowRow[]=[],blocking:string[]=[];
 for(const e of t.edges.filter(e=>e.structural==='pipe')){const k=groupKey(g,e),r=materials.get(k.id)??{...k,members:[]};r.members.push(e.id);materials.set(k.id,r)}
 for(const n of t.nodes)for(const s of n.sourceSupports)supportRows.push({id:s.rowId,nodeId:n.id,label:s.supportId+' · '+s.sourceKind,source:s,directions:s.sourceDirectionQualified?s.sourceAxisCandidates:[],anchor:s.family==='ANCHOR',added:false});
 if(new Set(added).size!==added.length)throw Error('Duplicate added working restraint');
 for(const id of added){if(!t.nodes.some(n=>n.id===id))throw Error('Unknown added joint '+id);supportRows.push({id:'working:'+id,nodeId:id,label:'Explicit working restraint '+id,source:null,directions:globalAxes,anchor:true,added:true})}
 const ids=[...new Set(t.edges.filter(e=>e.structural!=='pipe'&&e.structural!=='outlet-offset-review'&&e.structural!=='arc-review').map(e=>e.componentId))];
 for(const id of ids){const c=comps.get(id),a=rec(c?.raw.rawAttributes),d=rec(rec(c?.raw.derived).dimensions),weights=[a['DRY-MASS-KG'],a.WEIGHT,d.weightKg].map(num).filter((v):v is number=>v!==null&&v>0),conflict=weights.some(v=>Math.abs(v-weights[0]!)>1e-6),edges=t.edges.filter(e=>e.componentId===id&&e.structural!=='outlet-offset-review');fittingRows.push({id,kind:c?.kind??'UNKNOWN',members:edges.map(e=>e.id),sourceDryMassKg:weights.length&&!conflict?weights[0]!:null,massConflict:conflict,equivalentAllowed:edges.length===1&&edges[0]!.structural==='fitting-review'&&c?.kind!=='OLET'})}
 for(const n of t.nodes)for(const id of n.corners){const c=comps.get(id),a=rec(c?.raw.rawAttributes),d=rec(rec(c?.raw.derived).engineeringAttributes),r=num(a['BEND-RADIUS-MM']??d['BEND-RADIUS-MM']),ang=num(a.ANGLE??d.ANGLE),conflict=(a['BEND-RADIUS-MM']!==undefined&&d['BEND-RADIUS-MM']!==undefined&&num(a['BEND-RADIUS-MM'])!==num(d['BEND-RADIUS-MM']))||(a.ANGLE!==undefined&&d.ANGLE!==undefined&&num(a.ANGLE)!==num(d.ANGLE));elbowRows.push({id,nodeId:n.id,members:t.edges.filter(e=>e.from===n.id||e.to===n.id).map(e=>e.id),radiusMm:r,angleDeg:ang,geometryConflict:conflict})}
 for(const e of t.edges.filter(e=>e.structural==='arc-review')){
  const c=comps.get(e.componentId);
  if(!c?.arc){blocking.push('True-arc source elbow '+e.componentId+' has incomplete tangent arc geometry');continue}
  elbowRows.push({id:c.id,nodeId:e.from,members:[e.id],radiusMm:c.arc.radiusMm,angleDeg:Number((c.arc.angleRad*180/Math.PI).toFixed(6)),geometryConflict:false,nativeArc:true,fromNodeId:e.from,toNodeId:e.to,cpMm:c.arc.cornerMm});
 }
 if(t.groups.length!==1)blocking.push('Working topology is disconnected; repair in TopoFix or isolate one group first');
 for(const x of t.issues)if(!x.startsWith('Visual-corner elbow at ')&&!x.startsWith('Declared source connection not coincident:'))blocking.push(x);
 return {sourceDigest:g.source.sha256,materials:[...materials.values()],supports:supportRows,fittings:fittingRows,elbows:elbowRows,blocking}
}
// The source kernel provides alternative horizontal directions for a near-
 // vertical GUIDE. A separate explicitly named two-axis hypothesis preserves
 // historical benchmarks without relabelling either choice as source truth.
export const hasGuideAxisAlternatives=(row:SupportRow)=>row.source?.family==='GUIDE'&&row.directions.length>1;
export function validateGuideAxisChoice(row:SupportRow,review:SupportReview):void{
 if(!hasGuideAxisAlternatives(row)||review.condition==='unreviewed'||review.condition==='free'||review.manualDirection)return;
 if(review.independentGuideAxes===true){
  if(review.axes.length!==2||new Set(review.axes).size!==2||review.axes.some(i=>i!==0&&i!==1)||!review.basis.trim())throw Error('Independent two-axis guide hypothesis requires both explicit axes and a review basis: '+row.label);
 }else if(review.axes.length!==1)throw Error('Choose exactly one source guide direction alternative, or declare an independent two-axis hypothesis: '+row.label);
}
export const blankSupport=():SupportReview=>({condition:'unreviewed',axes:[],engagement:'unreviewed',stiffness:'',basis:''});
export const blankFitting=():FittingReview=>({model:'unreviewed',mass:'unreviewed',massKg:'',basis:'',areaMm2:'',inertiaMm4:'',polarMm4:'',eGPa:'',poisson:'',torsionalInertiaKgM:''});
export const blankElbow=(r:ElbowRow):ElbowReview=>({model:'unreviewed',radiusMm:r.radiusMm===null?'':String(r.radiusMm),angleDeg:r.angleDeg===null?'':String(r.angleDeg),kIn:'',kOut:'',kTorsion:'',overrideGeometry:false,basis:''});
export function newOperatingReview(g:GeometryDraft,t:SpatialTopology):OperatingReview{
 const c=operatingCatalog(g,t);return {schema:'CFDEI-spatial-operating-review/1',sourceDigest:t.sourceSha256,workingRevision:workingRevision(t),caseId:g.id+'-reviewed-3D',caseBasis:'',filled:false,insulated:false,materials:Object.fromEntries(c.materials.map(r=>[r.id,{eGPa:'',poisson:'',basis:''}])),supports:Object.fromEntries(c.supports.map(r=>[r.id,blankSupport()])),fittings:Object.fromEntries(c.fittings.map(r=>[r.id,blankFitting()])),elbows:Object.fromEntries(c.elbows.map(r=>[r.id,blankElbow(r)])),addedJoints:[],reviewed:false};
}
export type TangentArcPreview={componentId:string;cornerId:string;memberA:string;memberB:string;radiusMm:number;angleDeg:number;cutMm:number;arcLengthMm:number;centerM:V3;normal:V3;sweepRad:number;startM:V3;endM:V3;startId:string;endId:string;cornerSupportIds?:string[]};
function computeTangentArcGeometry(t:SpatialTopology,row:ElbowRow,r:ElbowReview,allowCornerSupports:boolean):TangentArcPreview{
 if(r.model!=='arc')throw Error('Select derived tangent arc');if(row.geometryConflict)throw Error('Conflicting source elbow radius/angle; reconcile source');
 const radius=val(r.radiusMm,'Bend radius mm'),angle=val(r.angleDeg,'Bend angle deg');if(radius<5||angle>=179||angle<1)throw Error('Bend radius or angle outside bounded arc envelope');
 if((row.radiusMm===null||row.angleDeg===null||Math.abs(radius-row.radiusMm)>1e-7||Math.abs(angle-row.angleDeg)>1e-7)&&!r.overrideGeometry)throw Error('Explicit reviewed override is required for absent or differing source angle/radius');
 const n=t.nodes.find(n=>n.id===row.nodeId);
 if(!n||n.corners.length!==1||(!allowCornerSupports&&n.sourceSupports.length))throw Error('Corner support or ambiguous elbow; physical station requires source review');
 const es=t.edges.filter(e=>e.from===row.nodeId||e.to===row.nodeId);if(es.length!==2||es.some(e=>e.structural!=='pipe'||!e.sectionMm))throw Error('Elbow must have exactly two straight source tangent pipes');const a=es[0]!,b=es[1]!,other=(e:SpatialEdge)=>t.nodes.find(x=>x.id===(e.from===n.id?e.to:e.from))!;
 if(Math.abs(a.sectionMm!.odMm-b.sectionMm!.odMm)>1e-6||Math.abs(a.sectionMm!.wallMm-b.sectionMm!.wallMm)>1e-6)throw Error('Adjacent source pipe sections differ; explicit transition required');
 const corner=xyz(n.pointMm),u=unit(sub(xyz(other(a).pointMm),corner)),v=unit(sub(xyz(other(b).pointMm),corner)),beta=Math.acos(Math.max(-1,Math.min(1,dot(u,v)))),theta=Math.PI-beta;
 if(Math.abs(theta-angle*Math.PI/180)>1e-5)throw Error('Entered elbow angle conflicts with source tangent directions');
 const R=radius/1000,cut=R*Math.tan(theta/2);if(cut>=norm(sub(xyz(other(a).pointMm),corner))-.001||cut>=norm(sub(xyz(other(b).pointMm),corner))-.001)throw Error('Tangent cutback crosses a source station or collapses a titled pipe span');
 const start=add(corner,mul(u,cut)),end=add(corner,mul(v,cut)),center=add(corner,mul(unit(add(u,v)),R/Math.sin(beta/2))),normal=unit(cross(sub(start,center),sub(end,center)));
 return {componentId:row.id,cornerId:n.id,memberA:a.id,memberB:b.id,radiusMm:radius,angleDeg:angle,cutMm:cut*1000,arcLengthMm:R*theta*1000,centerM:center,normal,sweepRad:theta,startM:start,endM:end,startId:n.id+'~TA',endId:n.id+'~TB',...(allowCornerSupports&&n.sourceSupports.length?{cornerSupportIds:n.sourceSupports.map(s=>s.supportId)}:{})};
}
export function deriveTangentArc(t:SpatialTopology,row:ElbowRow,r:ElbowReview):TangentArcPreview{
 return computeTangentArcGeometry(t,row,r,false);
}
export function computeCenterlineArcForSharedNetwork(t:SpatialTopology,row:ElbowRow):TangentArcPreview{
 if(row.radiusMm===null||row.angleDeg===null)throw Error('Full source geometry requires explicit radius and angle for '+row.id);
 return computeTangentArcGeometry(t,row,{model:'arc',radiusMm:String(row.radiusMm),angleDeg:String(row.angleDeg),kIn:'',kOut:'',kTorsion:'',overrideGeometry:false,basis:'Exact source tangent geometry only'},true);
}
const Eparams=(e:string,nu:string,label:string)=>{const E=val(e,label+' E (GPa)')*1e9,p=val(nu,label+' Poisson ratio');if(E>5e11||p>=.5)throw Error('Elastic modulus or Poisson ratio out of bounds '+label);return {E,G:E/(2*(1+p))}};
const bool6=()=>[false,false,false,false,false,false] as FrameSupport['fixed'],num6=()=>[0,0,0,0,0,0] as FrameSupport['springs'];
export type ReviewedOperatingModel={scenario:SpatialScenario;catalog:OperatingCatalog;arcPreviews:TangentArcPreview[];review:OperatingReview;supportAudit:{id:string;nodeId:string;condition:SupportReview['condition'];basis:string;sourceGapMm:number|null;sourceStiffnessNPerM:number|null;sourceKind:string;directionBasis?:string}[]};
export function buildReviewedOperatingModel(g:GeometryDraft,t:SpatialTopology,r:OperatingReview):ReviewedOperatingModel{
 if(r.schema!=='CFDEI-spatial-operating-review/1'||r.sourceDigest!==t.sourceSha256||r.workingRevision!==workingRevision(t))throw Error('Review is stale for current source/working topology');
 const c=operatingCatalog(g,t,r.addedJoints);if(c.blocking.length)throw Error(c.blocking.join('; '));basis(r.caseBasis,'Case');basis(r.caseId,'Case name');
 const match=(got:Record<string,unknown>,rows:{id:string}[],label:string)=>{if(Object.keys(got).length!==rows.length||rows.some(x=>!(x.id in got)))throw Error('Review exactly every '+label+' row')};
 match(r.materials,c.materials,'material');match(r.supports,c.supports,'support');match(r.fittings,c.fittings,'fitting');match(r.elbows,c.elbows,'elbow');
 const base=sourceSpatialScenario(g,t,{eGPa:200,poisson:.3,filled:r.filled,insulated:r.insulated,basis:'Internal source geometry/property extraction only',fixedJoints:[t.nodes[0]!.id],reviewed:false}),nodes=new Map(base.nodes.map(n=>[n.id,{...n}])),members=new Map<string,FrameMember>(base.members.map(m=>[m.id,{...m}]));
 const assumptions=['REVIEWED LINEARIZED DIAGNOSTIC ONLY: '+r.caseBasis,'No pressure/preload/thermal load, nonlinear contact, damping, code SIF/FIV/LOF or plant qualification','Source UXML unchanged; derived working tangent geometry and all input reviews are retained',r.filled?'Declared pipe fluid mass included':'Dry pipe mass',r.insulated?'Declared pipe insulation included':'Pipe insulation excluded'];
 for(const m of c.materials){const review=r.materials[m.id]!,properties=Eparams(review.eGPa,review.poisson,m.name+' / '+m.temperatureC);basis(review.basis,m.name);for(const id of m.members){const b=members.get(id) as BeamMember;members.set(id,{...b,...properties,basis:b.basis.replace('entered common E/G','reviewed material/temperature E/G: '+m.name+' @ '+String(m.temperatureC)+' °C; '+review.basis)})}assumptions.push('Material '+m.name+' @ '+String(m.temperatureC)+' °C: E='+review.eGPa+' GPa, nu='+review.poisson+'; '+review.basis)}
 for(const f of c.fittings){const v=r.fittings[f.id]!;basis(v.basis,f.kind+' '+f.id);if(v.model==='unreviewed'||v.mass==='unreviewed')throw Error('Review fitting model and mass '+f.id);
  const old=f.members.map(id=>members.get(id)!);if(old.some(x=>x.kind!=='rigid'))throw Error('Unexpected fitting source path');
  let kg:number;if(v.mass==='source'){if(f.sourceDryMassKg===null||f.massConflict)throw Error('No consistent source dry mass '+f.id);kg=f.sourceDryMassKg}else if(v.mass==='manual')kg=val(v.massKg,'Fitting mass kg',true);else {if(f.massConflict)throw Error('Conflicting explicit source fitting mass; enter reviewed manual mass');kg=old.reduce((s,m)=>s+(m.kind==='rigid'?m.massKg:0),0)}
  const lengths=old.map(e=>norm(sub(nodes.get(e.from)!.xyzM,nodes.get(e.to)!.xyzM))),sum=lengths.reduce((a,b)=>a+b,0);if(!positive(sum))throw Error('Missing fitting dimensions '+f.id);
  if(v.model==='rigid')old.forEach((m,i)=>members.set(m.id,{id:m.id,kind:'rigid',from:m.from,to:m.to,massKg:kg*lengths[i]!/sum,basis:'Explicit reviewed rigid fitting; '+v.mass+' component mass '+kg+' kg; '+v.basis}));
  else {if(!f.equivalentAllowed||old.length!==1)throw Error('Straight equivalent fitting supported only on one two-port centreline path');const m=old[0]!,ep=Eparams(v.eGPa,v.poisson,f.kind),A=val(v.areaMm2,'Equivalent A mm²')*1e-6,I=val(v.inertiaMm4,'Equivalent I mm⁴')*1e-12,J=val(v.polarMm4,'Equivalent J mm⁴')*1e-12,tor=val(v.torsionalInertiaKgM,'Equivalent torsional mass inertia kg·m');if(!positive(kg))throw Error('Flexible equivalent fitting requires positive reviewed mass');members.set(m.id,{id:m.id,kind:'beam',from:m.from,to:m.to,...ep,A,I,J,massKgM:kg/sum,torsionalInertiaKgM:tor,basis:'User-entered straight equivalent fitting, not code-qualified; '+v.basis})}
  assumptions.push(f.kind+' '+f.id+': '+v.model+'; '+v.mass+' mass '+kg+' kg; '+v.basis)
 }
 const arcPreviews:TangentArcPreview[]=[];
 for(const e of c.elbows){
  const v=r.elbows[e.id]!;basis(v.basis,'Elbow '+e.nodeId);if(v.model==='unreviewed')throw Error('Review elbow '+e.nodeId);
  if(e.nativeArc){
   const edgeId=e.members[0]!,elbowComp=g.components.find(x=>x.id===e.id);
   if(!elbowComp?.arc)throw Error('Missing true-arc source geometry '+e.id);
   const startId=e.fromNodeId!,endId=e.toNodeId!;
   if(v.model==='sharp'){
    const cpId=e.id+':CP';nodes.set(cpId,{id:cpId,xyzM:xyz(elbowComp.arc.cornerMm)});
    const prev=members.get(edgeId);const mTotal=prev?.kind==='rigid'?prev.massKg:0;members.delete(edgeId);
    members.set(edgeId+':1',{id:edgeId+':1',kind:'rigid',from:startId,to:cpId,massKg:mTotal/2,basis:'True-arc elbow reviewed as sharp corner leg 1; '+v.basis});
    members.set(edgeId+':2',{id:edgeId+':2',kind:'rigid',from:cpId,to:endId,massKg:mTotal/2,basis:'True-arc elbow reviewed as sharp corner leg 2; '+v.basis});
    assumptions.push('True-arc elbow '+e.id+': reviewed sharp miter surrogate; '+v.basis);
    continue;
   }
   const ki=val(v.kIn,'In-plane flexibility multiplier'),ko=val(v.kOut,'Out-of-plane flexibility multiplier'),kt=val(v.kTorsion,'Torsion flexibility multiplier');if([ki,ko,kt].some(x=>x<1||x>1000))throw Error('Explicit flexibility factors must be 1–1000 for this bounded approximation');
   const incidentBeams=[...members.values()].filter((m):m is BeamMember=>m.kind==='beam'&&(m.from===startId||m.to===startId||m.from===endId||m.to===endId));
   if(!incidentBeams.length)throw Error('Native true-arc elbow requires at least one adjacent pipe beam for reviewed section/mass '+e.id);
   const a=incidentBeams[0]!;
   if(incidentBeams.some(b=>['A','I','J','massKgM','torsionalInertiaKgM','E','G'].some(k=>Math.abs((a as unknown as Record<string,number>)[k]!-(b as unknown as Record<string,number>)[k]!)>1e-8*Math.max(1,Math.abs((a as unknown as Record<string,number>)[k]!)))))throw Error('True-arc elbow adjacent material, section or mass differs; explicit transition needed '+e.id);
   const centerM=xyz(elbowComp.arc.centerMm),radiusMm=val(v.radiusMm,'Bend radius mm'),angleDeg=val(v.angleDeg,'Bend angle deg');
   if((Math.abs(radiusMm-elbowComp.arc.radiusMm)>1e-5||Math.abs(angleDeg-elbowComp.arc.angleRad*180/Math.PI)>1e-4)&&!v.overrideGeometry)throw Error('Explicit override required to modify native true-arc elbow geometry '+e.id);
   members.delete(edgeId);
   const arc:ArcMember={kind:'arc',id:'ARC:'+e.id,from:startId,to:endId,centerM,normal:elbowComp.arc.planeNormal,radiusM:radiusMm/1000,sweepRad:angleDeg*Math.PI/180,E:a.E,G:a.G,A:a.A,I:a.I,Iy:a.I/ko,Iz:a.I/ki,J:a.J/kt,massKgM:a.massKgM,torsionalInertiaKgM:a.torsionalInertiaKgM,basis:'Native true-arc elbow EP1/CP/EP2; explicit in/out/torsion flexibility '+ki+'/'+ko+'/'+kt+'; '+v.basis};
   members.set(arc.id,arc);
   arcPreviews.push({componentId:e.id,cornerId:e.id,memberA:incidentBeams[0]!.id,memberB:(incidentBeams[1]??incidentBeams[0])!.id,radiusMm,angleDeg,cutMm:radiusMm*Math.tan(angleDeg*Math.PI/360),arcLengthMm:radiusMm*angleDeg*Math.PI/180,centerM,normal:elbowComp.arc.planeNormal,sweepRad:angleDeg*Math.PI/180,startM:xyz(elbowComp.arc.startMm),endM:xyz(elbowComp.arc.endMm),startId,endId});
   assumptions.push('True-arc elbow '+e.id+': native EP1/CP/EP2 arc, R='+radiusMm+' mm angle='+angleDeg+'°; k in/out/torsion='+ki+'/'+ko+'/'+kt+'; '+v.basis);
   continue;
  }
  if(v.model==='sharp'){assumptions.push('Elbow '+e.nodeId+': reviewed sharp CP, no physical arc/flexibility; '+v.basis);continue}
  const p=deriveTangentArc(t,e,v),a=members.get(p.memberA),b=members.get(p.memberB);if(!a||!b||a.kind!=='beam'||b.kind!=='beam')throw Error('Elbow requires two flexible pipe axes');if(['A','I','J','massKgM','torsionalInertiaKgM','E','G'].some(k=>Math.abs((a as unknown as Record<string,number>)[k]!-(b as unknown as Record<string,number>)[k]!)>1e-8*Math.max(1,Math.abs((a as unknown as Record<string,number>)[k]!))))throw Error('Elbow adjacent material, section or mass differs; explicit separate fitting section needed');
  const elbowComp=g.components.find(x=>x.id===p.componentId),attrs=rec(elbowComp?.raw.rawAttributes),pipeComp=g.components.find(x=>x.id===t.edges.find(x=>x.id===p.memberA)?.componentId),pipeAttrs=rec(pipeComp?.raw.rawAttributes);
  for(const key of ['MATERIAL','TEMPERATURE-1','MATERIAL-DENSITY-KG-M3',...(r.filled?['FLUID-DENSITY-KG-M3']:[]),...(r.insulated?['INSULATION-THICKNESS','INSULATION-DENSITY-KG-M3']:[])]){if(attrs[key]!==undefined&&attrs[key]!==null&&(num(attrs[key])!==null?num(attrs[key])!==num(pipeAttrs[key]):txt(attrs[key])!==txt(pipeAttrs[key])))throw Error('Explicit elbow property conflicts with adjacent pipe '+key+' at '+e.nodeId)}
  const ki=val(v.kIn,'In-plane flexibility multiplier'),ko=val(v.kOut,'Out-of-plane flexibility multiplier'),kt=val(v.kTorsion,'Torsion flexibility multiplier');if([ki,ko,kt].some(x=>x<1||x>1000))throw Error('Explicit flexibility factors must be 1–1000 for this bounded approximation');
  const replace=(m:BeamMember,end:string)=>({...m,from:m.from===p.cornerId?end:m.from,to:m.to===p.cornerId?end:m.to});members.set(a.id,replace(a,p.startId));members.set(b.id,replace(b,p.endId));nodes.delete(p.cornerId);nodes.set(p.startId,{id:p.startId,xyzM:p.startM});nodes.set(p.endId,{id:p.endId,xyzM:p.endM});const arc:ArcMember={kind:'arc',id:'ARC:'+p.cornerId,from:p.startId,to:p.endId,centerM:p.centerM,normal:p.normal,radiusM:p.radiusMm/1000,sweepRad:p.sweepRad,E:a.E,G:a.G,A:a.A,I:a.I,Iy:a.I/ko,Iz:a.I/ki,J:a.J/kt,massKgM:a.massKgM,torsionalInertiaKgM:a.torsionalInertiaKgM,basis:'Reviewed tangent arc; matching adjacent nominal section and mass basis, explicit in/out/torsion flexibility '+ki+'/'+ko+'/'+kt+'; '+v.basis};members.set(arc.id,arc);arcPreviews.push(p);assumptions.push('Elbow '+p.cornerId+': source CP tangent construction, R='+p.radiusMm+' mm angle='+p.angleDeg+'° cutback each='+p.cutMm+' mm; k in/out/torsion='+ki+'/'+ko+'/'+kt+'; '+v.basis)
 }
 for(const e of t.edges.filter(x=>x.structural==='pipe')){const m=members.get(e.id)!;const old=sub(xyz(t.nodes.find(n=>n.id===e.to)!.pointMm),xyz(t.nodes.find(n=>n.id===e.from)!.pointMm)),next=sub(nodes.get(m.to)!.xyzM,nodes.get(m.from)!.xyzM);if(norm(next)<.001||dot(unit(old),unit(next))<1-1e-9)throw Error('Combined tangent cutbacks collapse/reverse source pipe '+e.id)}
 const supports=new Map<string,FrameSupport>(),issued=new Map<string,{direction:V3;rotation:boolean}[]>(),supportAudit:ReviewedOperatingModel['supportAudit']=[];
 for(const row of c.supports){const v=r.supports[row.id]!;basis(v.basis,row.label);if(v.condition==='unreviewed'||v.engagement==='unreviewed')throw Error('Review restraint condition and engagement '+row.label);if(!nodes.has(row.nodeId))throw Error('Restraint station removed by derived elbow; source station must be reconciled '+row.label);
  supportAudit.push({id:row.id,nodeId:row.nodeId,condition:v.condition,basis:v.basis,sourceGapMm:row.source?.gap.mm??null,sourceStiffnessNPerM:row.source?.stiffness.newtonsPerMetre??row.source?.springRate.newtonsPerMetre??null,sourceKind:row.source?.sourceKind??'WORKING EXPLICIT'});
  if(v.condition==='free'){if(v.engagement!=='inactive')throw Error('Free row must be explicitly inactive '+row.label);continue}
  if(v.engagement!=='engaged')throw Error('Active row must be explicitly engaged in linearized condition '+row.label);
  validateGuideAxisChoice(row,v);
  if(hasGuideAxisAlternatives(row)){
   const directionBasis=v.manualDirection?'independent manual direction override':v.independentGuideAxes?'independent two-axis hypothesis, not source direction':'one selected source direction alternative';
   supportAudit[supportAudit.length-1]!.directionBasis=directionBasis;
   assumptions.push(row.label+': '+directionBasis+'; '+v.basis);
  }
  const s=supports.get(row.nodeId)??{nodeId:row.nodeId,fixed:bool6(),springs:num6(),basis:'',directional:[]},prior=issued.get(row.nodeId)??[];
  const spring=v.condition==='spring'?val(v.stiffness,'Reviewed linear spring stiffness'):0;
  const dirs:{direction:V3;rotation:boolean;global?:number}[]=row.anchor?v.axes.map(i=>{if(!Number.isInteger(i)||i<0||i>5)throw Error('Invalid global DOF');return {direction:globalAxes[i%3]!,rotation:i>=3,global:i}}):v.manualDirection? [{direction:manualVector(v.manualDirection),rotation:false}]:v.axes.map(i=>{if(!Number.isInteger(i)||i<0||i>=row.directions.length)throw Error('Invalid source axis selection');return {direction:unit(row.directions[i]!),rotation:false}});
  if(!dirs.length)throw Error('Select actual restraint directions '+row.label);if(v.condition==='spring'&&dirs.some(d=>d.rotation!==dirs[0]!.rotation))throw Error('Do not mix translational and rotational spring units in one row');
  for(const d of dirs){if(prior.some(p=>p.rotation===d.rotation&&Math.abs(dot(p.direction,d.direction))>1-1e-10))throw Error('Conflicting or duplicate constrained/spring axis at '+row.nodeId+'; do not double-count support rows');prior.push(d);if(d.global!==undefined){if(v.condition==='fixed')s.fixed[d.global]=true;else s.springs[d.global]=spring}else{const entry:DirectionalRestraint={direction:d.direction,condition:v.condition==='fixed'?'fixed':'spring',...(v.condition==='spring'?{stiffnessNPerM:spring}:{}),basis:v.basis};(s.directional??=[]).push(entry)}}s.basis+=(s.basis?' | ':'')+row.label+': '+v.condition+' explicitly engaged; '+v.basis;supports.set(row.nodeId,s);issued.set(row.nodeId,prior)
 }
 if(!supports.size)throw Error('No active reviewed linear restraints');
 assumptions.push('Every source support row individually reviewed; inactive rows impose no restraint. Gaps do not establish contact; springs use reviewed stiffness. No nonlinear equilibrium/contact calculation.');
 const scenario:SpatialScenario={schema:'CFDEI-spatial-reviewed-frame-modal/1',sourceDigest:r.sourceDigest,caseId:r.caseId,nodes:[...nodes.values()],members:[...members.values()],supports:[...supports.values()],reviewed:r.reviewed,meshLevels:[1,2,4],modeCount:3,assumptions};validateReviewedSpatialScenario({...scenario,reviewed:true});return {scenario,catalog:c,arcPreviews,review:structuredClone(r),supportAudit}
}
