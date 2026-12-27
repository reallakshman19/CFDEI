// First actual CommonMethodBinding adapter, limited to reviewed uniform straight
// Euler–Bernoulli modal diagnostics. No EI LOF, engineering qualification, inferred
// restraint, new solver, or automatic transfer from a legacy workspace.
import {captureCommonModel,commonScope,type CommonModel,type CommonObject} from './commonSourceModel.ts';
import {activeCommonCase,blankCommonSection,blankCommonSupport,blankCommonBoundary,canonicalOperating,canonicalSection,canonicalSupport,canonicalBoundary,prepareCommonMethodBinding,completeCommonMethodReceipt,type CommonOperatingDraft,type CommonMethodBinding,type CommonMethodReceipt} from './commonOperatingEvidence.ts';
import {bindingSha256,canonicalBinding} from './sourceBindingDigest.ts';
import {prepareFitNetwork,fitNetworkKey,type NetworkModalDraft,type NetworkModalReceipt,type Triple,type Restraint,type Field,type Coord} from './fitNetworkCandidate.ts';
import {readNetworkDocument,type NetworkAttachment,type NetworkEdge,type NetworkNode,type SourceRef} from './networkDocument.ts';
import {PIPE_MODAL_REVISION,RESIDUAL_LIMIT,CONVERGENCE_LIMIT} from '../engineering/modal/pipeModes.ts';
import {distance,dot,rec,type GeometryDraft,type PointMm} from '../engineering/uxml/model.ts';
import {buildSourceSpatialTopology,type SpatialTopology,type SpatialEdge,type SpatialNode} from './sourceSpatialTopology.ts';

export const COMMON_CANVAS_FAMILIES=['FIT','FIP','AIV','TW','SBC','TRANS','CAV_FLASH'] as const;
export type CommonCanvasFamily=typeof COMMON_CANVAS_FAMILIES[number];
export const COMMON_FIT_METHOD='FIT continuous straight EB modal diagnostic';
export const COMMON_FIT_METHOD_VERSION='TK-R02/1';
export type FitBuildIdentity={buildId:string;workerAsset:string;workerSha256:string};
export type FitPlaneReview={plane:Triple;basis:string;reviewed:boolean};
export type EdgeJoin={workingEdgeId:string;graphEdgeId:string;componentId:string;segmentId:string;objectId:string;startStationM:number;endStationM:number};
export type FitPrepared={binding:CommonMethodBinding;draft:NetworkModalDraft;edgeJoins:EdgeJoin[];build:FitBuildIdentity;plane:FitPlaneReview};
export type CommonFitResult={schema:'CFDEI-common-fit-diagnostic/1';binding:CommonMethodBinding;receipt:CommonMethodReceipt;workerReceipt:NetworkModalReceipt;edgeJoins:EdgeJoin[];build:FitBuildIdentity;plane:FitPlaneReview};
export type CommonCanvasEvidence={identity:CommonModel['identity'];caseId:string;caseName:string;draftRevision:number;caseRevision:number;methods:Record<CommonCanvasFamily,'NOT_ASSESSED'|'DIAGNOSTIC_ONLY'>;fit:CommonFitResult|null};
const fail=(s:string):never=>{throw Error('REVIEW_REQUIRED: '+s)};
const hash=(v:unknown)=>bindingSha256(canonicalBinding(v));
const equal=(a:unknown,b:unknown)=>canonicalBinding(a)===canonicalBinding(b);
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const within=(a:number,b:number,eps=1e-8)=>Math.abs(a-b)<=eps*Math.max(1,Math.abs(a),Math.abs(b));
const unique=<T>(a:T[])=>[...new Set(a)];
const qualifiedBasis=(v:string)=>!!v.trim()&&!/^(tbd|unknown|none|n\/?a|[-?]+)$/i.test(v.trim());
const unitPlane=(r:FitPlaneReview):PointMm=>{
 if(!r.reviewed||!qualifiedBasis(r.basis)||r.plane.some(v=>!v.trim()||!Number.isFinite(Number(v))))fail('Explicitly review the transverse plane and equivalent support/terminal boundary scope');
 const [x,y,z]=r.plane.map(Number);if(Math.abs(Math.hypot(x,y,z)-1)>1e-7)fail('Plane must be an explicit unit direction');
 return {x,y,z};
};
const checkedBuild=(b:FitBuildIdentity)=>{if(!/^\w[\w.-]{0,79}$/.test(b.buildId)||!/^assets\/fitNetworkCandidateWorker-[\w-]+\.js$/.test(b.workerAsset)||!(/^[a-f0-9]{64}$/).test(b.workerSha256))fail('Verified existing FIT worker asset/build hash required');return PIPE_MODAL_REVISION+'@'+b.workerSha256};
function route(edges:SpatialEdge[],nodes:SpatialNode[]){
 if(!edges.length||edges.length>16||nodes.length!==edges.length+1)fail('Bounded continuous open route, maximum 16 exact pipe edges');
 const adj=new Map(nodes.map(n=>[n.id,[] as SpatialEdge[]]));
 for(const e of edges){if(e.structural!=='pipe'||!adj.has(e.from)||!adj.has(e.to)||!(e.lengthMm>0))fail('Only represented straight pipe edges; fittings, rigids and unresolved endpoints are not inferred');adj.get(e.from)!.push(e);adj.get(e.to)!.push(e)}
 const terminals=nodes.filter(n=>adj.get(n.id)!.length===1).sort((a,b)=>a.id.localeCompare(b.id));
 if(terminals.length!==2||[...adj.values()].some(e=>e.length>2||!e.length))fail('Branched/cyclic or incomplete route not within this diagnostic');
 const ordered:{edge:SpatialEdge;from:SpatialNode;to:SpatialNode}[]=[],by=new Map(nodes.map(n=>[n.id,n])),seen=new Set<string>();let at=terminals[0];
 while(ordered.length<edges.length){const e=adj.get(at.id)!.find(e=>!seen.has(e.id));if(!e)fail('Disconnected route');seen.add(e!.id);const next=by.get(e!.from===at.id?e!.to:e!.from)!;ordered.push({edge:e!,from:at,to:next});at=next}
 if(at.id!==terminals[1].id)fail('Open route terminal mismatch');
 return ordered;
}
export function prepareCommonFit(d:CommonOperatingDraft,m:CommonModel,g:GeometryDraft,working:SpatialTopology|undefined,plane:FitPlaneReview,build:FitBuildIdentity):FitPrepared{
 const t=working??buildSourceSpatialTopology(g),identity=captureCommonModel(g,t,m.identity.workingRevision).identity;
 if(!equal(m.identity,identity)||!equal(d.identity,identity))fail('STALE exact source or working topology');
 // The first adapter deliberately refuses repaired/hypothetical continuity.
 if(t.repairs.length)fail('Working repairs are geometry evidence only; this first adapter requires unchanged exact source connectivity');
 const c=activeCommonCase(d),s=commonScope(m,c.groupId),p=unitPlane(plane),solverVersion=checkedBuild(build);
 if(s.retainedIssues.length)fail('Retained source issues need independent review; no issue or connection is silently discarded');
 const groups=c.groupId?m.groups.filter(x=>x.id===c.groupId):m.groups;
 if(groups.length!==1)fail('Select exactly one connected source group for this bounded diagnostic');
 const ids=new Set(groups[0].workingNodeIds),nodes=t.nodes.filter(n=>ids.has(n.id)),edges=t.edges.filter(e=>ids.has(e.from)&&ids.has(e.to)),sequence=route(edges,nodes);
 const included=s.objects.filter(x=>x.scope==='INCLUDED').map(x=>x.object);
 const comps=included.filter(o=>o.kind==='component'&&o.sourceComponentKind!=='SUPPORT');
 if(comps.some(o=>o.sourceComponentKind!=='PIPE')||!comps.length||!equal(unique(edges.map(e=>e.componentId)).sort(),comps.map(o=>o.sourceId).sort()))fail('Every included physical component must resolve to exact straight pipe geometry');
 // This uniform beam kernel represents reviewed distributed metal/filled
 // mass only. Source-specific weights must not be silently omitted or added.
 const stated=(v:unknown)=>v!==undefined&&v!==null&&!(typeof v==='string'&&!v.trim());
 for(const o of comps){const raw=g.components.find(x=>x.id===o.sourceId)?.raw,a=rec(raw?.rawAttributes),derived=rec(raw?.derived),eng=rec(derived.engineeringAttributes),dim=rec(derived.dimensions);
  if([a['DRY-MASS-KG'],eng['DRY-MASS-KG'],a.WEIGHT,dim.weightKg,a['CII-RIGID-WEIGHT-N']].some(stated))fail('Source-declared mass/weight on '+o.sourceId+' needs explicit reconciliation with distributed section-density mass; not silently omitted or added')}

 const op=canonicalOperating(c.operating);if(op.phase==='multiphase'||op.insulationMm!==0||op.insulationDensityKgM3!==0)fail('Multiphase or insulation mass not represented by this first uniform EB diagnostic');
 const sections=comps.map(o=>({o,sec:canonicalSection(c.sections[o.id]??blankCommonSection(),op.temperatureC)})),sec=sections[0].sec;
 if(sections.some(x=>!within(x.sec.odMm,sec.odMm)||!within(x.sec.netWallMm,sec.netWallMm)||!within(x.sec.youngPa,sec.youngPa)||!within(x.sec.densityKgM3,sec.densityKgM3)))fail('Reviewed actual section/material mass and E(T) must be uniform across all route members');
 const graphNodes:NetworkNode[]=[],graphEdges:NetworkEdge[]=[],coords:Coord[]=[],joins:EdgeJoin[]=[],attachments:NetworkAttachment[]=[],restraints:Restraint[]=[],objectIds=comps.map(o=>o.id);
 const loc=(locator:string):SourceRef=>({sha256:identity.sourceSha256,locator,revision:String(identity.sourceRevision)});
 const nodeId=new Map<string,string>(),edgeId=new Map<string,string>(),stationByNode=new Map<string,number>();
 const orderedNodes=[sequence[0].from,...sequence.map(x=>x.to)];let station=0;
 for(let i=0;i<orderedNodes.length;i++){
  const n=orderedNodes[i],id='N'+i;nodeId.set(n.id,id);stationByNode.set(n.id,station);
  graphNodes.push({id,kind:i===0||i===orderedNodes.length-1?'boundary':'junction',label:n.id,position:{x:100+i*35,y:180},source:loc(n.id)});
  coords.push({id,xyz:[String(n.pointMm.x/1000),String(n.pointMm.y/1000),String(n.pointMm.z/1000)],basis:'Exact stored UXML working node '+n.id+' XYZ mm converted to m'});
  if(i<sequence.length)station+=sequence[i].edge.lengthMm/1000;
 }
 station=0;
 for(const [i,{edge:e,from,to}] of sequence.entries()){
  const original=g.segments.find(x=>x.id===e.segmentId&&x.componentId===e.componentId),component=comps.find(x=>x.sourceId===e.componentId);
  if(!original?.straightEligible||!original.endMm||!component||!within(distance(from.pointMm,to.pointMm),e.lengthMm))fail('Missing or contradictory physical source/member join');
  const id='E'+i;edgeId.set(e.id,id);graphEdges.push({id,from:nodeId.get(from.id)!,to:nodeId.get(to.id)!,label:e.id,lengthM:e.lengthMm/1000,source:loc(e.segmentId+' / '+e.id)});
  joins.push({workingEdgeId:e.id,graphEdgeId:id,componentId:e.componentId,segmentId:e.segmentId,objectId:component!.id,startStationM:station,endStationM:station+e.lengthMm/1000});station+=e.lengthMm/1000;
 }
 const usedStations=new Set<string>();
 const attachment=(o:CommonObject,n:SpatialNode,condition:Restraint['condition'],stiffness:string,basis:string,hostSegment?:string)=>{
  const matches=sequence.filter(x=>(x.from.id===n.id||x.to.id===n.id)&&(!hostSegment||x.edge.segmentId===hostSegment));
  if(!matches.length)fail('Missing exact source restraint host');
  // At an exact common joint a same-segment upstream/downstream split has
  // one physical station. Use the graph's directed order, not proximity.
  const e=matches[0],st=stationByNode.get(n.id);
  if(st===undefined||usedStations.has(n.id))fail('Competing reviewed restraint declarations at one station; explicit reconciliation required');
  usedStations.add(n.id);const id='R'+attachments.length;
  attachments.push({id,hostEdgeId:edgeId.get(e.edge.id)!,stationM:n.id===e.from.id?0:e.edge.lengthMm/1000,kind:'support-reference',label:o.label.slice(0,200),source:loc(o.sourceId.slice(0,200))});
  restraints.push({id,condition,stiffness,basis:basis.slice(0,500),engaged:true});
 };
 for(const o of included.filter(x=>x.kind==='support')){
  const support=canonicalSupport(c.supports[o.id]??blankCommonSupport(),o),found=nodes.filter(n=>n.sourceSupports.some(x=>x.rowId===o.sourceId));
  if(found.length!==1||!o.pointMm||!within(distance(found[0].pointMm,o.pointMm),0,1e-5)||!o.segmentId)fail('Support row must join one exact represented source station');
  objectIds.push(o.id);
  if(support.engagement==='inactive')continue;
  const axis={x:support.axis[0],y:support.axis[1],z:support.axis[2]};
  if(support.gapMm!==0||Math.abs(Math.abs(dot(p,axis))-1)>1e-7)fail('Only explicitly engaged zero-gap bilateral equivalent restraint aligned with chosen transverse plane supported');
  attachment(o,found[0],support.condition==='spring'?'spring':'pin',support.stiffnessNPerM===null?'':String(support.stiffnessNPerM),'Reviewed common support '+o.sourceId+'; '+support.provenance.basis+'; explicit equivalent transverse translation, rotation remains continuous',o.segmentId!);
 }
 const boundaries=included.filter(x=>x.kind==='boundary');
 if(boundaries.length!==2)fail('Exactly two explicitly reviewed source termini required');
 for(const o of boundaries){
  const boundary=canonicalBoundary(c.boundaries[o.id]??blankCommonBoundary()),n=orderedNodes.find(n=>n.id===(o.sourceRows as {workingNodeId?:string})?.workingNodeId);
  if(!n||!(n.id===orderedNodes[0].id||n.id===orderedNodes[orderedNodes.length-1].id)||o.equipment)fail('Exact terminal source identity required; equipment/nozzle boundary held');
  objectIds.push(o.id);
  if(boundary.mechanical==='diagonal'||boundary.mechanical==='matrix-required')fail('Diagonal/equipment stiffness not represented in this first diagnostic');
  if(boundary.mechanical==='fixed6')attachment(o,n!,'clamp','','Reviewed independent terminal '+o.sourceId+'; '+boundary.provenance.basis);
 }
 const properties=Object.fromEntries(([
  ['od',String(sec.odMm/1000),'Reviewed actual OD'],['wall',String(sec.netWallMm/1000),'Reviewed net actual wall (corrosion deducted)'],
  ['young',String(sec.youngPa),'Reviewed E(T)'],['density',String(sec.densityKgM3),'Reviewed metal density'],
  ['fluidDensity',op.massState==='filled'?String(op.fluidDensityKgM3):'',op.massState==='filled'?'Reviewed filled density':'Reviewed dry empty']
 ] as [Field,string,string][]).map(([k,value,basis])=>[k,{value,basis}])) as NetworkModalDraft['properties'];
 const draft:NetworkModalDraft={schema:'CFDEI-fit-network-modal/1',graph:readNetworkDocument({schema:'CFDEI-network-document/1',documentId:'COMMONFIT-'+identity.modelSha256.slice(0,20),engineeringRevision:d.revision,presentationRevision:0,nodes:graphNodes,edges:graphEdges,attachments}),
 caseId:c.id,frame:'Exact UXML PSI116 XYZ, metres; source '+identity.sourceSha256,plane:[...plane.plane],planeBasis:plane.basis,mass:op.massState,massBasis:'Reviewed common '+op.massState+' case; excludes pressure, flow coupling and insulation',properties,coords,edges:graphEdges.map(e=>({id:e.id,basis:'Exact retained straight source member '+e.source!.locator})),restraints,reviewed:true};
 // Existing unchanged numerical adapter is the final domain/geometry authority.
 prepareFitNetwork(draft);
 const binding=prepareCommonMethodBinding(d,m,{mechanism:'FIT',method:COMMON_FIT_METHOD,methodVersion:COMMON_FIT_METHOD_VERSION,solverVersion,adapterSourceSha256:identity.sourceSha256,adapterGeometrySha256:identity.workingGeometrySha256,objectIds:unique(objectIds),input:{workerCanonicalInput:fitNetworkKey(draft),edgeJoins:joins,build,plane}});
 return {binding,draft,edgeJoins:joins,build,plane:structuredClone(plane)};
}
export function completeCommonFit(d:CommonOperatingDraft,m:CommonModel,current:FitPrepared,started:FitPrepared,worker:NetworkModalReceipt):CommonFitResult{
 if(!equal(current.binding,started.binding)||!equal(current.edgeJoins,started.edgeJoins)||!equal(current.build,started.build))fail('STALE: returned FIT result belongs to a different case/source/scope');
 const key=fitNetworkKey(current.draft),r=worker.result,sol=r?.solution;
 if(worker.schema!=='CFDEI-fit-network-modal-receipt/1'||worker.engineeringQualified!==false||worker.canonicalInput!==key||worker.inputSha256!==bindingSha256(key)||worker.resultSha256!==bindingSha256(JSON.stringify(r)))fail('Exact returned worker request/result hash mismatch');
 if(!r||r.engineeringQualified!==false||r.designAuthority!==false||r.engineeringLof!==null||!sol||sol.solverRevision!==PIPE_MODAL_REVISION||!(finite(sol.modeHz)&&sol.modeHz>0)||!finite(sol.residual)||sol.residual<0||sol.residual>RESIDUAL_LIMIT||!finite(sol.convergence)||sol.convergence<0||sol.convergence>CONVERGENCE_LIMIT||!Array.isArray(sol.mesh)||!sol.mesh.length)fail('Returned bounded numerical result fails actual solver/domain/convergence authority');
 const expected=prepareFitNetwork(current.draft),scenario=expected.scenario;
 const {odM:D,wallM:t}=scenario.sectionSI,inner=D-2*t,A=Math.PI*(D*D-inner*inner)/4,I=Math.PI*(D**4-inner**4)/64,metal=A*scenario.materialSI.metalDensityKgM3,fluid=scenario.massBasis.kind==='filled'?Math.PI*inner*inner/4*scenario.massBasis.fluidDensityKgM3!:0;
 if(!sol.section||!sol.mass||!([sol.section.idM,sol.section.areaM2,sol.section.inertiaM4,sol.mass.metalKgM,sol.mass.fluidKgM,sol.mass.totalKgM].every(finite))||!within(sol.section.idM,inner)||!within(sol.section.areaM2,A)||Math.abs(sol.section.inertiaM4-I)>1e-8*Math.max(I,1e-12)||!within(sol.mass.metalKgM,metal)||!within(sol.mass.fluidKgM,fluid)||!within(sol.mass.totalKgM,metal+fluid))fail('Returned sectional or linear mass basis does not match the exact reviewed inputs');
 const mesh=sol.mesh,L=scenario.span.lengthM;
 if(mesh.length!==3||mesh.some((level,i)=>!Number.isInteger(level.elements)||level.elements<1||level.elements>64||!Number.isInteger(level.freeDofs)||level.freeDofs<1||!(finite(level.modeHz)&&level.modeHz>0)||!(finite(level.residual)&&level.residual>=0&&level.residual<=RESIDUAL_LIMIT)||level.nodesM.length!==level.elements+1||level.normalizedDisplacement.length!==level.nodesM.length||!level.nodesM.every((v,j)=>finite(v)&&(j===0||v>level.nodesM[j-1]))||!within(level.nodesM[0],0)||!within(level.nodesM[level.nodesM.length-1]!,L)||!level.normalizedDisplacement.every(v=>finite(v)&&Math.abs(v)<=1+1e-8)||!within(Math.max(...level.normalizedDisplacement.map(Math.abs)),1)||i>0&&level.elements!==2*mesh[i-1].elements))fail('Returned modal mesh, residual or normalized shape is invalid');
 const refinement=Math.max(...mesh.slice(1).map((v,i)=>Math.abs(v.modeHz-mesh[i].modeHz)/v.modeHz));
 if(!within(sol.modeHz,mesh[mesh.length-1].modeHz)||!within(sol.residual,Math.max(...mesh.map(x=>x.residual)))||!within(sol.convergence,refinement))fail('Returned modal refinement metrics disagree with actual mesh levels');
 if(r.frame!==expected.d.frame||!equal(expected.stations,r.stations)||!within(expected.scenario.span.lengthM,r.lengthM)||!equal(expected.scenario.plane,r.plane)||!equal(expected.scenario.span.tangent,r.tangent)||!equal(expected.scenario.restraintsSI.map(({source,...rest})=>rest),r.restraints))fail('Returned physical route, station, plane or restraint identity mismatch');
 const receipt=completeCommonMethodReceipt(d,m,current.binding,{inputSha256:current.binding.inputSha256,solverVersion:checkedBuild(current.build),adapterGeometrySha256:current.binding.adapterGeometrySha256,domain:'VALID_WITHIN_DECLARED_SCOPE',numerical:'VALID',scopeBasis:r.scope,result:{routeFirstModeHz:sol.modeHz,mode:'global first transverse route mode, not local member frequency or LOF',residual:sol.residual,convergence:sol.convergence,exactNumericalWorkerReceipt:worker}});
 if(receipt.status!=='DIAGNOSTIC_ONLY'||receipt.engineeringResult!==null)fail('No common result may be promoted to engineering authority');
 return {schema:'CFDEI-common-fit-diagnostic/1',binding:current.binding,receipt,workerReceipt:worker,edgeJoins:current.edgeJoins,build:current.build,plane:current.plane};
}
export function currentCommonFit(d:CommonOperatingDraft,m:CommonModel,prepared:FitPrepared|null,result:CommonFitResult|null):CommonFitResult|null{
 if(!prepared||!result)return null;
 try{return equal(completeCommonFit(d,m,prepared,prepared,result.workerReceipt),result)?result:null}catch{return null}
}
export function canvasCommonEvidence(d:CommonOperatingDraft,m:CommonModel,prepared:FitPrepared|null,result:CommonFitResult|null,dirty=false):CommonCanvasEvidence|null{
 if(!equal(d.identity,m.identity)||dirty)return null;const c=activeCommonCase(d),fit=currentCommonFit(d,m,prepared,result);
 const methods=Object.fromEntries(COMMON_CANVAS_FAMILIES.map(f=>[f,f==='FIT'&&fit?'DIAGNOSTIC_ONLY':'NOT_ASSESSED'])) as CommonCanvasEvidence['methods'];
 return {identity:m.identity,caseId:c.id,caseName:c.name,draftRevision:d.revision,caseRevision:c.revision,methods,fit};
}
/** Separate renderer admission checks; source/repair revision is validated independently
 * of the common editor's state. View, zoom and selection do not appear in the key. */
export function matchCanvasCommonEvidence(e:CommonCanvasEvidence|null|undefined,g:GeometryDraft,t:SpatialTopology,revision:number):CommonCanvasEvidence|null{
 if(!e||e.identity.sourceSha256!==g.source.sha256||e.identity.workingRevision!==revision)return null;
 try{if(!equal(e.identity,captureCommonModel(g,t,revision).identity))return null;
  const f=e.fit;if(f){const {canonicalInput,inputSha256,...fields}=f.binding;
   if(canonicalBinding(fields)!==canonicalInput||bindingSha256(canonicalInput)!==inputSha256||f.edgeJoins.some(j=>j.objectId!=='component:'+j.componentId||!f.binding.objectIds.includes(j.objectId)))return null;
   if(e.methods.FIT!=='DIAGNOSTIC_ONLY'||f.binding.method!==COMMON_FIT_METHOD||f.binding.methodVersion!==COMMON_FIT_METHOD_VERSION||f.binding.solverVersion!==checkedBuild(f.build)||f.binding.sourceSha256!==e.identity.sourceSha256||(f.binding.input as {workerCanonicalInput?:unknown}).workerCanonicalInput!==f.workerReceipt.canonicalInput||f.binding.caseId!==e.caseId||f.binding.draftRevision!==e.draftRevision||f.binding.modelSha256!==e.identity.modelSha256||f.binding.geometrySha256!==e.identity.workingGeometrySha256||f.receipt.status!=='DIAGNOSTIC_ONLY'||f.receipt.engineeringResult!==null||f.receipt.engineeringQualified!==false||!equal(f.receipt.binding,f.binding)||f.receipt.sourceSha256!==e.identity.sourceSha256||f.receipt.inputSha256!==f.binding.inputSha256||f.receipt.canonicalInput!==f.binding.canonicalInput||bindingSha256(f.binding.canonicalInput)!==f.binding.inputSha256||!equal((f.binding.input as {edgeJoins?:unknown}).edgeJoins,f.edgeJoins)||f.workerReceipt.inputSha256!==bindingSha256(f.workerReceipt.canonicalInput)||f.workerReceipt.resultSha256!==bindingSha256(JSON.stringify(f.workerReceipt.result))||!equal((f.receipt.diagnosticResult as {exactNumericalWorkerReceipt?:unknown})?.exactNumericalWorkerReceipt,f.workerReceipt)||f.receipt.outputSha256!==hash({status:f.receipt.status,domain:f.receipt.domain,numerical:f.receipt.numerical,engineeringResult:f.receipt.engineeringResult,diagnosticResult:f.receipt.diagnosticResult,reason:f.receipt.reason,engineeringQualified:f.receipt.engineeringQualified})||f.edgeJoins.some(j=>!t.edges.some(x=>x.id===j.workingEdgeId&&x.componentId===j.componentId&&x.segmentId===j.segmentId)))return null}
  if((!f&&e.methods.FIT!=='NOT_ASSESSED')||COMMON_CANVAS_FAMILIES.some(k=>k!=='FIT'&&e.methods[k]!=='NOT_ASSESSED'))return null;
  return e;
 }catch{return null}
}
