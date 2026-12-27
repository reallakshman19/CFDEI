// Read-only checks for an imported source and its current working topology.
// Neither a source weight nor a force is converted to an adopted solver mass.
import {rec,type GeometryDraft,type RawRecord} from '../engineering/uxml/model.ts';
import {calculationMethodChecks,type MethodCheck,type ReadinessMethod} from '../engineering/uxml/calculationCheckCatalog.ts';
import type {SpatialTopology} from './sourceSpatialTopology.ts';

export type SourceCheckTarget={kind:'node'|'edge';id:string};
export type SourceCheckIssue={code:string;category:'topology'|'weight'|'metadata';message:string;action:string;sourceId?:string;target?:SourceCheckTarget};
export type SourceCheckReport={issues:SourceCheckIssue[];methodChecks:MethodCheck[];connectedGroups:number};
const numeric=(v:unknown):number|undefined=>{
 if(typeof v==='number')return Number.isFinite(v)?v:undefined;
 if(typeof v==='string'&&v.trim()&&Number.isFinite(Number(v)))return Number(v);
 return undefined;
};
const supplied=(v:unknown)=>v!==undefined&&v!==null&&!(typeof v==='string'&&!v.trim());
const txt=(r:RawRecord,k:string)=>typeof r[k]==='string'?String(r[k]).trim():'';

export function checkSourceReadiness(draft:GeometryDraft,topology:SpatialTopology,method:ReadinessMethod):SourceCheckReport{
 const issues:SourceCheckIssue[]=[];
 const firstEdge=new Map<string,string>();for(const e of topology.edges)if(!firstEdge.has(e.componentId))firstEdge.set(e.componentId,e.id);
 const firstNode=new Map<string,string>();for(const n of topology.nodes)for(const s of n.sourceSupports)if(!firstNode.has(s.supportId))firstNode.set(s.supportId,n.id);
 const edges=new Set(topology.edges.map(e=>e.id)),nodes=new Set(topology.nodes.map(n=>n.id));
 const owners=new Map<string,NonNullable<SpatialTopology['issueOwners']>>();
 for(const owner of topology.issueOwners??[]){const prior=owners.get(owner.message)??[];prior.push(owner);owners.set(owner.message,prior)}
 const target=(componentId:string):SourceCheckTarget|undefined=>{const id=firstEdge.get(componentId);return id?{kind:'edge',id}:undefined};
 if(topology.sourceSha256!==draft.source.sha256)issues.push({code:'SOURCE_ID_MISMATCH',category:'metadata',message:'Working topology and source digest differ.',action:'Review source custody and rebuild the working view from the intended source.'});
 if(topology.groups.length>1)issues.push({code:'MULTIPLE_WORKING_GROUPS',category:'topology',message:`The current working topology contains ${topology.groups.length} connected groups.`,action:'Review source connectivity; groups may be independent systems or omit unrepresented geometry. No connection is assumed.'});
 for(const message of topology.issues){
  let location:SourceCheckTarget|undefined;
  for(const owner of owners.get(message)??[]){const node=owner.nodeIds.find(id=>nodes.has(id)),component=owner.componentIds.find(id=>firstEdge.has(id));if(node){location={kind:'node',id:node};break}if(component){location=target(component);break}}
  issues.push({code:'WORKING_TOPOLOGY_ISSUE',category:'topology',message,action:'Inspect the retained source evidence and working topology.',...(location?{target:location}:{})});
 }
 const componentIds=new Set(draft.components.map(c=>c.id));
 const byAnchor=new Map(draft.anchors.map(a=>[a.id,a.componentId]));
 const byPort=new Map(draft.ports.map(p=>[p.id,p.componentId]));
 for(const d of draft.diagnostics){
  const component=(componentIds.has(d.recordId)?d.recordId:undefined)??byAnchor.get(d.recordId)??byPort.get(d.recordId);
  const node=firstNode.get(d.recordId),location=node?{kind:'node' as const,id:node}:component?target(component):undefined;
  issues.push({code:'SOURCE_DIAGNOSTIC',category:'metadata',message:`Source ${d.severity}: ${d.code}${d.recordId?' · '+d.recordId:''} · ${d.field}`,action:d.fix||'Review the original source diagnostic.',...(location?{target:location}:{})});
 }
 for(const c of draft.components){
  if(c.kind==='SUPPORT')continue;
  const a=rec(c.raw.rawAttributes),derived=rec(c.raw.derived),eng=rec(derived.engineeringAttributes),dim=rec(derived.dimensions),location=target(c.id);
  const locationPart={sourceId:c.id,...(location?{target:location}:{})};
  if(c.kind==='PIPE'){
   if(!c.section)issues.push({code:'PIPE_SECTION_UNDECLARED',category:'metadata',message:`${c.id} has no qualified source OD and wall section.`,action:'Review source section dimensions; do not infer a pipe mass.',...locationPart});
   const density=a['MATERIAL-DENSITY-KG-M3']??eng['MATERIAL-DENSITY-KG-M3'];
   if(!numeric(density)||numeric(density)!<=0)issues.push({code:'PIPE_MATERIAL_DENSITY_UNDECLARED',category:'weight',message:`${c.id} has no positive declared material density.`,action:'Review material and density before any calculation that needs pipe mass; no density is assumed.',...locationPart});
   // Pipe mass may be section/density-based without a separately declared
   // dry mass. If the source explicitly states weight/mass, still check it.
  }
  const dryInputs=[a['DRY-MASS-KG'],eng['DRY-MASS-KG']].filter(supplied),dryValues=dryInputs.map(numeric);
  const sourceWeights=[a.WEIGHT,dim.weightKg].filter(supplied),force=supplied(a['CII-RIGID-WEIGHT-N']);
  const weightUnit=txt(draft.graph.units,'weight').toUpperCase(),unconfirmedUnit=supplied(a.WEIGHT)&&weightUnit!=='KG';
  if(dryInputs.length===0){
   // An ordinary pipe without source weights may use reviewed section/density
   // later; don't falsely require a redundant explicit mass on every pipe.
   // A present source weight or force is never treated as that mass.
   if(c.kind!=='PIPE'||sourceWeights.length||force){
    const qualifier=unconfirmedUnit?' A source WEIGHT is recorded without a confirmed KG unit; its dry-mass basis is not established here.':sourceWeights.length?' A source weight is recorded; its dry-mass basis is not established here.':force?' A CII force value in N is recorded and is not converted here.':'';
    issues.push({code:'DRY_MASS_NOT_DECLARED',category:'weight',message:`${c.id} (${c.kind}) has no explicit DRY-MASS-KG.${qualifier}`,action:'Review source weight, its units, basis and the selected calculation; no mass is assumed.',...locationPart});
   }
  }else if(dryValues.some(v=>v===undefined||v<0)){
   issues.push({code:'DRY_MASS_INVALID',category:'weight',message:`${c.id} has a non-finite or negative declared dry mass.`,action:'Review the original mass and its units.',...locationPart});
  }else if(dryValues.length>1&&dryValues.some(v=>v!==dryValues[0])){
   issues.push({code:'DRY_MASS_CONFLICT',category:'weight',message:`${c.id} has conflicting explicit DRY-MASS-KG source values.`,action:'Reconcile source evidence before using a dry mass.',...locationPart});
  }else if(dryValues[0]===0){
   issues.push({code:'DRY_MASS_ZERO',category:'weight',message:`${c.id} explicitly states zero dry mass.`,action:'Verify that zero is a physical value rather than an absent-data marker.',...locationPart});
  }
  if(unconfirmedUnit&&dryInputs.length)issues.push({code:'SOURCE_WEIGHT_UNIT_UNCONFIRMED',category:'weight',message:`${c.id} has a separate source WEIGHT without a confirmed KG unit; the explicit DRY-MASS-KG is not a conversion of that record.`,action:'Review the original units and weight basis independently; no mass is adopted.',...locationPart});
  if(sourceWeights.some(v=>numeric(v)===undefined||numeric(v)!<0))issues.push({code:'SOURCE_WEIGHT_INVALID',category:'weight',message:`${c.id} has an invalid source WEIGHT or weightKg value.`,action:'Review original source weight and units.',...locationPart});
 }
 // Targets are only attached when the corresponding object is in the *current* graph.
 for(const i of issues)if(i.target&&!(i.target.kind==='node'?nodes:edges).has(i.target.id))delete i.target;
 return {issues,methodChecks:calculationMethodChecks(method),connectedGroups:topology.groups.length};
}
