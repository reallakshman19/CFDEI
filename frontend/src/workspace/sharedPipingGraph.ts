// Source-linked projected engineering graph. Source UXML, geometry and reviewed
// analysis drafts remain separate. This adapter establishes geometric route
// lengths, never a flow direction, acoustic equivalence, fluid phase or source.
import {rec,str,distance,type GeometryDraft,type PointMm} from '../engineering/uxml/model.ts';
import {buildSourceSpatialTopology} from './sourceSpatialTopology.ts';
import {operatingCatalog,computeCenterlineArcForSharedNetwork} from './spatialOperatingReview.ts';
import {NETWORK_LIMITS,readNetworkDocument,type NetworkDocument,type SourceRef} from './networkDocument.ts';
export type SharedReach={id:string;componentId:string;kind:string;line:string;material:string;odM:string;wallM:string;lengthM:number|null;basis:string};
export type SharedGraph={graph:NetworkDocument;reaches:SharedReach[];note:string;groups:number;sourceDigest:string};
const fail=(s:string):never=>{throw Error(s)};
export function fullSharedPipingGraph(g:GeometryDraft,id:string):SharedGraph{
 const t=buildSourceSpatialTopology(g),blocking=t.issues.filter(x=>!x.startsWith('Visual-corner elbow at ')&&!x.startsWith('Geometry-only specialty fitting '));if(blocking.length)fail('Full topology unresolved: '+blocking.slice(0,3).join('; ')+'; inspect source first or explicitly use straight subset');
 if(!t.edges.length)fail('No exact physical source topology');
 const nodes=new Map(t.nodes.map(n=>[n.id,{point:n.pointMm,label:n.label,source:n.anchors.join(' | '),equipmentTerminal:n.equipmentTerminal}]));
 type Reach={id:string;from:string;to:string;componentId:string;kind:string;line:string;segmentId:string;lengthMm:number|null;sectionMm?:{odMm:number;wallMm:number};basis:string};
 const comp=new Map(g.components.map(x=>[x.id,x])),ws=t.edges.map(e=>({...e,basis:e.sourceBasis,lengthMm:e.kind==='OUTLET_HOST_OFFSET'?null:e.lengthMm})) as Reach[];
 const xyzMm=(p:{x:number;y:number;z:number})=>({x:p.x*1000,y:p.y*1000,z:p.z*1000});
 const elbows=operatingCatalog(g,t).elbows;
 const cornerSupportsSkipped:string[]=[];
 for(const row of elbows){
  if(row.nativeArc)continue;
  if(row.radiusMm===null||row.angleDeg===null)fail('Full source geometry requires explicit radius and angle for '+row.id);
  const arc=computeCenterlineArcForSharedNetwork(t,row);
  if(arc.cornerSupportIds?.length)cornerSupportsSkipped.push(...arc.cornerSupportIds);
  const a=ws.find(e=>e.id===arc.memberA),b=ws.find(e=>e.id===arc.memberB);if(!a||!b)throw Error('Missing tangent source pipes '+row.id);
  const start=xyzMm(arc.startM),end=xyzMm(arc.endM);nodes.delete(arc.cornerId);nodes.set(arc.startId,{point:start,label:row.id+' · tangent A',source:row.id+':EP1',equipmentTerminal:undefined});nodes.set(arc.endId,{point:end,label:row.id+' · tangent B',source:row.id+':EP2',equipmentTerminal:undefined});
  if(a.from===arc.cornerId)a.from=arc.startId;else a.to=arc.startId;if(b.from===arc.cornerId)b.from=arc.endId;else b.to=arc.endId;
  const f=a.to===arc.startId?arc.startId:arc.endId,q=f===arc.startId?arc.endId:arc.startId;
  ws.push({id:'ARC:'+row.id,from:f,to:q,componentId:row.id,segmentId:row.id+':ARC',kind:'ELBOW_ARC',line:a.line,lengthMm:arc.arcLengthMm,sectionMm:a.sectionMm,basis:'Exact reviewed source radius/angle tangent centreline; no acoustic bend factor inferred'});
 }
 for(const e of ws.filter(e=>e.kind==='PIPE_AXIS')){
   const a=nodes.get(e.from),b=nodes.get(e.to);if(!a||!b)throw Error('Missing source reach endpoint');
   const old=t.edges.find(x=>x.id===e.id)!,u=t.nodes.find(n=>n.id===old.from)!.pointMm,v=t.nodes.find(n=>n.id===old.to)!.pointMm,dx={x:v.x-u.x,y:v.y-u.y,z:v.z-u.z},dy={x:b.point.x-a.point.x,y:b.point.y-a.point.y,z:b.point.z-a.point.z};
   if(dx.x*dy.x+dx.y*dy.y+dx.z*dy.z<=0||distance(a.point,b.point)<.002)fail('Source tangent cutback collapses or reverses '+e.componentId);
   e.lengthMm=distance(a.point,b.point);
 }
 if(nodes.size>NETWORK_LIMITS.nodes||ws.length>NETWORK_LIMITS.edges)fail('Full source topology exceeds bounded network editor; use an explicitly smaller model, no silent subset');
 const ordered=[...nodes],proj=(p:PointMm)=>({x:(p.x-p.y)*.70710678,y:(p.x+p.y)*.40824829-p.z*.81649658}),points=ordered.map(([,n])=>proj(n.point)),minX=Math.min(...points.map(p=>p.x)),maxX=Math.max(...points.map(p=>p.x)),minY=Math.min(...points.map(p=>p.y)),maxY=Math.max(...points.map(p=>p.y)),factor=Math.min(620/Math.max(maxX-minX,1),280/Math.max(maxY-minY,1)),nodeId=new Map(ordered.map(([key],i)=>[key,'U-N-'+(i+1)])),ref=(locator:string):SourceRef=>({sha256:g.source.sha256,locator:locator.slice(0,200),revision:String(g.revision)});
 const reaches:SharedReach[]=ws.map((e,i)=>{
  const c=comp.get(e.componentId),a=rec(c?.raw.rawAttributes),role=e.segmentId.endsWith(':BP')||e.segmentId.endsWith(':BP2'),s=e.sectionMm??(e.kind==='TEE_LEG'||e.kind==='CROSS_LEG'?(role?c?.branchSection??c?.section:c?.section):e.kind==='ELBOW_ARC'?c?.section:undefined);
  const section=s;
  const known=section&&section.odMm>2*section.wallMm&&section.wallMm>0,closed=['CAP_AXIS','BLIND_FLANGE_AXIS'].includes(e.kind);
  const lengthM=closed||e.lengthMm===null?null:e.lengthMm/1000;
  return {id:'U-E-'+(i+1),componentId:e.componentId,kind:e.kind,line:e.line,material:str(a.MATERIAL),odM:known?String(section!.odMm/1000):'',wallM:known?String(section!.wallMm/1000):'',lengthM,basis:(e.basis+'; '+(known?'source nominal section candidate':'actual acoustic/flow section not supplied')+'; flow direction unresolved; '+(closed?'closed terminal, not a through-flow path':'no acoustic fitting equivalence inferred')).slice(0,500)}
 });
 const positions=points.map(p=>({x:70+(p.x-minX)*factor,y:60+(p.y-minY)*factor})),unseen=new Set(positions.map((_,i)=>i));let separated=0;
 while(unseen.size){const first=[...unseen][0]!,cluster=[first];unseen.delete(first);for(let i=0;i<cluster.length;i++){const a=positions[cluster[i]!]!;for(const j of [...unseen]){const b=positions[j]!;if(Math.hypot(a.x-b.x,a.y-b.y)<28){cluster.push(j);unseen.delete(j)}}}if(cluster.length>1){const cx=cluster.reduce((s,i)=>s+positions[i]!.x,0)/cluster.length,cy=cluster.reduce((s,i)=>s+positions[i]!.y,0)/cluster.length,r=Math.max(22,cluster.length*8);cluster.sort((a,b)=>Math.atan2(positions[a]!.y-cy,positions[a]!.x-cx)-Math.atan2(positions[b]!.y-cy,positions[b]!.x-cx)||a-b).forEach((k,i)=>{positions[k]={x:cx+r*Math.cos(2*Math.PI*i/cluster.length),y:cy+r*Math.sin(2*Math.PI*i/cluster.length)}});separated+=cluster.length}}
 const graph=readNetworkDocument({schema:'CFDEI-network-document/1',documentId:id,engineeringRevision:0,presentationRevision:0,nodes:ordered.map(([key,n],i)=>({id:nodeId.get(key),kind:n.equipmentTerminal?'boundary':'junction',label:n.label.slice(0,200),position:positions[i],source:ref('Anchor '+n.source)})),edges:ws.map((e,i)=>({id:reaches[i]!.id,label:(e.componentId+' · '+e.kind).slice(0,200),from:nodeId.get(e.from),to:nodeId.get(e.to),lengthM:reaches[i]!.lengthM,source:ref('Component '+e.componentId+'; '+e.segmentId)})),attachments:[]});
 const cornerWarn=cornerSupportsSkipped.length?` ${cornerSupportsSkipped.length} support(s) sitting at visual elbow CP (${cornerSupportsSkipped.join(', ')}) omitted from acoustic nodes; relocate off CP for structural 3D review.`:'';
 return {graph,reaches,note:`Full shared source topology: ${graph.nodes.length} nodes, ${graph.edges.length} reaches, ${t.groups.length} group(s), ${elbows.length} source tangent bends; ${reaches.filter(x=>x.lengthM===null).length} unresolved acoustic length(s).${cornerWarn} Exact source geometry with candidate drawing orientation only; ${separated} close drawing handles separated in presentation. No hydraulic direction, source, assessment, pressure, flow, phase or acoustic fitting equivalence inferred.`,groups:t.groups.length,sourceDigest:g.source.sha256}
}
