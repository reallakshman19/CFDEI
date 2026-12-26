// Explicit reviewed planar-source tree boundary. Geometry is evidence, never a load,
// fitting stiffness or restraint assignment. Work on a separately verified source.
import {type GeometryDraft,rec} from '../engineering/uxml/model.ts';
import {buildSourceSpatialTopology,type SpatialTopology} from './sourceSpatialTopology.ts';
import {bindingSha256,canonicalBinding} from './sourceBindingDigest.ts';
import {solveReviewedPlanarTree,type ReviewedPlanarTree} from '../engineering/diagnostics/sparseTreeFrame.ts';
const fail=(s:string):never=>{throw Error(s)},near=(a:number,b:number,tol=1e-10)=>Number.isFinite(a)&&Number.isFinite(b)&&Math.abs(a-b)<=tol*Math.max(1,Math.abs(b));
export type SourcePlanarContext={topology:SpatialTopology;topologySha256:string;sourceSha256:string;sourceRevision:number};
function buildContext(g:GeometryDraft):SourcePlanarContext{
 if(g.schema!=='CFDEI-geometry-draft/1'||!/^[a-f0-9]{64}$/.test(g.source.sha256)||g.source.sizeBytes<=0||g.source.unknownXml.length||g.exportLocks.length||g.diagnostics.length||g.changes.length)fail('Exact verified unchanged source UXML with no unresolved records required');
 if(g.components.some(c=>!['PIPE','TEE','SUPPORT'].includes(c.kind)))fail('Only explicit planar PIPE/TEE/source support geometry is covered');
 const t=buildSourceSpatialTopology(g);
 if(t.issues.length||t.repairs.length||t.groups.length!==1||t.nodes.length>12000||t.nodes.some(n=>Math.abs(n.pointMm.z)>1e-6)||t.edges.length!==t.nodes.length-1||t.edges.some(e=>!['PIPE_AXIS','TEE_LEG'].includes(e.kind)||e.arcPoints||!Number.isFinite(e.lengthMm)||e.lengthMm<=0))fail('Exact planar connected acyclic PIPE/TEE topology without repairs, unknowns or omitted components required');
 const topologySha256=bindingSha256(canonicalBinding({sourceSha256:g.source.sha256,sourceRevision:g.revision,nodes:t.nodes.map(n=>({id:n.id,pointMm:n.pointMm,anchors:n.anchors,sourceRows:n.sourceSupports.map(r=>({rowId:r.rowId,componentId:r.componentId,host:r.host}))})),edges:t.edges.map(e=>({id:e.id,from:e.from,to:e.to,componentId:e.componentId,segmentId:e.segmentId,kind:e.kind,lengthMm:e.lengthMm,sectionMm:e.sectionMm}))}));
 return {topology:t,topologySha256,sourceSha256:g.source.sha256,sourceRevision:g.revision};
}
export function inspectPlanarSourceTree(g:GeometryDraft){return buildContext(g)}
// Private context validates exact current source topology; never adopt an arbitrary
// imported "analysis-ready" graph or caller-supplied source hash.
export function solveSourcePlanarTree(g:GeometryDraft,review:ReviewedPlanarTree,includeModeShapes=false){
 const ctx=buildContext(g),t=ctx.topology;
 if(review.reviewed!==true||review.sourceSha256!==ctx.sourceSha256||review.sourceRevision!==ctx.sourceRevision||review.topologySha256!==ctx.topologySha256)fail('Source/revision/topology changed or review missing; source review must be rebuilt');
 if(review.authoredJoints!==t.nodes.filter(n=>n.kind==='joint').length)fail('Authored joint count disagrees with exact physical source joints');
 if(review.nodes.length!==t.nodes.length||review.members.length!==t.edges.length)fail('Every current physical source node/member requires an explicit assignment; no subset');
 const ns=new Map(review.nodes.map(n=>[n.id,n])),ms=new Map(review.members.map(m=>[m.id,m])),components=new Map(g.components.map(c=>[c.id,c])),rowIds=new Set<string>(),teeMass=new Map<string,number>();
 if(ns.size!==t.nodes.length||ms.size!==t.edges.length)fail('Duplicate or missing review rows');
 for(const n of t.nodes){
  const x=ns.get(n.id)??fail('Missing reviewed source node '+n.id);
  if(!near(x.xM,n.pointMm.x/1000,1e-12)||!near(x.yM,n.pointMm.y/1000,1e-12))fail('Reviewed node coordinates differ from exact source '+n.id);
  const ids=n.sourceSupports.map(r=>{if(!r.host||r.sourceDigest!==g.source.sha256||r.geometryRevision!==g.revision)fail('Unbound source station');return r.rowId}).sort();
  if(JSON.stringify([...x.sourceRows].sort())!==JSON.stringify(ids))fail('Every exact source station row needs explicit review '+n.id);
  for(const id of ids){if(rowIds.has(id))fail('Duplicate source station review');rowIds.add(id)}
 }
 for(const e of t.edges){
  const m=ms.get(e.id)??fail('Missing reviewed member '+e.id),c=components.get(e.componentId)??fail('Source component missing');
  if(m.from!==e.from||m.to!==e.to||m.sourceComponentId!==e.componentId||m.sourceSegmentId!==e.segmentId||m.kind!==e.kind)fail('Member identity/role differs from current source '+e.id);
  if(e.kind==='PIPE_AXIS'){
   const s=e.sectionMm,raw=rec(c.raw.rawAttributes);if(!s||!Number.isFinite(Number(raw['MATERIAL-DENSITY-KG-M3']))||Number(raw['FLUID-DENSITY-KG-M3'])!==0||Number(raw['INSULATION-THICKNESS'])!==0||Number(raw['CORROSION-ALLOWANCE'])!==0)fail('Only reviewed dry nominal source section with explicit density; fluid/insulation/corrosion outside scope');
   const D=s!.odMm/1000,b=(s!.odMm-2*s!.wallMm)/1000,A=Math.PI*(D*D-b*b)/4,I=Math.PI*(D**4-b**4)/64,mu=A*Number(raw['MATERIAL-DENSITY-KG-M3']);
   if(!near(m.A,A)||!near(m.I,I)||!near(m.mu,mu))fail('Dry nominal pipe section/mass differs from source '+e.id);
  }else{
   if(c.kind!=='TEE')fail('Unsupported source fitting');
   teeMass.set(c.id,(teeMass.get(c.id)??0)+m.mu*e.lengthMm/1000);
  }
 }
 for(const [id,mass] of teeMass){const c=components.get(id)!,declared=Number(rec(c.raw.rawAttributes)['DRY-MASS-KG']);if(!Number.isFinite(declared)||declared<=0||!near(mass,declared))fail('Explicit equivalent tee leg dry masses must close exactly against declared source fitting mass '+id)}
 const out=solveReviewedPlanarTree(review,includeModeShapes);
 return {...out,sourceSupportRows:rowIds.size,sourceFile:g.source.fileName,sourceBytes:g.source.sizeBytes,sourceScope:'EXACT_SYNTHETIC_SOURCE_REVIEW_ONLY' as const};
}
