// R07: source custody and derived working geometry are separate from every
// analysis mesh. No drawing position, solver boundary or operating state is
// reconstructed from a glyph, inherited nominal value or group filter.
import {rec,str,distance,sub,dot,type GeometryDraft,type PointMm,type SectionMm} from '../engineering/uxml/model.ts';
import {mapSourceSupports} from '../engineering/geometry/supportMapping.ts';
import {buildSourceSpatialTopology,applySpatialRepair,scopeTopologyToGroup,type SpatialTopology,type SpatialNode} from './sourceSpatialTopology.ts';
import {bindingSha256,canonicalBinding} from './sourceBindingDigest.ts';

const hash=(v:unknown)=>bindingSha256(canonicalBinding(v));
const unique=(a:string[])=>[...new Set(a)].sort();
const freeze=<T>(x:T):T=>{if(x&&typeof x==='object'&&!Object.isFrozen(x)){Object.values(x).forEach(freeze);Object.freeze(x)}return x};
const fail=(message:string):never=>{throw Error(message)};
export type CommonObjectKind='component'|'port'|'station'|'support'|'boundary';
export type CommonObject={id:string;kind:CommonObjectKind;sourceComponentKind:string|null;sourceId:string;label:string;componentIds:string[];groupIds:string[];geometryStatus:string;nominalSection:SectionMm|null;nominalBranchSection:SectionMm|null;nominalMaterial:string|null;pointMm:PointMm|null;segmentId:string|null;stationMm:number|null;sourceAnchorIds:string[];sourceRows?:unknown;equipment?:unknown};
export type CommonGroup={id:string;label:string;componentIds:string[];objectIds:string[];workingNodeIds:string[];retainedIssueIds:string[];excludedIssueIds:string[]};
export type CommonIssue={id:string;message:string;ownership:'TYPED'|'GLOBAL_OR_UNRESOLVED';componentIds:string[];workingNodeIds:string[];owningGroupIds:string[]};
export type CommonSourceIdentity={sourceSha256:string;sourceFile:string;sourceRevision:number;geometryId:string;sourceGeometrySha256:string;workingGeometrySha256:string;workingRevision:number;repairSha256:string;modelSha256:string};
export type CommonModel={schema:'CFDEI-common-model/1';identity:CommonSourceIdentity;objects:CommonObject[];groups:CommonGroup[];issues:CommonIssue[];sourceRepairs:unknown;workingRepairs:SpatialTopology['repairs'];sourceTopology:{sourceLinks:number;workingNodes:number;workingEdges:number;scope:'geometry evidence only'};engineeringQualified:false};
const key=(kind:CommonObjectKind,id:string)=>kind+':'+id;
function validatedTopology(g:GeometryDraft,working?:SpatialTopology):SpatialTopology{
 let expected=buildSourceSpatialTopology(g);
 if(working){
  if(working.sourceSha256!==g.source.sha256||working.sourceRevision!==g.revision||working.sourceFile!==g.source.fileName||working.groupScope)fail('Working topology must retain full exact source custody; selected subset is a separate case declaration');
  for(const p of working.repairs)expected=applySpatialRepair(expected,p,7);
  if(canonicalBinding(expected)!==canonicalBinding(working))fail('Working topology is not the replay of reviewed source repairs');
 }
 return expected;
}
function stationsForNode(g:GeometryDraft,t:SpatialTopology,n:SpatialNode){
 const refs=t.edges.filter(e=>e.from===n.id||e.to===n.id).flatMap(e=>{
  const s=g.segments.find(s=>s.id===e.segmentId&&s.componentId===e.componentId);
  if(!s?.straightEligible||!s.endMm)return [];
  const v=sub(s.endMm,s.startMm),L=distance(s.endMm,s.startMm);
  if(L<=0)return [];
  // Source station stays tied to the immutable segment. A repaired working
  // endpoint can shift; preserve source anchor identities and physical point
  // explicitly rather than pretending the *working* station is source data.
  const anchored=n.anchors.includes(s.startAnchorId)?0:n.anchors.includes(s.endAnchorId)?L:null;
  const st=anchored??dot(sub(n.pointMm,s.startMm),v)/L;
  const projected={x:s.startMm.x+v.x*st/L,y:s.startMm.y+v.y*st/L,z:s.startMm.z+v.z*st/L};
  if(anchored===null&&(st< -1e-5||st>L+1e-5||distance(projected,n.pointMm)>1e-5))return [];
  return [{componentId:s.componentId,segmentId:s.id,stationMm:st}];
 });
 return [...new Map(refs.map(r=>[hash(r),r])).values()].sort((a,b)=>a.segmentId.localeCompare(b.segmentId)||a.stationMm-b.stationMm);
}
export function captureCommonModel(g:GeometryDraft,working?:SpatialTopology,workingRevision=0):CommonModel{
 if(!/^[a-f0-9]{64}$/.test(g.source.sha256)||!g.source.fileName||!g.id||!Number.isSafeInteger(g.revision)||g.revision<0||!Number.isSafeInteger(workingRevision)||workingRevision<0)fail('Exact source SHA, file and nonnegative working revision required');
 if(working&&workingRevision<working.repairs.length)fail('Working revision does not cover applied repairs');
 const t=validatedTopology(g,working),comp=new Map(g.components.map(c=>[c.id,c]));
 // No unbounded second CAD graph: retain existing model references and digests.
 const sourceGeometrySha256=hash({source:g.source,geometryId:g.id,revision:g.revision,axes:g.axes,components:g.components,anchors:g.anchors,ports:g.ports,segments:g.segments,supports:g.supports,changes:g.changes,adapter:g.graph.adapter,diagnostics:g.diagnostics,exportLocks:g.exportLocks});
 const repairSha256=hash({sourceChanges:g.changes,adapterRepairs:g.graph.adapter,workingRepairs:t.repairs});
 const workingGeometrySha256=hash({sourceGeometrySha256,repairSha256,workingRevision,nodes:t.nodes,edges:t.edges,groups:t.groups,issueOwners:t.issueOwners,issues:t.issues});
 const identityBase={sourceSha256:g.source.sha256,sourceFile:g.source.fileName,sourceRevision:g.revision,geometryId:g.id,sourceGeometrySha256,workingGeometrySha256,workingRevision,repairSha256};
 const groupMembers=t.groups.map((nodes,i)=>{const set=new Set(nodes),members=t.edges.filter(e=>set.has(e.from)&&set.has(e.to)),ns=t.nodes.filter(n=>set.has(n.id));
  const ids=unique([...members.map(e=>e.componentId),...ns.flatMap(n=>[...n.corners,...n.sourceSupports.map(r=>r.componentId),...(n.equipmentTerminal?[n.equipmentTerminal.equipmentId]:[])])]);
  const id='GROUP-'+hash({sourceSha256:g.source.sha256,components:ids,anchors:unique(ns.flatMap(n=>n.anchors)),members:members.map(e=>[e.componentId,e.segmentId]).sort(),physicalStations:ns.map(n=>({anchors:unique(n.anchors),pointMm:n.pointMm})).sort((a,b)=>canonicalBinding(a).localeCompare(canonicalBinding(b)))}).slice(0,24);
  return {id,label:'Connected group '+(i+1),componentIds:ids,workingNodeIds:[...nodes].sort(),objectIds:[] as string[],retainedIssueIds:[] as string[],excludedIssueIds:[] as string[]};
 });
 const groupsOfComp=(id:string)=>groupMembers.filter(x=>x.componentIds.includes(id)).map(x=>x.id);
 const groupsOfNode=(ids:string[])=>groupMembers.filter(x=>ids.some(n=>x.workingNodeIds.includes(n))).map(x=>x.id);
 const sourceRows=mapSourceSupports(g);
 const object=(spec:Pick<CommonObject,'id'|'kind'|'sourceId'|'label'|'componentIds'|'groupIds'|'geometryStatus'>&Partial<CommonObject>):CommonObject=>({sourceComponentKind:null,nominalSection:null,nominalBranchSection:null,nominalMaterial:null,pointMm:null,segmentId:null,stationMm:null,sourceAnchorIds:[],...spec});
 const objects:CommonObject[]=g.components.map(c=>object({id:key('component',c.id),kind:'component',sourceComponentKind:c.kind,sourceId:c.id,label:c.kind+' · '+c.id,componentIds:[c.id],groupIds:groupsOfComp(c.id),geometryStatus:c.geometryStatus,nominalSection:c.section??null,nominalBranchSection:c.branchSection??null,nominalMaterial:str(rec(c.raw.rawAttributes).MATERIAL)||null,sourceAnchorIds:c.anchorIds.slice()}));
 for(const p of g.ports){const ids=t.nodes.filter(n=>n.anchors.includes(p.anchorId)).map(n=>n.id),c=comp.get(p.componentId);objects.push(object({id:key('port',p.id),kind:'port',sourceId:p.id,label:p.role+' · '+p.id,componentIds:[p.componentId],groupIds:groupsOfNode(ids),geometryStatus:ids.length?'source port represented':'source port unrepresented',pointMm:p.pointMm,sourceAnchorIds:[p.anchorId],nominalSection:c?.section??null,sourceRows:{connectsTo:p.connectsTo,role:p.role}}))}
 for(const n of t.nodes){
  const refs=stationsForNode(g,t,n);
  // Keep stable source segment/station identities in receipt rather than a
  // transient generated J-number. For a coincident station on two segments
  // each source locator is a distinct physical evidence record.
  if(refs.length)for(const ref of refs){const id=key('station',hash(ref));objects.push(object({id,kind:'station',sourceId:ref.segmentId+' @ '+ref.stationMm+' mm',label:'Physical pipe station · '+ref.segmentId+' @ '+Number(ref.stationMm.toPrecision(10))+' mm',componentIds:[ref.componentId],groupIds:groupsOfNode([n.id]),geometryStatus:'reviewed source station geometry only',pointMm:n.pointMm,segmentId:ref.segmentId,stationMm:ref.stationMm,sourceAnchorIds:unique(n.anchors),nominalSection:comp.get(ref.componentId)?.section??null,sourceRows:{workingNodeId:n.id}}))}
  else if(n.anchors.length){const anchors=unique(n.anchors),owners=unique(g.anchors.filter(a=>anchors.includes(a.id)).map(a=>a.componentId));objects.push(object({id:key('station',hash({anchors})),kind:'station',sourceId:anchors.join(' | '),label:'Source anchor station · '+n.label,componentIds:owners,groupIds:groupsOfNode([n.id]),geometryStatus:'source anchor geometry only',pointMm:n.pointMm,sourceAnchorIds:anchors,sourceRows:{workingNodeId:n.id}}))}
 }
 for(const r of sourceRows){const ids=t.nodes.filter(n=>n.sourceSupports.some(s=>s.rowId===r.rowId)).map(n=>n.id),owners=unique([r.componentId,...(r.host?[r.host.componentId]:[])]);objects.push(object({id:key('support',r.rowId),kind:'support',sourceId:r.rowId,label:r.family+' · '+r.rowId,componentIds:owners,groupIds:groupsOfNode(ids),geometryStatus:r.host&&ids.length?'explicit source host only':'support host unresolved',pointMm:r.pointMm,segmentId:r.host?.segmentId??null,stationMm:r.host?.stationMm??null,sourceRows:r}))}
 // Source termini/nozzles remain boundaries to review. Free end is not an
 // inferred pressure release, mechanical clamp or acoustic impedance.
 for(const n of t.nodes){const incidence=t.edges.filter(e=>e.from===n.id||e.to===n.id);if(incidence.length===1||n.equipmentTerminal){const ownerIds=unique([...incidence.map(e=>e.componentId),...(n.equipmentTerminal?[n.equipmentTerminal.equipmentId]:[])]),anchorIds=unique(n.anchors),stable=hash({anchors:anchorIds,componentIds:ownerIds,...(n.equipmentTerminal?{equipment:n.equipmentTerminal}:{})});objects.push(object({id:key('boundary',stable),kind:'boundary',sourceId:anchorIds.join(' | ')||n.id,label:'Boundary · '+n.label,componentIds:ownerIds,groupIds:groupsOfNode([n.id]),geometryStatus:'explicit operating boundary review required',pointMm:n.pointMm,sourceAnchorIds:anchorIds,equipment:n.equipmentTerminal??null,sourceRows:{workingNodeId:n.id}}))}}
 const byId=new Map<string,CommonObject>();
 for(const o of objects){const duplicate=byId.get(o.id);if(duplicate){if(canonicalBinding(duplicate)!==canonicalBinding(o))fail('Ambiguous stable source object ID '+o.id);continue;}byId.set(o.id,o)}
 const all=[...byId.values()].sort((a,b)=>a.id.localeCompare(b.id));
 const issues=t.issues.map(message=>{const owners=t.issueOwners?.filter(o=>o.message===message)??[],componentIds=unique(owners.flatMap(o=>o.componentIds)),workingNodeIds=unique(owners.flatMap(o=>o.nodeIds)),owningGroupIds=unique([...groupsOfNode(workingNodeIds),...componentIds.flatMap(groupsOfComp)]);
  const owned=owners.length>0&&owners.every(o=>o.nodeIds.length+o.componentIds.length>0&&o.nodeIds.every(id=>t.nodes.some(n=>n.id===id))&&o.componentIds.every(id=>groupsOfComp(id).length>0));
  return {id:'ISSUE-'+hash({message,componentIds,workingNodeIds}).slice(0,24),message,ownership:owned?'TYPED' as const:'GLOBAL_OR_UNRESOLVED' as const,componentIds,workingNodeIds,owningGroupIds};
 });
 for(const [i,group] of groupMembers.entries()){group.objectIds=all.filter(o=>o.groupIds.includes(group.id)).map(o=>o.id);const scope=scopeTopologyToGroup(t,i);group.retainedIssueIds=issues.filter(x=>scope.issues.includes(x.message)).map(x=>x.id);group.excludedIssueIds=issues.filter(x=>scope.groupScope?.excludedIssues.includes(x.message)).map(x=>x.id)}
 const modelSha256=hash({identityBase,groups:groupMembers,objects:all.map(o=>({id:o.id,groupIds:o.groupIds,nominalSection:o.nominalSection,nominalBranchSection:o.nominalBranchSection,nominalMaterial:o.nominalMaterial})),issues});
 return freeze(structuredClone({schema:'CFDEI-common-model/1',identity:{...identityBase,modelSha256},objects:all,groups:groupMembers,issues,sourceRepairs:g.graph.adapter,workingRepairs:t.repairs,sourceTopology:{sourceLinks:t.sourceLinks,workingNodes:t.nodes.length,workingEdges:t.edges.length,scope:'geometry evidence only'},engineeringQualified:false}) as CommonModel);
}
export function commonScope(model:CommonModel,groupId:string|null){
 const group=groupId===null?null:model.groups.find(g=>g.id===groupId);
 if(groupId!==null&&!group)fail('Unknown/stale source connected group');
 return {selectedGroupId:groupId,objects:model.objects.map(o=>({object:o,scope:!o.groupIds.length?'UNRESOLVED' as const:group&&!o.groupIds.includes(group.id)?'EXCLUDED' as const:'INCLUDED' as const})),retainedIssues:model.issues.filter(x=>!group||group.retainedIssueIds.includes(x.id)),excludedIssues:model.issues.filter(x=>group?.excludedIssueIds.includes(x.id))};
}
