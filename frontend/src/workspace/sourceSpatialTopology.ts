// Geometry/topology evidence only: full source fitting connectivity, no solver
// equivalence implied. The working repair changes a derived graph, never UXML.
import {rec,str,finite,norm,sub,plus,scale,type GeometryDraft,type PointMm,type Segment,type Component} from '../engineering/uxml/model.ts';
import {mapSourceSupports,type SourceSupportRow} from '../engineering/geometry/supportMapping.ts';
export type EquipmentTerminalInfo={equipmentId:string;equipmentType:string;tag:string;nozzleTags:string[]};
export type SpatialNode={id:string;pointMm:PointMm;anchors:string[];label:string;kind:'joint'|'station';sourceSupports:SourceSupportRow[];corners:string[];protectedSource?:string[];equipmentTerminal?:EquipmentTerminalInfo};
export type SpatialEdge={id:string;from:string;to:string;componentId:string;segmentId:string;kind:string;lengthMm:number;line:string;sourceLineKey?:string;sourceBasis:string;structural:'pipe'|'fitting-review'|'outlet-offset-review'|'arc-review';arcPoints?:PointMm[];sectionMm?:{odMm:number;wallMm:number}};
export type SpatialRepair={from:string;to:string;distanceMm:number;originalFrom:PointMm;originalTo:PointMm;reason:string;affected:{edgeId:string;oldLengthMm:number;newLengthMm:number}[]};
// Only explicit, complete issue ownership permits excluding an issue from a group.
// Missing/unknown ownership is global and deliberately retained.
export type SpatialIssueOwner={message:string;nodeIds:string[];componentIds:string[]};
export type SpatialGroupScope={selectedIndex:number;totalGroups:number;excludedNodeIds:string[];excludedComponentIds:string[];excludedIssues:string[]};
export type SpatialTopology={schema:'CFDEI-source-spatial-topology/1';sourceSha256:string;sourceRevision:number;sourceFile:string;nodes:SpatialNode[];edges:SpatialEdge[];issues:string[];issueOwners?:SpatialIssueOwner[];groupScope?:SpatialGroupScope;sourceLinks:number;repairs:SpatialRepair[];groups:string[][];sourceScope:'geometry-only'};
const tol=1e-5;const fail=(m:string):never=>{throw Error(m)};
const dist=(a:PointMm,b:PointMm)=>norm(sub(a,b));
export function spatialGroups(nodes:SpatialNode[],edges:SpatialEdge[]):string[][]{const by=new Map(nodes.map(n=>[n.id,[] as string[]]));for(const e of edges){by.get(e.from)?.push(e.to);by.get(e.to)?.push(e.from)}const seen=new Set<string>(),groups:string[][]=[];for(const n of nodes){if(seen.has(n.id))continue;const g:string[]=[],todo=[n.id];seen.add(n.id);while(todo.length){const x=todo.pop()!;g.push(x);for(const y of by.get(x)??[])if(!seen.has(y)){seen.add(y);todo.push(y)}}groups.push(g)}return groups}
export function scopeTopologyToGroup(t:SpatialTopology,groupIndex:number|null):SpatialTopology{
 if(groupIndex===null)return t;
 if(!Number.isInteger(groupIndex)||groupIndex<0||groupIndex>=t.groups.length)fail('Selected connected group does not exist');
 if(t.groups.length===1)return t;
 const keep=new Set(t.groups[groupIndex]!);
 const nodes=t.nodes.filter(n=>keep.has(n.id));
 const edges=t.edges.filter(e=>keep.has(e.from)&&keep.has(e.to));
 const components=(ns:SpatialNode[],es:SpatialEdge[])=>new Set([...es.map(e=>e.componentId),...ns.flatMap(n=>n.corners)]);
 const keepComps=components(nodes,edges),allComps=components(t.nodes,t.edges);
 const allNodes=new Set(t.nodes.map(n=>n.id));
 const ownership=new Map<string,SpatialIssueOwner[]>();
 for(const o of t.issueOwners??[]){const a=ownership.get(o.message)??[];a.push(o);ownership.set(o.message,a)}
 const excludedIssues:string[]=[];
 const issues=t.issues.filter(message=>{
  const owners=ownership.get(message);
  // Unknown, unrepresented, contradictory or cross-group ownership is not discarded.
  const exclude=!!owners?.length&&owners.every(o=>
   o.nodeIds.length+o.componentIds.length>0&&
   o.nodeIds.every(id=>allNodes.has(id)&&!keep.has(id))&&
   o.componentIds.every(id=>allComps.has(id)&&!keepComps.has(id)));
  if(exclude)excludedIssues.push(message);
  return !exclude;
 });
 return {...t,nodes,edges,issues,issueOwners:(t.issueOwners??[]).filter(o=>issues.includes(o.message)),groups:[t.groups[groupIndex]!],
  groupScope:{selectedIndex:groupIndex,totalGroups:t.groups.length,excludedNodeIds:t.nodes.filter(n=>!keep.has(n.id)).map(n=>n.id),
   excludedComponentIds:[...allComps].filter(id=>!keepComps.has(id)),excludedIssues}};

}
export function buildSourceSpatialTopology(g:GeometryDraft,includeCiiRigid=false):SpatialTopology{
 const anchor=new Map(g.anchors.map(a=>[a.id,a])),parent=new Map(g.anchors.map(a=>[a.id,a.id])),ports=new Map(g.ports.map(p=>[p.id,p])),comp=new Map(g.components.map(c=>[c.id,c])),segments=new Map(g.segments.map(s=>[s.id,s]));const issues:string[]=[],issueOwners:SpatialIssueOwner[]=[],nodes:SpatialNode[]=[],edges:SpatialEdge[]=[],idByRoot=new Map<string,SpatialNode>();
 // Record ownership only where all related source entities are explicitly known.
 const localIssue=(message:string,componentIds:string[],nodeIds:string[]=[])=>{issues.push(message);issueOwners.push({message,componentIds,nodeIds})};

 const find=(a:string):string=>{if(!parent.has(a))return fail('Missing source anchor '+a);let r=a;while(parent.get(r)!==r)r=parent.get(r)!;while(parent.get(a)!==a){const b=parent.get(a)!;parent.set(a,r);a=b}return r};
 let sourceLinks=0;const usedLinks=new Set<string>();for(const p of g.ports){const q=ports.get(p.connectsTo);if(!q){if(p.connectsTo&&p.connectsTo!=='ENDPOINT')issues.push('Declared connection target absent '+p.id);continue}if(q.connectsTo!==p.id){issues.push('Nonreciprocal declared port '+p.id);continue}const k=[p.id,q.id].sort().join('|');if(usedLinks.has(k))continue;usedLinks.add(k);const A=anchor.get(p.anchorId),B=anchor.get(q.anchorId);if(!A||!B){issues.push('Declared source port missing anchor '+k);continue}const gap=dist(A.pointMm,B.pointMm);if(gap>tol){issues.push('Declared source connection not coincident: '+p.anchorId+' ↔ '+q.anchorId+' gap '+gap+' mm; graphical review needed');continue}parent.set(find(A.id),find(B.id));sourceLinks++}
 const groupAnchors=new Map<string,string[]>();for(const a of g.anchors){const r=find(a.id),v=groupAnchors.get(r)??[];v.push(a.id);groupAnchors.set(r,v)}
 const portsByAnchor=new Map<string,typeof g.ports>();for(const p of g.ports){const list=portsByAnchor.get(p.anchorId)??[];list.push(p);portsByAnchor.set(p.anchorId,list)}
 const sourceProtection=(ids:string[])=>{const out:string[]=[];for(const id of ids){const a=anchor.get(id);if(!a)continue;const r=a.raw,m=rec(r.meta);if(r.sourceNodeNumber!=null||m.sourceNodeNumber!=null||Array.isArray(m.sourceNodeNumbers)&&m.sourceNodeNumbers.length>0)out.push('Explicit source node identity: '+id);if(m.sourceSupportRows||m.isoSupport||m.fittingKind||r.restraint&&r.restraint!=='FREE')out.push('Protected source anchor: '+id);for(const p of portsByAnchor.get(id)??[]){const q=ports.get(p.connectsTo);if(p.connectsTo&&p.connectsTo!=='ENDPOINT'&&(!q||!ids.includes(q.anchorId)))out.push('Unresolved declared port reference: '+p.id+' → '+p.connectsTo)}}return [...new Set(out)]};
 const newNode=(pointMm:PointMm,label:string,anchors:string[],kind:SpatialNode['kind']):SpatialNode=>{const n:SpatialNode={id:'J'+(nodes.length+1),pointMm:{...pointMm},anchors,label,kind,sourceSupports:[],corners:[],protectedSource:sourceProtection(anchors)};nodes.push(n);return n};
 const node=(anchorId:string)=>{const r=find(anchorId),known=idByRoot.get(r);if(known)return known;const a=anchor.get(r)!;const n=newNode(a.pointMm,a.role+' · '+a.componentId,(groupAnchors.get(r)??[r]).slice(),'joint');idByRoot.set(r,n);return n};
 const edge=(from:SpatialNode,to:SpatialNode,c:Component,sid:string,kind:string,basis:string,structural:SpatialEdge['structural'],arcPoints?:PointMm[],length?:number)=>{if(from.id===to.id||dist(from.pointMm,to.pointMm)<=tol){localIssue('Zero-length or collapsed source path '+sid,[c.id],[from.id,to.id]);return}const l=length??dist(from.pointMm,to.pointMm);edges.push({id:'M'+(edges.length+1),from:from.id,to:to.id,componentId:c.id,segmentId:sid,kind,lengthMm:l,line:str(c.raw.pipelineRef)||str(rec(c.raw.rawAttributes)['PIPELINE-REFERENCE']),sourceLineKey:str(c.raw.lineKey)||undefined,sourceBasis:basis,structural,...(c.kind==='PIPE'&&c.section?{sectionMm:{odMm:c.section.odMm,wallMm:c.section.wallMm}}:{}),...(arcPoints?{arcPoints}: {})})};
 const roles=(c:Component,role:string)=>{const a=c.anchorIds.map(id=>anchor.get(id)).filter(x=>x?.role===role);return a.length===1?a[0]:undefined};
 const supports=mapSourceSupports(g),stations=new Map<string,{at:number;node?:SpatialNode;support:SourceSupportRow[];outlets:Component[]}[]>();
 const addStation=(s:Segment,at:number,support?:SourceSupportRow,outlet?:Component)=>{if(!finite(s.lengthMm)||!s.endMm||at<-tol||at>s.lengthMm+tol){issues.push('Unqualified host station '+s.id);return false}const v=Math.max(0,Math.min(s.lengthMm,at)),arr=stations.get(s.id)??[];let r=arr.find(x=>Math.abs(x.at-v)<=tol);if(!r){r={at:v,support:[],outlets:[]};arr.push(r);stations.set(s.id,arr)}if(support)r.support.push(support);if(outlet)r.outlets.push(outlet);return true};
 for(const r of supports){if(!r.host){issues.push('Unresolved support '+r.rowId+': '+(r.hostReason??'host not evidenced'));continue}const s=segments.get(r.host.segmentId);if(!s||!s.straightEligible){issues.push('Support host outside explicit straight member '+r.rowId);continue}addStation(s,r.host.stationMm,r)}
 for(const c of g.components.filter(x=>x.kind==='OLET')){const d=rec(c.raw.derived),h=rec(d.engineeringOutletHost),s=segments.get(str(h.hostSegmentId)),root=anchor.get(str(h.rootAnchorId)),face=anchor.get(str(h.outletFaceAnchorId)),p=rec(h.centerlinePointMm);if(d.engineeringOutletHostStatus!=='EXPLICIT_ENGINEERING'||h.confidence!=='EXPLICIT_ENGINEERING'||h.kind!=='MIDSPAN_RADIAL_OUTLET'||!s||!s.straightEligible||!s.endMm||!finite(s.lengthMm)||!finite(h.stationMm)||!finite(h.fraction)||h.stationMm<0||h.stationMm>s.lengthMm||Math.abs(h.stationMm/s.lengthMm-h.fraction)>1e-8||h.hostComponentId!==s.componentId||h.hostStartAnchorId!==s.startAnchorId||h.hostEndAnchorId!==s.endAnchorId||h.outletComponentId!==c.id||!root||!face||root.componentId!==c.id||face.componentId!==c.id||!finite(p.x)||!finite(p.y)||!finite(p.z)){issues.push('Unqualified outlet host '+c.id);continue}const q=plus(s.startMm,scale(sub(s.endMm,s.startMm),h.stationMm/s.lengthMm));if(dist(q,{x:p.x,y:p.y,z:p.z})>tol){issues.push('Outlet host centerline mismatch '+c.id);continue}addStation(s,h.stationMm,undefined,c)}
 for(const s of g.segments.filter(s=>s.kind==='PIPE_AXIS')){const c=comp.get(s.componentId);if(!c||c.kind!=='PIPE'||!s.straightEligible||!s.endMm||!finite(s.lengthMm)||s.lengthMm<=0){issues.push('Unresolved source pipe '+s.id);continue}const first=node(s.startAnchorId),last=node(s.endAnchorId);const st=(stations.get(s.id)??[]).sort((a,b)=>a.at-b.at);let prior=first;for(const r of st){let n:SpatialNode;if(r.at<=tol)n=first;else if(s.lengthMm-r.at<=tol)n=last;else n=newNode(plus(s.startMm,scale(sub(s.endMm,s.startMm),r.at/s.lengthMm)),'Source station '+r.at+' mm · '+s.id,[],'station');r.node=n;n.sourceSupports.push(...r.support);if(n.id!==prior.id){edge(prior,n,c,s.id,'PIPE_AXIS','Exact source pipe axis split at reviewed source station geometry','pipe');prior=n}}if(prior.id!==last.id)edge(prior,last,c,s.id,'PIPE_AXIS','Exact source pipe axis endpoint geometry','pipe');for(const r of st)for(const o of r.outlets){const h=rec(rec(o.raw.derived).engineeringOutletHost),root=node(str(h.rootAnchorId));edge(r.node!,root,o,str(h.hostSegmentId),'OUTLET_HOST_OFFSET','Source explicit midspan radial outlet host station; rigid/flexible interpretation NOT reviewed','outlet-offset-review')}}
 for(const c of g.components.filter(c=>c.kind==='TEE')){const cp=roles(c,'CP'),ends=['EP1','EP2','BP'].map(r=>roles(c,r));if(!cp||ends.some(x=>!x)){issues.push('Tee source port roles unresolved '+c.id);continue}const mid=node(cp.id);for(const [i,a] of ends.entries())edge(mid,node(a!.id),c,c.id+':'+['EP1','EP2','BP'][i],'TEE_LEG','Explicit tee centre and source port; stiffness/mass requires review','fitting-review')}
 for(const c of g.components.filter(c=>c.kind==='CROSS')){const cp=roles(c,'CP'),ends=['EP1','EP2','BP','BP2'].map(r=>roles(c,r));if(!cp||ends.some(x=>!x)){issues.push('Cross source port roles unresolved '+c.id);continue}const mid=node(cp.id);for(const [i,a] of ends.entries())edge(mid,node(a!.id),c,c.id+':'+['EP1','EP2','BP','BP2'][i],'CROSS_LEG','Explicit cross centre and source port; stiffness/SIF requires review','fitting-review')}
 for(const c of g.components.filter(c=>c.kind==='NOZZLE')){
  const ep1=roles(c,'EP1'),ep2=roles(c,'EP2');if(!ep1||!ep2){issues.push('Nozzle source port roles unresolved '+c.id);continue}
  const nFrom=node(ep1.id),nTo=node(ep2.id);edge(nFrom,nTo,c,c.id+':SEG','NOZZLE_AXIS','Explicit equipment nozzle boundary connection; nozzle stiffness requires review','fitting-review');
  const nm=rec(rec(c.raw.derived).nozzleMeta),eqComp=comp.get(str(nm.equipmentId)),em=rec(rec(eqComp?.raw.derived).equipmentMeta);
  const eqId=str(nm.equipmentId)||eqComp?.id||'EQUIPMENT',eqTag=str(em.tag)||eqId,eqType=str(em.equipmentType)||'VESSEL',nozzleTag=str(nm.nozzleTag)||c.id;
  if(!nTo.equipmentTerminal)nTo.equipmentTerminal={equipmentId:eqId,equipmentType:eqType,tag:eqTag,nozzleTags:[nozzleTag]};
  else if(!nTo.equipmentTerminal.nozzleTags.includes(nozzleTag))nTo.equipmentTerminal.nozzleTags.push(nozzleTag);
  nTo.label=`${eqType} ${eqTag} (${nTo.equipmentTerminal.nozzleTags.join(', ')})`;
 }
 // Source-described CII rigid elements are physical connectivity witnesses, not pipe.
 // Explicit review only; no stiffness, mass, contact, or pipe conversion is inferred.
 const recoveredRigid=new Set<string>();
 if(includeCiiRigid)for(const s of g.segments.filter(s=>s.kind==='RIGID_AXIS')){
  const c=comp.get(s.componentId),a=anchor.get(s.startAnchorId),b=anchor.get(s.endAnchorId);
  if(!c||c.kind!=='UNKNOWN'||rec(c.raw.rawAttributes)['CII-ELEMENT-TYPE']!=='RIGID'||!a||!b||
   a.componentId!==c.id||b.componentId!==c.id||a.role!=='EP1'||b.role!=='EP2'||
   a.raw.confidence!=='EXACT_SOURCE'||b.raw.confidence!=='EXACT_SOURCE'||dist(a.pointMm,b.pointMm)<=tol)continue;
  const first=node(a.id),last=node(b.id);
  if(first.id===last.id)continue;
  edge(first,last,c,s.id,'RIGID_AXIS','Explicit CII RIGID_AXIS endpoints, geometry-only; no structural equivalence adopted','fitting-review');
  recoveredRigid.add(c.id);
  localIssue('Geometry-only CII rigid member '+c.id+'; structural mass/stiffness and boundary still unqualified',[c.id],[first.id,last.id]);
  // Retain unresolved support row at an exact declared rigid endpoint for visual review,
  // without granting a qualified straight-pipe host or a boundary condition.
  for(const r of supports.filter(r=>!r.host)){
   const sr=g.supports.find(x=>x.id===r.supportId);
   const cs=sr?.hostCandidates.filter(h=>h.confidence==='EXPLICIT_ENGINEERING')??[];
   if(cs.length!==1||cs[0].segmentId!==s.id||cs[0].componentId!==c.id)continue;
   const candidate=cs[0],len=dist(a.pointMm,b.pointMm);
   if(candidate.stationMm===0&&dist(r.pointMm,a.pointMm)<=tol)first.sourceSupports.push(r);
   else if(candidate.stationMm!==null&&Math.abs(candidate.stationMm-len)<=tol&&dist(r.pointMm,b.pointMm)<=tol)last.sourceSupports.push(r);
  }
 }
 const specialtyKinds=new Set(['CAP','BLIND_FLANGE','ECCENTRIC_REDUCER','COUPLING','UNION','STRAINER','ORIFICE','EXPANSION_JOINT','INSTRUMENT','LINE_BLANK','CROSS']);
 const fittingKinds=new Set(['REDUCER_AXIS','FLANGE_AXIS','GASKET_AXIS','VALVE_AXIS','OLET_BRANCH',...[...specialtyKinds].filter(k=>k!=='CROSS').map(k=>k+'_AXIS')]);for(const s of g.segments.filter(s=>fittingKinds.has(s.kind))){const c=comp.get(s.componentId);if(!c||!s.endAnchorId||!anchor.has(s.startAnchorId)||!anchor.has(s.endAnchorId)){issues.push('Fitting path unresolved '+s.id);continue}edge(node(s.startAnchorId),node(s.endAnchorId),c,s.id,s.kind,'Explicit source fitting endpoint geometry; stiffness/mass requires review','fitting-review')}
 for(const c of g.components.filter(c=>c.kind==='ELBOW')){const cp=roles(c,'CP');if(c.arc){const st=roles(c,'EP1'),en=roles(c,'EP2');if(!st||!en){issues.push('Arc port roles unresolved '+c.id);continue}edge(node(st.id),node(en.id),c,c.id+':ARC','ELBOW_ARC','Qualified centerline arc; structural elbow flexibility not inferred','arc-review',c.pathsMm[0],c.arc.lengthMm);continue}const match=cp?nodes.filter(n=>dist(n.pointMm,cp.pointMm)<=tol&&edges.filter(e=>e.kind==='PIPE_AXIS'&&(e.from===n.id||e.to===n.id)).length===2):[];if(match.length===1){match[0].corners.push(c.id);localIssue('Visual-corner elbow at '+match[0].id+'; source pipes connect at CP. No physical arc or flexibility qualification '+c.id,[c.id],[match[0].id])}else issues.push('Unresolved visual elbow source joint '+c.id)}
 const representedComponents=new Set(edges.map(e=>e.componentId));const supported=new Set(['PIPE','TEE','REDUCER','FLANGE','GASKET','VALVE','OLET','ELBOW','SUPPORT','EQUIPMENT','NOZZLE',...specialtyKinds]);for(const c of g.components){if(specialtyKinds.has(c.kind))localIssue('Geometry-only specialty fitting '+c.kind+' '+c.id+'; full-network modal stiffness not qualified',[c.id]);if(!supported.has(c.kind)&&!recoveredRigid.has(c.id)&&c.geometryStatus!=='support')issues.push('Unsupported source component '+c.kind+' '+c.id);if((['PIPE','TEE','REDUCER','FLANGE','GASKET','VALVE','OLET','NOZZLE'].includes(c.kind)||specialtyKinds.has(c.kind))&&!representedComponents.has(c.id))issues.push('No represented source member for '+c.id)}
 const attached=new Set(edges.flatMap(e=>[e.from,e.to])),active=nodes.filter(n=>attached.has(n.id));const groups=spatialGroups(active,edges);return {schema:'CFDEI-source-spatial-topology/1',sourceSha256:g.source.sha256,sourceRevision:g.revision,sourceFile:g.source.fileName,nodes:active,edges,issues:[...new Set(issues)],issueOwners,sourceLinks,repairs:[],groups,sourceScope:'geometry-only'};
}
export function terminalNodes(g:SpatialTopology){const count=new Map(g.nodes.map(n=>[n.id,0]));for(const e of g.edges){count.set(e.from,(count.get(e.from)??0)+1);count.set(e.to,(count.get(e.to)??0)+1)}return g.nodes.filter(n=>count.get(n.id)===1)}
export const TOPOFIX_MAX_MM=7;
export type TopoFixCandidate={id:string;from:string;to:string;gapMm:number;groupA:number;groupB:number;lineA:string;lineB:string;memberA:string;memberB:string;lengthDeltaMm:number;operation:'EXTEND'|'TRIM'|'NONE';status:'ELIGIBLE'|'BLOCKED';reason:string};
export type TopoFixScan={schema:'CFDEI-topofix-scan/1';toleranceMm:number;groups:number;terminalCount:number;candidates:TopoFixCandidate[];protectedTerminals:number;duplicateGeometry:{members:string[];reason:string}[];sourceIssues:string[];limitations:string[]};
const pairId=(a:string,b:string)=>[a,b].sort().join('|');
const cos=(a:PointMm,b:PointMm)=>{const l=norm(a)*norm(b);return l?(a.x*b.x+a.y*b.y+a.z*b.z)/l:0};
function topologyIndex(g:SpatialTopology){const nodes=new Map(g.nodes.map(x=>[x.id,x])),incident=new Map(g.nodes.map(x=>[x.id,[] as SpatialEdge[]])),groups=new Map(g.groups.flatMap((row,i)=>row.map(id=>[id,i])));for(const e of g.edges){incident.get(e.from)?.push(e);incident.get(e.to)?.push(e)}return {nodes,incident,groups}}
type TopologyIndex=ReturnType<typeof topologyIndex>;
function structuralBlock(ix:TopologyIndex,a:SpatialNode,b:SpatialNode,gap:number):string|null{
 const es=ix.incident.get(a.id),fs=ix.incident.get(b.id),e=es?.[0],f=fs?.[0];if(es?.length!==1||fs?.length!==1||!e||!f)return 'Not two terminal pipe ends';
 if(a.sourceSupports.length||b.sourceSupports.length||a.corners.length||b.corners.length||a.protectedSource?.length||b.protectedSource?.length)return 'Protected support, fitting, corner or declared source identity; resolve in source';
 if(e.structural!=='pipe'||f.structural!=='pipe'||e.arcPoints||f.arcPoints)return 'Only opposing straight pipe ends can be joined; fitting geometry preserved';
 if(!e.line||!f.line||e.line!==f.line||Boolean(e.sourceLineKey||f.sourceLineKey)&&e.sourceLineKey!==f.sourceLineKey)return 'Different or unknown source lines; no inferred branch connection';
 if(!e.sectionMm||!f.sectionMm||Math.abs(e.sectionMm.odMm-f.sectionMm.odMm)>tol||Math.abs(e.sectionMm.wallMm-f.sectionMm.wallMm)>tol)return 'Different or missing source section; fitting/transition review required';
 if(gap<=tol)return 'Coincident independent ends without a reciprocal source link; source identity review required';
 const farA=ix.nodes.get(e.from===a.id?e.to:e.from)!,farB=ix.nodes.get(f.from===b.id?f.to:f.from)!;
 const va=sub(farA.pointMm,a.pointMm),vb=sub(farB.pointMm,b.pointMm),d=sub(a.pointMm,b.pointMm);
 if(cos(va,vb)>-1+1e-10)return 'Ends are not opposing collinear straight pipe axes';
 if(cos(d,vb)**2<1-1e-10||cos(d,va)**2<1-1e-10)return 'Gap is transverse to pipe axis; no direction change allowed';
 if(dist(farB.pointMm,a.pointMm)<=.002||cos(sub(farB.pointMm,a.pointMm),vb)<1-1e-10)return 'Repair would collapse, reverse or turn the movable pipe';
 return null;
}
export function scanSpatialTopoFix(g:SpatialTopology,toleranceMm=TOPOFIX_MAX_MM):TopoFixScan{
 if(!finite(toleranceMm)||toleranceMm<0||toleranceMm>TOPOFIX_MAX_MM)fail('Use explicit tolerance 0 to 7 mm');
 const ix=topologyIndex(g),terms=g.nodes.filter(n=>ix.incident.get(n.id)?.length===1),cells=new Map<string,SpatialNode[]>(),pairs:{a:SpatialNode;b:SpatialNode;gap:number}[]=[],key=(x:number,y:number,z:number)=>[x,y,z].join(','),cell=(p:PointMm)=>[Math.floor(p.x/TOPOFIX_MAX_MM),Math.floor(p.y/TOPOFIX_MAX_MM),Math.floor(p.z/TOPOFIX_MAX_MM)];
 for(const a of terms){const [x,y,z]=cell(a.pointMm) as [number,number,number];for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(let k=-1;k<=1;k++)for(const b of cells.get(key(x+i,y+j,z+k))??[]){if(ix.groups.get(a.id)===ix.groups.get(b.id))continue;const gap=dist(a.pointMm,b.pointMm);if(gap<=TOPOFIX_MAX_MM+tol){pairs.push({a:b,b:a,gap});if(pairs.length>5000)fail('More than 5,000 nearby pairs; inspect source topology before repair')}}const bucket=key(x,y,z),v=cells.get(bucket)??[];v.push(a);cells.set(bucket,v)}
 const ranked=new Map<string,typeof pairs>();for(const p of pairs)for(const n of [p.a,p.b]){const list=ranked.get(n.id)??[];list.push(p);ranked.set(n.id,list)}for(const v of ranked.values())v.sort((x,y)=>x.gap-y.gap);
 const mutual=(p:typeof pairs[number])=>[p.a,p.b].every(n=>{const list=ranked.get(n.id)!;return list[0]===p&&(list.length===1||list[1]!.gap>p.gap+1e-9)});
 const candidates:TopoFixCandidate[]=pairs.map(p=>{const e=ix.incident.get(p.a.id)![0]!,f=ix.incident.get(p.b.id)![0]!;const reason=p.gap>toleranceMm+tol?'Outside chosen connection tolerance':!mutual(p)?'Ambiguous or not mutually nearest terminal pair':structuralBlock(ix,p.a,p.b,p.gap);const far=ix.nodes.get(f.from===p.b.id?f.to:f.from)!,lengthDeltaMm=dist(far.pointMm,p.a.pointMm)-f.lengthMm;return {id:pairId(p.a.id,p.b.id),from:p.a.id,to:p.b.id,gapMm:p.gap,groupA:ix.groups.get(p.a.id)!+1,groupB:ix.groups.get(p.b.id)!+1,lineA:e.line,lineB:f.line,memberA:e.id,memberB:f.id,lengthDeltaMm,operation:reason?'NONE':lengthDeltaMm>0?'EXTEND':'TRIM',status:reason?'BLOCKED':'ELIGIBLE',reason:reason??'Mutually nearest, same-line, matching-section, opposed straight ends; explicit selection required'}});
 candidates.sort((a,b)=>a.gapMm-b.gapMm||a.id.localeCompare(b.id));
 const endpointSets=new Map<string,SpatialEdge[]>(),pointKey=(p:PointMm)=>[p.x,p.y,p.z].map(x=>Math.round(x/tol)).join(',');
 for(const e of g.edges){if(e.arcPoints)continue;const u=ix.nodes.get(e.from),v=ix.nodes.get(e.to);if(!u||!v)continue;const id=[pointKey(u.pointMm),pointKey(v.pointMm)].sort().join('|'),matches=endpointSets.get(id)??[];matches.push(e);endpointSets.set(id,matches)}
 const duplicateGeometry=[...endpointSets.values()].filter(x=>x.length>1).map(x=>({members:x.map(e=>e.id),reason:'Coincident straight endpoint geometry; check generated/native member identity in source. No automatic suppression.'}));
 return {schema:'CFDEI-topofix-scan/1',toleranceMm,groups:g.groups.length,terminalCount:terms.length,candidates,duplicateGeometry,sourceIssues:[...g.issues],protectedTerminals:terms.filter(n=>n.sourceSupports.length||n.corners.length||n.protectedSource?.length||ix.incident.get(n.id)?.[0]?.structural!=='pipe').length,limitations:['No automatic join. Exact reciprocal source links are recovered at import; independent coincident ends and protected identities require source review.','Only along-axis same-line matching-section straight gaps are eligible; no fitting, elbow, lateral or branch relocation.','Duplicate suppression, missing tee/OLET source reconstruction and support-location recovery remain source-authoring tasks; no geometry guessed.']};
}
export function previewSpatialRepair(g:SpatialTopology,from:string,to:string,toleranceMm:number,reason:string):SpatialRepair{
 if(!reason.trim())fail('Declare review basis before preview');const a=terminalNodes(g).find(n=>n.id===from),b=terminalNodes(g).find(n=>n.id===to);if(!a||!b||from===to)throw Error('Choose two distinct terminal nodes');
 if(g.groups.some(x=>x.includes(from)&&x.includes(to)))fail('Only terminals of separate connected groups are eligible; no loop closure inferred');
 const gap=dist(a.pointMm,b.pointMm);if(gap>toleranceMm+tol)fail('Distance '+gap+' mm exceeds reviewed tolerance; no join');
 const row=scanSpatialTopoFix(g,toleranceMm).candidates.find(x=>x.id===pairId(from,to));if(!row||row.status!=='ELIGIBLE')fail(row?.reason??'Candidate outside bounded TopoFix scan');
 const block=structuralBlock(topologyIndex(g),a,b,gap);if(block)fail(block);
 const affected=g.edges.filter(e=>e.from===to||e.to===to).map(e=>{const other=g.nodes.find(n=>n.id===(e.from===to?e.to:e.from))!;return {edgeId:e.id,oldLengthMm:e.lengthMm,newLengthMm:dist(other.pointMm,a.pointMm)}});
 return {from,to,distanceMm:gap,originalFrom:{...a.pointMm},originalTo:{...b.pointMm},reason:reason.trim().slice(0,500),affected};
}
export function applySpatialRepair(g:SpatialTopology,p:SpatialRepair,toleranceMm:number):SpatialTopology{const fresh=previewSpatialRepair(g,p.from,p.to,toleranceMm,p.reason);if(JSON.stringify(fresh)!==JSON.stringify(p))fail('Repair preview changed; recompute');const remove=g.nodes.find(n=>n.id===p.to)!;const nodes=g.nodes.filter(n=>n.id!==p.to).map(n=>n.id===p.from?{...n,anchors:[...n.anchors,...remove.anchors]}:n);const edges=g.edges.map(e=>({...e,from:e.from===p.to?p.from:e.from,to:e.to===p.to?p.from:e.to,lengthMm:p.affected.find(x=>x.edgeId===e.id)?.newLengthMm??e.lengthMm}));return {...g,nodes,edges,groups:spatialGroups(nodes,edges),repairs:[...g.repairs,p]}}

export type TopoFixBatch={schema:'CFDEI-topofix-batch/1';sourceSha256:string;graphRevision:number;ids:string[];toleranceMm:number;reason:string;beforeGroups:number;afterGroups:number;beforeNodes:number;afterNodes:number;actions:SpatialRepair[]};
export function previewTopoFixBatch(g:SpatialTopology,ids:string[],toleranceMm:number,reason:string):TopoFixBatch{
 if(!ids.length||new Set(ids).size!==ids.length||!reason.trim())fail('Select unique eligible candidates and enter review basis');
 if(ids.length>100)fail('Review at most 100 connections per transaction');
 const plan=scanSpatialTopoFix(g,toleranceMm),rows=ids.map(id=>{const r=plan.candidates.find(x=>x.id===id);if(!r||r.status!=='ELIGIBLE')throw Error('Ineligible or stale repair '+id);return r});
 const used=new Set<string>();let working=g;const actions:SpatialRepair[]=[];
 for(const r of rows){if(used.has(r.from)||used.has(r.to))fail('Conflicting selected endpoints');used.add(r.from);used.add(r.to);const p=previewSpatialRepair(working,r.from,r.to,toleranceMm,reason);working=applySpatialRepair(working,p,toleranceMm);actions.push(p)}
 return {schema:'CFDEI-topofix-batch/1',sourceSha256:g.sourceSha256,graphRevision:g.repairs.length,ids:[...ids],toleranceMm,reason:reason.trim().slice(0,500),beforeGroups:g.groups.length,afterGroups:working.groups.length,beforeNodes:g.nodes.length,afterNodes:working.nodes.length,actions}
}
export function applyTopoFixBatch(g:SpatialTopology,batch:TopoFixBatch):SpatialTopology{
 const fresh=previewTopoFixBatch(g,batch.ids,batch.toleranceMm,batch.reason);if(JSON.stringify(fresh)!==JSON.stringify(batch))fail('Stale TopoFix preview; preview selection again');let working=g;for(const p of batch.actions)working=applySpatialRepair(working,p,batch.toleranceMm);return working;
}

export type CoincidentBoundary={a:string;b:string;anchorsA:string[];anchorsB:string[];lineA:string;lineB:string;gapMm:number};
export function coincidentSourceBoundaries(g:SpatialTopology):CoincidentBoundary[]{
 const group=new Map(g.groups.flatMap((ids,i)=>ids.map(id=>[id,i] as const))),ends=terminalNodes(g),edges=new Map<string,SpatialEdge>();
 for(const e of g.edges){edges.set(e.from,e);edges.set(e.to,e)}
 const bins=new Map<string,SpatialNode[]>(),out:CoincidentBoundary[]=[];
 for(const n of ends){
  const key=[n.pointMm.x,n.pointMm.y,n.pointMm.z].join('|'),bin=bins.get(key)??[];
  for(const m of bin)if(group.get(m.id)!==group.get(n.id))out.push({a:m.id,b:n.id,anchorsA:m.anchors,anchorsB:n.anchors,lineA:edges.get(m.id)?.line??'',lineB:edges.get(n.id)?.line??'',gapMm:0});
  bin.push(n);bins.set(key,bin);
 }
 return out;
}

export function applyHypotheticalCoincidentBoundary(g:SpatialTopology,a:string,b:string,basis:string):SpatialTopology{
 const pair=coincidentSourceBoundaries(g).find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);
 if(!pair||!basis.trim())throw Error('Select exact current coincident boundary and record a review basis');
 const n=g.nodes.find(x=>x.id===a)!,m=g.nodes.find(x=>x.id===b)!;
 if(n.sourceSupports.length||m.sourceSupports.length||n.equipmentTerminal||m.equipmentTerminal||n.protectedSource?.length||m.protectedSource?.length)throw Error('Protected source endpoint: source authoring review required');
 const nodes=g.nodes.filter(x=>x.id!==b).map(x=>x.id===a?{...x,anchors:[...x.anchors,...m.anchors],label:x.label+' / '+m.label}:x);
 const edges=g.edges.map(e=>({...e,from:e.from===b?a:e.from,to:e.to===b?a:e.to}));
 const note='Hypothetical geometry-only continuity '+a+' / '+b+'; source line identity preserved; independent connection evidence required. '+basis.trim().slice(0,500);
 const repair:SpatialRepair={from:a,to:b,distanceMm:0,originalFrom:{...n.pointMm},originalTo:{...m.pointMm},reason:note,affected:g.edges.filter(e=>e.from===b||e.to===b).map(e=>({edgeId:e.id,oldLengthMm:e.lengthMm,newLengthMm:e.lengthMm}))};
 return {...g,nodes,edges,groups:spatialGroups(nodes,edges),repairs:[...g.repairs,repair],issues:[...g.issues,note],issueOwners:[...(g.issueOwners??[]),{message:note,nodeIds:[a],componentIds:repair.affected.map(x=>g.edges.find(e=>e.id===x.edgeId)!.componentId)}]};
}
