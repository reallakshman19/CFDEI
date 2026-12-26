// Exact known synthetic authoring source only. No general UXML/plant acoustic adoption.
import {runLargeAuthoring,decodeExactLargeBatchXml} from './largeAuthoring.ts';
import {normalizeGraph,UXML_PROFILE,type Source} from '../uxml/model.ts';
import {readLargeAuthorRecipe,LARGE_AUTHOR_MAX_UXML_BYTES,type LargeAuthorRecipe} from '../uxml/largeAuthoringRecipe.ts';
import {buildSourceSpatialTopology,type SpatialNode,type SpatialEdge} from '../../workspace/sourceSpatialTopology.ts';
import {reviewedAcousticTree,type TreeInput,type TreeEdge,type TreeNode,type Complex} from '../r23AcousticTree.ts';
import {bindingSha256,canonicalBinding} from '../../workspace/sourceBindingDigest.ts';
export type SourceAcousticScope='FIRST_TEE_CONTROL'|'FULL_EXACT_BATCH';
export type SourceAcousticReview={phase:'gas';density_kg_m3:number;sound_speed_m_s:number;frequency_hz:number;mean_flow_m_s:0;loss_model:'none';rootAnchor:'MAIN1:EP1';rootPressure:Complex;terminationRule:'EXPLICIT_MATCHED_PASSIVE_AT_EVERY_SELECTED_LEAF';teeModel:'IDEAL_THREE_EQUAL_SECTION_CENTER_TO_PORT_LEGS';supportModel:'NO_ACOUSTIC_DISCONTINUITY_AT_EXACT_STRUCTURAL_SUPPORT_STATION';geometryReviewed:true;propertiesReviewed:true;sourcesReviewed:true;boundariesReviewed:true;basis:string};
export type SourceAcousticRequest={recipe:LargeAuthorRecipe;expectedSourceSha256:string;scope:SourceAcousticScope;review:SourceAcousticReview};
function fail(m:string):never{throw Error(m);}
const positive=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x)&&x>0;
const digest=(x:unknown)=>bindingSha256(canonicalBinding(x)),near=(x:number,y:number)=>Math.abs(x-y)<=1e-8*Math.max(1,Math.abs(y));
const SELECTED=new Set(['MAIN1','T1','MAIN2','T1.P1']);
function checkReview(r:SourceAcousticReview){
 if(!r||r.geometryReviewed!==true||r.propertiesReviewed!==true||r.sourcesReviewed!==true||r.boundariesReviewed!==true||typeof r.basis!=='string'||!r.basis.trim()||r.basis.length>120)fail('Explicit synthetic geometry, gas, source and every terminal review/provenance required');
 if(r.phase!=='gas'||!positive(r.density_kg_m3)||!positive(r.sound_speed_m_s)||!positive(r.frequency_hz)||r.mean_flow_m_s!==0||r.loss_model!=='none')fail('Only explicitly reviewed positive gas properties/frequency, zero mean flow and loss');
 if(r.rootAnchor!=='MAIN1:EP1'||!Array.isArray(r.rootPressure)||r.rootPressure.length!==2||r.rootPressure.some(x=>typeof x!=='number'||!Number.isFinite(x))||Math.hypot(...r.rootPressure)===0)fail('Exact synthetic root and explicit nonzero peak pressure phasor required');
 if(r.terminationRule!=='EXPLICIT_MATCHED_PASSIVE_AT_EVERY_SELECTED_LEAF'||r.teeModel!=='IDEAL_THREE_EQUAL_SECTION_CENTER_TO_PORT_LEGS'||r.supportModel!=='NO_ACOUSTIC_DISCONTINUITY_AT_EXACT_STRUCTURAL_SUPPORT_STATION')fail('Explicit synthetic matched terminal, ideal three-leg tee and acoustically transparent structural support assumptions required');
}
type Condensation={sourceSegmentId:string;sourceWorkingEdges:string[];omittedWorkingStations:string[];physicalLengthMm:number;supportRowIds:string[]};
export async function runSourceLinkedAcoustic(request:SourceAcousticRequest,sourceXml:string){
 const t=performance.now();checkReview(request.review);const recipe=readLargeAuthorRecipe(request.recipe),r=request.review;
 if(!/^[a-f0-9]{64}$/.test(request.expectedSourceSha256)||typeof sourceXml!=='string'||sourceXml.length<1||sourceXml.length>LARGE_AUTHOR_MAX_UXML_BYTES)fail('Exact source SHA256 and bounded actual UXML required');
 if(request.scope!=='FULL_EXACT_BATCH'&&request.scope!=='FIRST_TEE_CONTROL')fail('Explicit full or first-tee-control scope required');
 if(request.scope==='FIRST_TEE_CONTROL'&&recipe.targetJoints!==1000)fail('First-tee control restricted to exact 1000-joint synthetic source');
 const verified=await runLargeAuthoring(recipe,sourceXml),a=verified.receipt;
 if(a.sourceSha256!==request.expectedSourceSha256||!a.roundTripExact||a.connectedGroups!==1||a.solverAdoption!=='NOT_AUTHORIZED'||a.engineeringQualified!==false)fail('Actual source hash or exact synthetic geometry custody mismatch');
 const draft=JSON.parse(verified.draftJson),source:Source={fileName:draft.name+'.uxml',sha256:a.sourceSha256,sizeBytes:a.sourceBytes,profile:UXML_PROFILE,assumptions:[],unknownXml:[],synthetic:true};
 const geometry=normalizeGraph(decodeExactLargeBatchXml(sourceXml),source,'large-batch-'+recipe.targetJoints,draft.revision),top=buildSourceSpatialTopology(geometry);
 if(top.sourceSha256!==a.sourceSha256||top.groups.length!==1||top.issues.length||top.repairs.length||top.nodes.length!==a.workingNodes||top.edges.length!==a.workingEdges)fail('Exact source working topology changed');
 const nodesById=new Map(top.nodes.map(n=>[n.id,n])),bySegment=new Map<string,SpatialEdge[]>(),comp=new Map(geometry.components.map(c=>[c.id,c])),deg=new Map(top.nodes.map(n=>[n.id,0])),alias=new Map<string,string>();
 for(const n of top.nodes){if(n.kind==='station'){if(n.anchors.length||!n.sourceSupports.length)fail('Non-support working station may not be condensed');continue;}const sorted=[...n.anchors].sort();if(!sorted.length)fail('Physical node missing source anchor identity');alias.set(n.id,sorted[0]);}
 if(new Set(alias.values()).size!==alias.size||alias.size!==a.authorJoints)fail('Physical source node alias count mismatch');
 for(const e of top.edges){deg.set(e.from,(deg.get(e.from)??0)+1);deg.set(e.to,(deg.get(e.to)??0)+1);const list=bySegment.get(e.segmentId)??[];list.push(e);bySegment.set(e.segmentId,list);}
 const selected=(id:string)=>request.scope==='FULL_EXACT_BATCH'||SELECTED.has(id),edges:TreeEdge[]=[],condensations:Condensation[]=[],omitted=new Set<string>(),componentIds=new Set<string>();
 const area=(x:number)=>Math.PI*(x/1000)**2/4;
 // Physical node IDs are canonical sorted source anchor aliases; support-only
 // working stations are exactly condensed along a homogeneous unsplit pipe.
 for(const s of geometry.segments.filter(s=>s.kind==='PIPE_AXIS')){
  const c=comp.get(s.componentId);if(!c||c.kind!=='PIPE'||!c.section||c.section.basis!=='engineeringGeometry'||!positive(c.section.idMm)||!positive(s.lengthMm)||!s.straightEligible)fail('Unqualified exact pipe source geometry');
  const list=bySegment.get(s.id);if(!list?.length)fail('Exact pipe axis omitted from working tree');
  let length=0;const stations:string[]=[],supportRows:string[]=[];
  for(let k=0;k<list.length;k++){const e=list[k];if(e.kind!=='PIPE_AXIS'||e.componentId!==c.id||!positive(e.lengthMm)||!e.sectionMm||!near(e.sectionMm.odMm,c.section.odMm)||!near(e.sectionMm.wallMm,c.section.wallMm))fail('Nonuniform or non-pipe working split');
   length+=e.lengthMm;if(k){if(list[k-1].to!==e.from)fail('Pipe split order/custody mismatch');const n=nodesById.get(e.from);if(!n||n.kind!=='station'||deg.get(n.id)!==2||n.anchors.length||!n.sourceSupports.length||omitted.has(n.id))fail('Only degree-two structural support station condensation allowed');omitted.add(n.id);stations.push(n.id);supportRows.push(...n.sourceSupports.map(v=>v.rowId));}}
  const from=alias.get(list[0].from),to=alias.get(list[list.length-1].to);if(!from||!to||!near(length,s.lengthMm))fail('Pipe source length/terminal custody mismatch');
  if(selected(c.id)){componentIds.add(c.id);edges.push([s.id,from,to,s.lengthMm/1000,area(c.section.idMm),r.density_kg_m3,r.sound_speed_m_s]);if(stations.length)condensations.push({sourceSegmentId:s.id,sourceWorkingEdges:list.map(e=>e.id),omittedWorkingStations:stations,physicalLengthMm:s.lengthMm,supportRowIds:supportRows});}
 }
 if(omitted.size!==a.supportRows||a.workingNodes-omitted.size!==a.authorJoints)fail('Support-only acoustic series condensation count mismatch');
 // The ideal tee review is explicitly stated and consumes only exact source
 // centre-to-port lengths and equal main/branch source sections, not vendor equivalence.
 for(const c of geometry.components.filter(c=>c.kind==='TEE')){
  if(!c.section||!c.branchSection||c.section.basis!=='engineeringGeometry'||c.branchSection.basis!=='engineeringGeometry'||!positive(c.section.idMm)||!near(c.section.idMm,c.branchSection.idMm))fail('Tee unequal/missing reviewed source bore cannot use ideal equal-section model');
  for(const role of ['EP1','EP2','BP']){const id=c.id+':'+role,list=bySegment.get(id),e=list?.[0];if(list?.length!==1||!e||e.kind!=='TEE_LEG'||e.componentId!==c.id||!positive(e.lengthMm))fail('Exact tee leg missing');
   const from=alias.get(e.from),to=alias.get(e.to);if(!from||!to)fail('Tee port alias missing');
   if(selected(c.id)){componentIds.add(c.id);edges.push([id,from,to,e.lengthMm/1000,area(c.section.idMm),r.density_kg_m3,r.sound_speed_m_s]);}
  }
 }
 if(geometry.components.some(c=>!['PIPE','TEE','SUPPORT'].includes(c.kind)))fail('Unsupported source acoustic component');
 const retainedIds=new Set(edges.flatMap(e=>[e[1],e[2]])),counts=new Map([...retainedIds].map(k=>[k,0])),nodeArea=new Map<string,number>();
 for(const e of edges){for(const id of [e[1],e[2]]){counts.set(id,(counts.get(id)??0)+1);const a0=nodeArea.get(id);if(a0!==undefined&&!near(a0,e[4]))fail('Unequal acoustic source section outside exact uniform recipe');nodeArea.set(id,e[4]);}}
 const root=top.nodes.find(n=>n.anchors.includes(r.rootAnchor)),rootId=root&&alias.get(root.id);if(!rootId||counts.get(rootId)!==1)fail('Exact synthetic root leaf not in selected scope');
 const terminalIds=[...retainedIds].filter(k=>counts.get(k)===1&&k!==rootId).sort(),mapping=top.nodes.filter(n=>alias.has(n.id)&&retainedIds.has(alias.get(n.id)!)).map(n=>({id:alias.get(n.id)!,workingId:n.id,sourceAnchorIds:[...n.anchors].sort(),pointMm:n.pointMm}));
 if(retainedIds.size!==edges.length+1||retainedIds.size>10000||terminalIds.length!==[...counts.values()].filter(n=>n>2).length+1)fail('Exact retained acoustic tree/cap/terminal coverage mismatch');
 if(request.scope==='FULL_EXACT_BATCH'&&(retainedIds.size!==a.authorJoints||terminalIds.length!==a.freePhysicalEnds-1||componentIds.size!==a.pipeComponents+a.teeComponents))fail('Full actual typed acoustic source coverage mismatch');
 if(request.scope==='FIRST_TEE_CONTROL'&&([...SELECTED].some(id=>!componentIds.has(id))||retainedIds.size!==7||terminalIds.length!==2))fail('First-tee control exact explicit source selection mismatch');
 const nodes:TreeNode[]=[...retainedIds].sort().map(id=>id===rootId?{id,kind:'prescribed_pressure',pressure:r.rootPressure}:counts.get(id)===1?{id,kind:'impedance',impedance:[r.density_kg_m3*r.sound_speed_m_s/nodeArea.get(id)!,0]}:{id,kind:'junction'});
 const tree:TreeInput={mode:'forced_tree',phase:'gas',mean_flow_m_s:0,loss_model:'none',property_basis:r.basis,boundary_basis:'Reviewed explicit root peak pressure and matched passive impedance at each selected exact leaf',geometry_reviewed:true,boundary_reviewed:true,frequency_hz:r.frequency_hz,nodes,edges};
 const result=reviewedAcousticTree(tree);
 return {schema:'CFDEI-R23-exact-source-linked-acoustic/1',engineeringQualified:false,scope:request.scope,sourceSha256:a.sourceSha256,sourceBytes:a.sourceBytes,recipe,recipeSha256:a.recipeSha256,draftSha256:a.draftSha256,review:r,reviewSha256:digest(r),requestSha256:digest(request),sourceScope:a.scope,authorJoints:a.authorJoints,authorWorkingNodes:a.workingNodes,authorWorkingEdges:a.workingEdges,sourceSupportRows:a.supportRows,sourceWorkingSupportStationsCondensed:omitted.size,selectedSupportStationsCondensed:condensations.reduce((sum,x)=>sum+x.omittedWorkingStations.length,0),selectedComponentIds:[...componentIds].sort(),sourceNodeMapping:mapping,sourceSupportCondensations:condensations,explicitPassiveLeafIds:terminalIds,rootId,sourceMappingSha256:digest({sourceNodeMapping:mapping,sourceSupportCondensations:condensations,explicitPassiveLeafIds:terminalIds,rootId}),treeInput:tree,treeInputSha256:digest(tree),result,resultSha256:digest(result),elapsedMs:performance.now()-t,limitations:'Exact synthetic source geometry only; explicitly reviewed ideal equal-section tee and gas, matched passive leaves, no physical vendor fit, no mean flow/loss, no field or operating/engineering authority. Structural support stations are acoustically transparent only in this declared synthetic ideal model; original 10000-node tree cap retained.'};
}
