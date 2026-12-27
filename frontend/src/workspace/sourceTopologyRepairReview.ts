// UI-only, explicit derived topology review. The normal source topology and solver worker API are untouched.
import {rec,norm,sub,type GeometryDraft,type PointMm} from '../engineering/uxml/model.ts';
import {mapSourceSupports} from '../engineering/geometry/supportMapping.ts';
import {buildSourceSpatialTopology,spatialGroups,terminalNodes,type SpatialTopology,type SpatialNode,type SpatialEdge,type SpatialRepair} from './sourceSpatialTopology.ts';
const tol=1e-5,dist=(a:PointMm,b:PointMm)=>norm(sub(a,b));
const samePoint=(a:PointMm,b:PointMm)=>{const d=dist(a,b);return Number.isFinite(d)&&d<=tol};
export function recoverCiiRigidTopology(g:GeometryDraft):SpatialTopology{
 const base=buildSourceSpatialTopology(g),anchors=new Map(g.anchors.map(a=>[a.id,a])),comps=new Map(g.components.map(c=>[c.id,c])),ports=new Map(g.ports.map(p=>[p.id,p])),parents=new Map(g.anchors.map(a=>[a.id,a.id]));
 const find=(id:string):string=>{let a=id;while(parents.get(a)!==a)a=parents.get(a)!;while(parents.get(id)!==id){const next=parents.get(id)!;parents.set(id,a);id=next}return a};
 for(const p of g.ports){const q=ports.get(p.connectsTo),a=anchors.get(p.anchorId),b=q&&anchors.get(q.anchorId);if(q?.connectsTo===p.id&&a&&b&&dist(a.pointMm,b.pointMm)<=tol)parents.set(find(a.id),find(b.id))}
 const groups=new Map<string,string[]>();for(const a of g.anchors){const key=find(a.id),arr=groups.get(key)??[];arr.push(a.id);groups.set(key,arr)}
 const portsByAnchor=new Map<string,typeof g.ports>();for(const p of g.ports){const ps=portsByAnchor.get(p.anchorId)??[];ps.push(p);portsByAnchor.set(p.anchorId,ps)}
 const protection=(ids:string[])=>{const out:string[]=[];for(const id of ids){const a=anchors.get(id)!,r=a.raw,m=rec(r.meta);if(r.sourceNodeNumber!=null||m.sourceNodeNumber!=null||Array.isArray(m.sourceNodeNumbers)&&m.sourceNodeNumbers.length)out.push('Explicit source node identity: '+id);if(m.sourceSupportRows||m.isoSupport||m.fittingKind||r.restraint&&r.restraint!=='FREE')out.push('Protected source anchor: '+id);for(const p of portsByAnchor.get(id)??[]){const q=ports.get(p.connectsTo);if(p.connectsTo&&p.connectsTo!=='ENDPOINT'&&(!q||!ids.includes(q.anchorId)))out.push('Unresolved declared port reference: '+p.id+' -> '+p.connectsTo)}}return [...new Set(out)]};
 const nodes=base.nodes.map(n=>({...n,anchors:[...n.anchors],sourceSupports:[...n.sourceSupports]})),edges=[...base.edges],byRoot=new Map<string,SpatialNode>(),accepted=new Set<string>(),issues=[...base.issues],issueOwners=[...(base.issueOwners??[])];
 let ni=Math.max(0,...nodes.map(n=>Number(n.id.slice(1)))),ei=Math.max(0,...edges.map(e=>Number(e.id.slice(1))));
 for(const n of nodes)for(const id of n.anchors){const root=find(id),prior=byRoot.get(root);if(prior&&prior.id!==n.id)throw Error('Source anchor group has incompatible existing nodes');byRoot.set(root,n)}
 const node=(id:string)=>{const key=find(id),old=byRoot.get(key);if(old)return old;const a=anchors.get(key)!,ids=groups.get(key)??[key],n:SpatialNode={id:'J'+(++ni),pointMm:{...a.pointMm},anchors:[...ids],label:a.role+' · '+a.componentId,kind:'joint',sourceSupports:[],corners:[],protectedSource:protection(ids)};nodes.push(n);byRoot.set(key,n);return n};
 const supportRows=mapSourceSupports(g);
 const rigidCounts=new Map<string,number>();
 for(const s of g.segments)if(s.kind==='RIGID_AXIS')rigidCounts.set(s.componentId,(rigidCounts.get(s.componentId)??0)+1);
 for(const s of g.segments.filter(s=>s.kind==='RIGID_AXIS')){
  const c=comps.get(s.componentId),a=anchors.get(s.startAnchorId),b=anchors.get(s.endAnchorId);
  if(!c||c.kind!=='UNKNOWN'||rec(c.raw.rawAttributes)['CII-ELEMENT-TYPE']!=='RIGID'||rigidCounts.get(c.id)!==1||!c.segmentIds.includes(s.id)||!a||!b||!c.anchorIds.includes(a.id)||!c.anchorIds.includes(b.id)||a.componentId!==c.id||b.componentId!==c.id||a.role!=='EP1'||b.role!=='EP2'||a.raw.confidence!=='EXACT_SOURCE'||b.raw.confidence!=='EXACT_SOURCE'||!s.endMm||!Number.isFinite(dist(a.pointMm,b.pointMm))||!samePoint(s.startMm,a.pointMm)||!samePoint(s.endMm,b.pointMm)||dist(a.pointMm,b.pointMm)<=tol||find(a.id)===find(b.id))continue;
  const first=node(a.id),last=node(b.id),length=dist(first.pointMm,last.pointMm);if(length<=tol)continue;
  const attrs=rec(c.raw.rawAttributes);
  edges.push({id:'M'+(++ei),from:first.id,to:last.id,componentId:c.id,segmentId:s.id,kind:'RIGID_AXIS',lengthMm:length,line:typeof c.raw.pipelineRef==='string'?c.raw.pipelineRef:typeof attrs['PIPELINE-REFERENCE']==='string'?attrs['PIPELINE-REFERENCE']:'',sourceLineKey:typeof c.raw.lineKey==='string'&&c.raw.lineKey?c.raw.lineKey:undefined,sourceBasis:'Explicit CII RIGID_AXIS endpoints, geometry-only; no structural equivalence adopted',structural:'fitting-review'});
  accepted.add(c.id);const message='Geometry-only CII rigid member '+c.id+'; structural mass/stiffness and boundary still unqualified';issues.push(message);issueOwners.push({message,componentIds:[c.id],nodeIds:[first.id,last.id]});
  for(const r of supportRows.filter(r=>!r.host)){
   const sr=g.supports.find(x=>x.id===r.supportId),cs=sr?.hostCandidates.filter(h=>h.confidence==='EXPLICIT_ENGINEERING')??[];
   if(cs.length!==1||cs[0].segmentId!==s.id||cs[0].componentId!==c.id)continue;
   const h=cs[0],target=h.stationMm===0&&samePoint(r.pointMm,a.pointMm)?first:h.stationMm!==null&&Math.abs(h.stationMm-length)<=tol&&samePoint(r.pointMm,b.pointMm)?last:null;
   if(!target)continue;
   target.sourceSupports.push(r);
   const prefix='Unresolved support '+r.rowId+':',i=issues.findIndex(x=>x.startsWith(prefix));
   if(i>=0){
    const old=issues[i],message=prefix+' source identifies this rigid endpoint; host acceptance and structural restraint remain unqualified';
    issues[i]=message;
    for(let j=0;j<issueOwners.length;j++)if(issueOwners[j].message===old)issueOwners[j]={...issueOwners[j],message};
   }
  }
 }
 const attached=new Set(edges.flatMap(e=>[e.from,e.to])),active=nodes.filter(n=>attached.has(n.id));
 return {...base,nodes:active,edges,groups:spatialGroups(active,edges),issues:[...new Set(issues.filter(x=>!x.startsWith('Unsupported source component UNKNOWN ')||!accepted.has(x.slice('Unsupported source component UNKNOWN '.length))))],issueOwners};
}
export type CoincidentBoundary={a:string;b:string;anchorsA:string[];anchorsB:string[];lineA:string;lineB:string;gapMm:number;status:'HYPOTHETICAL_REVIEW'|'HELD';reason:string;competingIds:string[];competingAnchors:string[]};
export function coincidentSourceBoundaries(g:SpatialTopology):CoincidentBoundary[]{
 const group=new Map(g.groups.flatMap((ids,i)=>ids.map(id=>[id,i] as const))),ends=new Set(terminalNodes(g).map(n=>n.id)),lines=new Map<string,Set<string>>();
 for(const e of g.edges)for(const id of [e.from,e.to]){const set=lines.get(id)??new Set<string>();set.add(e.line);lines.set(id,set)}
 const bins=new Map<string,SpatialNode[]>(),out:CoincidentBoundary[]=[];
 // Include already-connected joints as visible held evidence, not as weld candidates.
 for(const n of g.nodes){const key=[n.pointMm.x,n.pointMm.y,n.pointMm.z].join('|'),bin=bins.get(key)??[];bin.push(n);bins.set(key,bin)}
 const protectedNode=(n:SpatialNode)=>!!(n.sourceSupports.length||n.equipmentTerminal||n.protectedSource?.length);
 for(const bin of bins.values()){
  if(bin.length<2)continue;
  const terminal=bin.find(n=>ends.has(n.id));if(!terminal)continue;
  const other=bin.find(n=>group.get(n.id)!==group.get(terminal.id));if(!other)continue;
  // A single held row names every exact competing identity rather than enumerating O(n²) pairs.
  const reason=bin.length>2?'Ambiguous coincident cluster: three or more source identities; resolve from source evidence':!ends.has(other.id)?'Terminal coincides with an already-connected joint; source authoring review required':protectedNode(terminal)||protectedNode(other)?'Protected source endpoint: source authoring review required':'Exact two terminal identities; hypothetical geometry-only continuity may be previewed';
  const eligible=bin.length===2&&ends.has(other.id)&&!protectedNode(terminal)&&!protectedNode(other);
  out.push({a:terminal.id,b:other.id,anchorsA:terminal.anchors,anchorsB:other.anchors,lineA:[...(lines.get(terminal.id)??[])].join(' / '),lineB:[...(lines.get(other.id)??[])].join(' / '),gapMm:0,status:eligible?'HYPOTHETICAL_REVIEW':'HELD',reason,competingIds:bin.map(n=>n.id),competingAnchors:bin.flatMap(n=>n.anchors)});
 }
 return out;
}

export function applyHypotheticalCoincidentBoundary(g:SpatialTopology,a:string,b:string,basis:string):SpatialTopology{
 const pair=coincidentSourceBoundaries(g).find(x=>x.a===a&&x.b===b||x.a===b&&x.b===a);
 if(!pair||!basis.trim())throw Error('Select exact current coincident boundary and record a review basis');
 if(pair.status==='HELD')throw Error(pair.reason);
 const n=g.nodes.find(x=>x.id===a)!,m=g.nodes.find(x=>x.id===b)!;
 if(n.sourceSupports.length||m.sourceSupports.length||n.equipmentTerminal||m.equipmentTerminal||n.protectedSource?.length||m.protectedSource?.length)throw Error('Protected source endpoint: source authoring review required');
 const nodes=g.nodes.filter(x=>x.id!==b).map(x=>x.id===a?{...x,anchors:[...x.anchors,...m.anchors],label:x.label+' / '+m.label}:x);
 const edges=g.edges.map(e=>({...e,from:e.from===b?a:e.from,to:e.to===b?a:e.to}));
 const note='Hypothetical geometry-only continuity '+a+' / '+b+'; source line identity preserved; independent connection evidence required. '+basis.trim().slice(0,500);
 const repair:SpatialRepair={from:a,to:b,distanceMm:0,originalFrom:{...n.pointMm},originalTo:{...m.pointMm},reason:note,affected:g.edges.filter(e=>e.from===b||e.to===b).map(e=>({edgeId:e.id,oldLengthMm:e.lengthMm,newLengthMm:e.lengthMm}))};
 return {...g,nodes,edges,groups:spatialGroups(nodes,edges),repairs:[...g.repairs,repair],issues:[...g.issues,note],issueOwners:[...(g.issueOwners??[]),{message:note,nodeIds:[a],componentIds:repair.affected.map(x=>g.edges.find(e=>e.id===x.edgeId)!.componentId)}]};
}
