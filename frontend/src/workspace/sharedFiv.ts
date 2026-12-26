import {networkEngineeringKey,type NetworkDocument,type NetworkEdge} from './networkDocument.ts';
import {sharedFivSourceBinding,sharedFivProjectionHash,type SharedReach,type SharedFivSourceBinding} from './sharedPipingGraph.ts';
import {bindingSha256,canonicalBinding} from './sourceBindingDigest.ts';
import type {FieldValues,EngineeringResult} from '../engineering/values.ts';
export type FivDeclaration={phase:''|'gas'|'liquid';density:string;velocity:string;viscosity:string;span:string;basis:string;reviewed:boolean;reviewKey?:string};
export const blankFivDeclaration=():FivDeclaration=>({phase:'',density:'',velocity:'',viscosity:'',span:'',basis:'',reviewed:false});
export type SharedFivReceipt={schema:'CFDEI-shared-fiv-screen/2';documentId:string;engineeringRevision:number;sourceSha256:string;edgeId:string;sourceBinding:SharedFivSourceBinding;graphSha256:string;flowReviewKey:string;inputSha256:string;canonicalInput:string;inputs:FieldValues;result:EngineeringResult;engineeringQualified:false;scope:string};
const num=(s:string,label:string,zero=false)=>{const v=Number(s);if(!s.trim()||!Number.isFinite(v)||v<0||!zero&&v===0)throw Error('Explicit '+label+' required');return v};
const mismatch=()=>{throw Error('Select an unchanged exact shared straight-pipe reach; re-adopt changed geometry (immutable source binding unavailable or mismatched)')};
const same=(a:unknown,b:unknown)=>canonicalBinding(a)===canonicalBinding(b);
export function sharedFivContext(graph:NetworkDocument,edge:NetworkEdge|undefined,reach:SharedReach|undefined){
 const b=sharedFivSourceBinding(reach);
 if(!edge||!reach||!b||reach.kind!=='PIPE_AXIS'||edge.id!==reach.id||b.documentId!==graph.documentId||b.edgeId!==edge.id||!edge.source||!same(edge.source,b.sourceRef)||edge.lengthM!==b.lengthM||
  reach.componentId!==b.componentId||reach.material!==b.material||reach.line!==b.line||reach.odM!==b.odM||reach.wallM!==b.wallM||reach.lengthM!==b.lengthM)mismatch();
 const bound=b!,e=edge!;if(bound.projectionSha256!==sharedFivProjectionHash(graph))mismatch();
 const stored=graph.edges.find(x=>x.id===e.id);
 if(graph.edges.filter(x=>x.id===e.id).length!==1||!stored||!same(stored,e))mismatch();
 const [a,z]=bound.endpoints;
 if(!((e.from===a.id&&e.to===z.id)||(e.from===z.id&&e.to===a.id)))mismatch();
 for(const endpoint of bound.endpoints){const node=graph.nodes.find(n=>n.id===endpoint.id);if(graph.nodes.filter(n=>n.id===endpoint.id).length!==1||!node||!same(node.source,endpoint.source))mismatch()}
 return {sourceBinding:bound,graphSha256:bindingSha256(networkEngineeringKey(graph)),edgeOrientation:{from:e.from,to:e.to}};
}
const flowData=(d:FivDeclaration)=>({phase:d.phase,density:d.density,velocity:d.velocity,viscosity:d.viscosity,span:d.span,basis:d.basis});
const reviewKey=(c:ReturnType<typeof sharedFivContext>,d:FivDeclaration)=>bindingSha256(canonicalBinding({sourceBindingSha256:c.sourceBinding.bindingSha256,graphSha256:c.graphSha256,orientation:c.edgeOrientation,review:flowData(d)}));
// Invoked by an explicit review action. An old checkbox/flow review cannot be
// reused after reversal, source re-adoption, geometry edit or engineering undo.
export function reviewSharedFivDeclaration(graph:NetworkDocument,edge:NetworkEdge|undefined,reach:SharedReach|undefined,d:FivDeclaration):FivDeclaration{
 return {...d,reviewed:true,reviewKey:reviewKey(sharedFivContext(graph,edge,reach),d)};
}
export function prepareSharedFiv(graph:NetworkDocument,edge:NetworkEdge|undefined,reach:SharedReach|undefined,d:FivDeclaration){
 const c=sharedFivContext(graph,edge,reach),b=c.sourceBinding;
 if(!d.reviewed||!['liquid','gas'].includes(d.phase)||!d.basis.trim()||d.reviewKey!==reviewKey(c,d))throw Error('Explicit current flow phase, review and unsupported span basis required; review again after a change');
 const span=num(d.span,'reviewed unsupported straight span (m)');if(span>b.lengthM+1e-9)throw Error('Unsupported span exceeds selected exact straight reach; review another span or legacy FIT');
 const od=num(b.odM,'source OD'),wall=num(b.wallM,'source wall');if(od<=2*wall)throw Error('Source nominal section is invalid');
 const inputs:FieldValues={units:'SI',phase:d.phase,od_m:od,wall_m:wall,span_m:span,density_kg_m3:num(d.density,'fluid density'),velocity_m_s:num(d.velocity,'flow velocity',true),...(d.viscosity.trim()||d.phase==='gas'?{viscosity_pa_s:num(d.viscosity,'dynamic viscosity')}:{}),source:'Shared exact source '+b.sourceSha256+' '+b.sourceRef.locator+'; '+d.basis.trim().slice(0,500)};
 const canonicalInput=canonicalBinding({documentId:graph.documentId,engineeringRevision:graph.engineeringRevision,sourceSha256:b.sourceSha256,edgeId:b.edgeId,sourceBinding:b,graphSha256:c.graphSha256,edgeOrientation:c.edgeOrientation,flowReviewKey:d.reviewKey,declaredSpanBasis:'Explicit hypothetical unsupported span; not a verified support-to-support span',inputs});
 return {inputs,canonicalInput,sourceBinding:b,graphSha256:c.graphSha256,flowReviewKey:d.reviewKey!};
}
export function currentSharedFivReceipt(graph:NetworkDocument,edge:NetworkEdge|undefined,reach:SharedReach|undefined,r:SharedFivReceipt|null):boolean{
 if(!r)return false;
 try{const c=sharedFivContext(graph,edge,reach),q=JSON.parse(r.canonicalInput);return r.schema==='CFDEI-shared-fiv-screen/2'&&r.documentId===graph.documentId&&r.engineeringRevision===graph.engineeringRevision&&r.edgeId===edge?.id&&r.sourceSha256===c.sourceBinding.sourceSha256&&r.graphSha256===c.graphSha256&&same(r.sourceBinding,c.sourceBinding)&&r.inputSha256===bindingSha256(r.canonicalInput)&&q.documentId===r.documentId&&q.engineeringRevision===r.engineeringRevision&&q.sourceSha256===r.sourceSha256&&q.edgeId===r.edgeId&&q.graphSha256===r.graphSha256&&q.flowReviewKey===r.flowReviewKey&&same(q.sourceBinding,r.sourceBinding)&&same(q.edgeOrientation,c.edgeOrientation)&&same(q.inputs,r.inputs)&&r.engineeringQualified===false&&typeof r.result.values.governing_lof==='number'&&Number.isFinite(r.result.values.governing_lof)}catch{return false}
}
