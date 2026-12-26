// Source-linked projected engineering graph. Source UXML, geometry and reviewed
// analysis drafts remain separate. This adapter establishes geometric route
// lengths, never a flow direction, acoustic equivalence, fluid phase or source.
import {rec,str,distance,dot,sub,type GeometryDraft,type PointMm} from '../engineering/uxml/model.ts';
import {buildSourceSpatialTopology} from './sourceSpatialTopology.ts';
import {operatingCatalog,computeCenterlineArcForSharedNetwork} from './spatialOperatingReview.ts';
import {NETWORK_LIMITS,readNetworkDocument,type NetworkDocument,type SourceRef} from './networkDocument.ts';
import {bindingSha256,canonicalBinding} from './sourceBindingDigest.ts';
export type BoundEndpoint={id:string;source:SourceRef;pointMm:PointMm;stationMm:number};
export type SharedFivSourceBinding={schema:'CFDEI-shared-fiv-source/1';sourceSha256:string;sourceFile:string;sourceRevision:number;geometryId:string;geometrySha256:string;repairSha256:string;projectionSha256:string;documentId:string;scope:'full shared topology';groupSha256:string;edgeId:string;componentId:string;segmentId:string;line:string;material:string;odM:string;wallM:string;lengthM:number;endpoints:[BoundEndpoint,BoundEndpoint];sourceRef:SourceRef;bindingSha256:string};
// Reaches are issued only by the physical adapter, never by JSON draft restoration.
// The WeakMap stores a detached immutable snapshot, so equal ID/length, copied
// reaches, or altered nominal dimensions alone cannot confer source authority.
const issuedFivBindings=new WeakMap<SharedReach,SharedFivSourceBinding>();
// Undirected physical graph membership and source locators must still match
// the full adopted projection. A changed group/coverage is not a source subset
// unless a fresh trusted source adapter has explicitly produced it.
export function sharedFivProjectionHash(graph:Pick<NetworkDocument,'nodes'|'edges'|'attachments'>):string{
 const strip=(source:SourceRef|undefined)=>source?{sha256:source.sha256,locator:source.locator,revision:source.revision.replace(/; binding SHA256 [a-f0-9]{64}$/,'')}:null;
 const order=<T extends {id:string}>(a:T[])=>a.sort((x,y)=>x.id<y.id?-1:x.id>y.id?1:0);
 return bindingSha256(canonicalBinding({nodes:order(graph.nodes.map(n=>({id:n.id,source:n.source}))),edges:order(graph.edges.map(e=>({id:e.id,endpoints:[e.from,e.to].sort(),lengthM:e.lengthM,source:strip(e.source)}))),attachments:order(graph.attachments.map(a=>({...a})))}));
}
const deepFreeze=<T>(x:T):T=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(deepFreeze);Object.freeze(x)}return x};
export function sharedFivSourceBinding(reach:SharedReach|undefined):SharedFivSourceBinding|undefined{return reach?issuedFivBindings.get(reach):undefined}
export type SharedReach={id:string;componentId:string;kind:string;line:string;material:string;odM:string;wallM:string;lengthM:number|null;basis:string};
export type SharedGraph={graph:NetworkDocument;reaches:SharedReach[];note:string;groups:number;sourceDigest:string;geometrySha256:string};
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
 // Geometry content is independent of SVG projection. Include actual 3D
 // endpoints, source ports/segments, sections, material and repairs. Source
 // SHA alone is insufficient when an in-memory draft has been repaired.
 const repairSha256=bindingSha256(canonicalBinding({changes:g.changes,repairs:t.repairs,exportLocks:g.exportLocks}));
 const geometrySha256=bindingSha256(canonicalBinding({source:g.source,geometryId:g.id,revision:g.revision,axes:g.axes,repairSha256,
  anchors:g.anchors.map(a=>({id:a.id,componentId:a.componentId,role:a.role,pointMm:a.pointMm})),ports:g.ports.map(p=>({id:p.id,componentId:p.componentId,anchorId:p.anchorId,role:p.role,connectsTo:p.connectsTo})),
  segments:g.segments.map(s=>({id:s.id,componentId:s.componentId,kind:s.kind,startAnchorId:s.startAnchorId,endAnchorId:s.endAnchorId,startMm:s.startMm,endMm:s.endMm,lengthMm:s.lengthMm,section:s.section,straightEligible:s.straightEligible})),
  components:g.components.map(c=>({id:c.id,kind:c.kind,section:c.section,branchSection:c.branchSection,arc:c.arc,material:str(rec(c.raw.rawAttributes).MATERIAL),geometryStatus:c.geometryStatus})),
  supportStations:g.supports.map(s=>({id:s.id,componentId:s.componentId,pointMm:s.pointMm,acceptedHost:s.acceptedHost})),projectedNodes:ordered,projectedReaches:ws,groups:t.groups,groupScope:t.groupScope}));
 // SourceRef's existing string revision field carries the original numeric
 // revision plus the binding fingerprint. Keep schema/worker graph parser
 // unchanged, and retain the original actual revision separately in receipt.
 const boundRef=(base:SourceRef,digest:string):SourceRef=>({...base,revision:base.revision+'; binding SHA256 '+digest});
 const nodeRefs=new Map(ordered.map(([key,n])=>[key,boundRef(ref('Anchor '+n.source),bindingSha256(canonicalBinding({geometrySha256,documentId:id,key,pointMm:n.point,anchors:n.source})))]));
 const groupOf=new Map<string,string>();for(const [index,grouprows] of t.groups.entries()){const groupHash=bindingSha256(canonicalBinding({scope:'full shared topology',geometrySha256,index,group:[...grouprows].sort(),total:t.groups.length}));for(const joint of grouprows)groupOf.set(joint,groupHash)}
 const graphNodes=ordered.map(([key,n],i)=>({id:nodeId.get(key)!,kind:n.equipmentTerminal?'boundary' as const:'junction' as const,label:n.label.slice(0,200),position:positions[i]!,source:nodeRefs.get(key)}));
 const projectionSha256=sharedFivProjectionHash({nodes:graphNodes,edges:ws.map((e,i)=>({id:reaches[i]!.id,label:e.componentId,from:nodeId.get(e.from)!,to:nodeId.get(e.to)!,lengthM:reaches[i]!.lengthM,source:ref('Component '+e.componentId+'; '+e.segmentId)})),attachments:[]});
 const graphEdges=ws.map((e,i)=>{
  const r=reaches[i]!,sourceRef=ref('Component '+e.componentId+'; '+e.segmentId),from=nodeId.get(e.from)!,to=nodeId.get(e.to)!;
  let source=sourceRef;
  if(e.kind==='PIPE_AXIS'&&r.lengthM!==null){
   const segment=g.segments.find(s=>s.id===e.segmentId&&s.componentId===e.componentId),original=t.edges.find(a=>a.id===e.id),groupSha256=original?groupOf.get(original.from):undefined;
   if(!segment?.endMm||!segment.straightEligible||!segment.lengthMm||!groupSha256)fail('Missing immutable source segment or connected group '+e.componentId);
   const vector=sub(segment!.endMm!,segment!.startMm),length=distance(segment!.startMm,segment!.endMm!),station=(p:PointMm)=>dot(sub(p,segment!.startMm),vector)/length;
   const endpoints=[e.from,e.to].map(k=>{const pointMm=nodes.get(k)!.point,stationMm=station(pointMm),fraction=stationMm/length,projected={x:segment!.startMm.x+vector.x*fraction,y:segment!.startMm.y+vector.y*fraction,z:segment!.startMm.z+vector.z*fraction};
    if(!Number.isFinite(stationMm)||stationMm< -1e-5||stationMm>length+1e-5||distance(pointMm,projected)>1e-5)fail('Source reach station outside exact straight segment '+e.componentId);
    return {id:nodeId.get(k)!,source:nodeRefs.get(k)!,pointMm:{...pointMm},stationMm}}) as [BoundEndpoint,BoundEndpoint];
   // Nominal source station interval is not an engaged support span.
   const base={schema:'CFDEI-shared-fiv-source/1' as const,sourceSha256:g.source.sha256,sourceFile:g.source.fileName,sourceRevision:g.revision,geometryId:g.id,geometrySha256,repairSha256,projectionSha256,documentId:id,scope:'full shared topology' as const,groupSha256:groupSha256!,edgeId:r.id,componentId:e.componentId,segmentId:e.segmentId,line:r.line,material:r.material,odM:r.odM,wallM:r.wallM,lengthM:r.lengthM,endpoints,sourceRef};
   const digest=bindingSha256(canonicalBinding(base));source=boundRef(sourceRef,digest);
   issuedFivBindings.set(r,deepFreeze({...base,sourceRef:source,bindingSha256:digest}));
  }
  Object.freeze(r);
  return {id:r.id,label:(e.componentId+' · '+e.kind).slice(0,200),from,to,lengthM:r.lengthM,source};
 });
 const graph=readNetworkDocument({schema:'CFDEI-network-document/1',documentId:id,engineeringRevision:0,presentationRevision:0,nodes:graphNodes,edges:graphEdges,attachments:[]});
 const cornerWarn=cornerSupportsSkipped.length?` ${cornerSupportsSkipped.length} support(s) sitting at visual elbow CP (${cornerSupportsSkipped.join(', ')}) omitted from acoustic nodes; relocate off CP for structural 3D review.`:'';
 return {graph,reaches,note:`Full shared source topology: ${graph.nodes.length} nodes, ${graph.edges.length} reaches, ${t.groups.length} group(s), ${elbows.length} source tangent bends; ${reaches.filter(x=>x.lengthM===null).length} unresolved acoustic length(s).${cornerWarn} Exact source geometry with candidate drawing orientation only; ${separated} close drawing handles separated in presentation. No hydraulic direction, source, assessment, pressure, flow, phase or acoustic fitting equivalence inferred.`,groups:t.groups.length,sourceDigest:g.source.sha256,geometrySha256}
}
