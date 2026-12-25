import type {NetworkDocument,NetworkEdge} from './networkDocument.ts';
import type {SharedReach} from './sharedPipingGraph.ts';
import type {FieldValues,EngineeringResult} from '../engineering/values.ts';
export type FivDeclaration={phase:''|'gas'|'liquid';density:string;velocity:string;viscosity:string;span:string;basis:string;reviewed:boolean};
export const blankFivDeclaration=():FivDeclaration=>({phase:'',density:'',velocity:'',viscosity:'',span:'',basis:'',reviewed:false});
export type SharedFivReceipt={schema:'CFDEI-shared-fiv-screen/1';documentId:string;engineeringRevision:number;sourceSha256:string;edgeId:string;inputSha256:string;canonicalInput:string;inputs:FieldValues;result:EngineeringResult;engineeringQualified:false;scope:string};
const num=(s:string,label:string,zero=false)=>{const v=Number(s);if(!s.trim()||!Number.isFinite(v)||v<0||!zero&&v===0)throw Error('Explicit '+label+' required');return v};
export function prepareSharedFiv(graph:NetworkDocument,edge:NetworkEdge|undefined,reach:SharedReach|undefined,d:FivDeclaration){
 if(!edge||!reach||reach.kind!=='PIPE_AXIS'||edge.id!==reach.id||!edge.source||edge.lengthM===null||reach.lengthM===null||Math.abs(edge.lengthM-reach.lengthM)>1e-9)throw Error('Select an unchanged exact shared straight-pipe reach; re-adopt changed geometry');
 if(!d.reviewed||!d.phase||!d.basis.trim())throw Error('Explicit flow phase, review and unsupported span basis required');
 const span=num(d.span,'reviewed unsupported straight span (m)');if(span>edge.lengthM+1e-9)throw Error('Unsupported span exceeds selected exact straight reach; review another span or legacy FIT');
 const od=num(reach.odM,'source OD'),wall=num(reach.wallM,'source wall');if(od<=2*wall)throw Error('Source nominal section is invalid');
 const inputs:FieldValues={units:'SI',phase:d.phase,od_m:od,wall_m:wall,span_m:span,density_kg_m3:num(d.density,'fluid density'),velocity_m_s:num(d.velocity,'flow velocity',true),...(d.viscosity.trim()||d.phase==='gas'?{viscosity_pa_s:num(d.viscosity,'dynamic viscosity')}:{}),source:'Shared exact source '+edge.source.sha256+' '+edge.source.locator+'; '+d.basis.trim().slice(0,500)};
 const canonicalInput=JSON.stringify({documentId:graph.documentId,engineeringRevision:graph.engineeringRevision,sourceSha256:edge.source.sha256,edgeId:edge.id,inputs});
 return {inputs,canonicalInput};
}
