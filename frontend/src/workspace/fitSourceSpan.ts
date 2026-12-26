// Source-only selector for one straight pipe. This is a presentation/input
// adapter, not a network solver or an assertion about operating restraints.
import {rec,str,finite,type GeometryDraft,type Segment,type Component} from '../engineering/uxml/model.ts';
import {mapSourceSupports,type SourceSupportRow} from '../engineering/geometry/supportMapping.ts';
import {emptyFitNetwork,readFitNetwork,adoptFitNetworkGraph,blankRestraint,type NetworkModalDraft,type Restraint,type Triple} from './fitNetworkCandidate.ts';
import {readNetworkDocument,NETWORK_LIMITS,type NetworkAttachment,type SourceRef} from './networkDocument.ts';
type Value={value:number|null;basis:string;warning?:string};
export type SourceStation={key:string;stationMm:number;rows:SourceSupportRow[];label:string};
export type SourceSpanOption={segment:Segment;component:Component;line:string;index:number;lengthM:number|null;ratio:number|null;reason:string;eligible:boolean;metal:Value;fluid:Value;fluidName:string;stations:SourceStation[];temperatureC:number|null;insulationMm:number|null;corrosionMm:number|null};
const fail=(m:string):never=>{throw Error(m)};
const positive=(v:unknown)=>finite(v)&&v>0?v:typeof v==='string'&&v.trim()&&Number.isFinite(Number(v))&&Number(v)>0?Number(v):null;
const numeric=(v:unknown)=>finite(v)?v:typeof v==='string'&&v.trim()&&Number.isFinite(Number(v))?Number(v):null;
function explicitPositive(entries:[string,unknown][],label:string):Value{
 const present=entries.filter(([,v])=>v!==undefined&&v!==null);if(!present.length)return {value:null,basis:'',warning:label+' not supplied'};
 const values=present.map(([path,v])=>({path,value:positive(v)}));if(values.some(x=>x.value===null))return {value:null,basis:'',warning:label+' contains an invalid explicit value'};
 const v=values[0]!.value!;if(values.some(x=>Math.abs(x.value!-v)>1e-8*Math.max(1,v)))return {value:null,basis:'',warning:label+' has conflicting explicit source values'};
 return {value:v,basis:values.map(x=>x.path).join(' / ')};
}
function sourceValues(c:Component){const raw=c.raw,attrs=rec(raw.rawAttributes),derived=rec(raw.derived),dims=rec(derived.dimensions),engineering=rec(derived.engineeringAttributes);
 return {metal:explicitPositive([['rawAttributes.MATERIAL-DENSITY-KG-M3',attrs['MATERIAL-DENSITY-KG-M3']],['rawAttributes.materialDensityKgM3',attrs.materialDensityKgM3],['derived.dimensions.materialDensityKgM3',dims.materialDensityKgM3],['derived.engineeringAttributes.MATERIAL-DENSITY-KG-M3',engineering['MATERIAL-DENSITY-KG-M3']]],'Metal density'),fluid:explicitPositive([['rawAttributes.FLUID-DENSITY-KG-M3',attrs['FLUID-DENSITY-KG-M3']],['rawAttributes.fluidDensityKgM3',attrs.fluidDensityKgM3],['derived.engineeringAttributes.FLUID-DENSITY-KG-M3',engineering['FLUID-DENSITY-KG-M3']]],'Fluid density'),fluidName:str(attrs.FLUID)||str(attrs.fluid)||str(engineering.FLUID),temperatureC:numeric(attrs['TEMPERATURE-1']??attrs.temperature1C),insulationMm:numeric(attrs['INSULATION-THICKNESS']??attrs.insulationThickness),corrosionMm:numeric(attrs['CORROSION-ALLOWANCE']??attrs.corrosionAllowanceMm)};
}
export function listFitSourceSpans(g:GeometryDraft):SourceSpanOption[]{
 const supportsBySegment=new Map<string,SourceSupportRow[]>();for(const r of mapSourceSupports(g)){if(r.host){const a=supportsBySegment.get(r.host.segmentId)??[];a.push(r);supportsBySegment.set(r.host.segmentId,a)}}
 const components=new Map(g.components.map((c,i)=>[c.id,{c,i}]));const options:SourceSpanOption[]=[];
 for(const s of g.segments){const a=components.get(s.componentId);if(!a||a.c.kind!=='PIPE'||s.kind!=='PIPE_AXIS')continue;const c=a.c,v=sourceValues(c),lengthM=finite(s.lengthMm)&&s.lengthMm>0?s.lengthMm/1000:null,ratio=lengthM&&s.section?.odMm?lengthM/(s.section.odMm/1000):null;
  let reason='';if(!s.straightEligible||!s.endMm||!lengthM)reason='Physical straight segment is unresolved';else if(!s.section||!finite(s.section.odMm)||!finite(s.section.wallMm)||s.section.odMm<=0||s.section.wallMm<=0||2*s.section.wallMm>=s.section.odMm)reason='Physical OD/wall missing or invalid';else if(s.startAnchorId.length>185||s.endAnchorId.length>185||s.id.length>185)reason='Source identifier exceeds exact modal reference limit';else if(ratio!==null&&ratio<10)reason='L/OD < 10: outside continuous EB candidate scope';
  const rows=(supportsBySegment.get(s.id)??[]).filter(r=>r.host&&r.host.stationMm>=0&&r.host.stationMm<=(s.lengthMm??0));const groups:SourceStation[]=[];
  for(const r of rows){const at=r.host!.stationMm,existing=groups.find(x=>Math.abs(x.stationMm-at)<1e-6);if(existing)existing.rows.push(r);else groups.push({key:'station-'+groups.length,stationMm:at,rows:[r],label:''})}
  for(const q of groups)q.label=q.rows.map(r=>r.rowId+' '+r.sourceKind).join(' / ');
  options.push({segment:s,component:c,line:str(c.raw.pipelineRef)||str(rec(c.raw.rawAttributes)['PIPELINE-REFERENCE'])||'No source line tag',index:a.i+1,lengthM,ratio,reason,eligible:!reason,...v,stations:groups.sort((x,y)=>x.stationMm-y.stationMm)});
 }
 return options;
}
export function attachSourceSupportsToFitDraft(g:GeometryDraft,d:NetworkModalDraft):NetworkModalDraft{
 const spans=listFitSourceSpans(g),bySeg=new Map(spans.map(s=>['Segment '+s.segment.id,s.stations]));
 const attachments:NetworkAttachment[]=[...d.graph.attachments];
 const ref=(locator:string):SourceRef=>({sha256:g.source.sha256,locator:locator.slice(0,200),revision:String(g.revision)});
 for(const edge of d.graph.edges){
  const stations=bySeg.get(edge.source?.locator??'');if(!stations?.length)continue;
  for(const st of stations){
   if(attachments.length>=NETWORK_LIMITS.attachments)break;
   const locator='Support rows '+st.rows.map(r=>r.rowId).join(' | ');
   attachments.push({id:'SRC-'+(attachments.length+1),hostEdgeId:edge.id,stationM:st.stationMm/1000,kind:'support-reference',label:st.label.slice(0,200),source:ref(locator)});
  }
 }
 if(attachments.length===d.graph.attachments.length)return d;
 const nextGraph=readNetworkDocument({...d.graph,attachments});
 const migrated=adoptFitNetworkGraph(d,nextGraph);
 return readFitNetwork({...migrated,restraints:nextGraph.attachments.map(a=>migrated.restraints.find(r=>r.id===a.id)??{...blankRestraint(a.id),basis:a.source?'Carried-over source support reference only; condition and operating engagement require explicit review':''})});
}
export function proposeRestraintFromSupportLabel(label:string):{condition:Restraint['condition'];stiffness:string;note:string}|null{
 const u=label.toUpperCase();
 if(u.includes('ANCHOR'))return {condition:'clamp',stiffness:'',note:'Candidate: source ANCHOR → review clamp (all translation & rotation)'};
 if(u.includes('SPRING')){const m=label.match(/stiffness\s+([\d.]+)/i);return {condition:'spring',stiffness:m?.[1]??'',note:'Candidate: source SPRING → review bilateral spring rate'}}
 if(u.includes('GUIDE')||u.includes('REST')||u.includes('LINESTOP')||u.includes('LIMITSTOP')||u.includes('HOLDDOWN'))return {condition:'pin',stiffness:'',note:'Candidate: source '+u.split(/\s+/)[1]+' → review lateral/transverse pin (non-engaged until checked)'};
 return null;
}
export type SourceSpanChoice={segmentId:string;cutReferences:boolean;sourceStationKeys:string[];mass:''|'dry'|'filled'};
export function draftSelectedSourceSpan(g:GeometryDraft,id:string,choice:SourceSpanChoice):NetworkModalDraft{
 const x=listFitSourceSpans(g).find(s=>s.segment.id===choice.segmentId);if(!x)throw Error('Select an exact source straight pipe');if(!x.eligible)fail(x.reason);if(x.segment.endMm===undefined||x.segment.section===undefined||x.lengthM===null)fail('Source span identity incomplete');
 const s=x.segment,L=x.lengthM!,section=s.section!,start=s.startMm,end=s.endMm!,physicalLength=Math.hypot(end.x-start.x,end.y-start.y,end.z-start.z)/1000;if(Math.abs(physicalLength-L)>1e-7*Math.max(1,L))fail('UXML coordinate separation contradicts source length');
 if(new Set(choice.sourceStationKeys).size!==choice.sourceStationKeys.length||choice.sourceStationKeys.some(k=>!x.stations.some(y=>y.key===k)))fail('Unknown/duplicate source station selection');
 if(!['','dry','filled'].includes(choice.mass))fail('Select mass explicitly');
 const d=emptyFitNetwork(id),ref=(locator:string):SourceRef=>{if(locator.length>200)fail('Source reference exceeds exact identity bound');return {sha256:g.source.sha256,locator,revision:String(g.revision)}};
 const a:NetworkAttachment[]=[],selected=x.stations.filter(y=>choice.sourceStationKeys.includes(y.key));
 for(const q of selected){const locator='Support rows '+q.rows.map(r=>r.rowId).join(' | ');if(locator.length>200)fail('Selected source station has too many evidence rows for an exact reference; choose a manual review instead');a.push({id:'SRC-'+(a.length+1),hostEdgeId:'SOURCE-SPAN',stationM:q.stationMm/1000,kind:'support-reference',label:q.label.slice(0,200),source:ref(locator)})}
 if(choice.cutReferences)for(const [name,station] of [['CUT-START',0],['CUT-END',L]] as const){if(a.some(y=>Math.abs(y.stationM-station)<1e-9))continue;a.push({id:name,hostEdgeId:'SOURCE-SPAN',stationM:station,kind:'support-reference',label:'Diagnostic cut reference — no actual restraint inferred'})}
 const graph=readNetworkDocument({schema:'CFDEI-network-document/1',documentId:id,engineeringRevision:0,presentationRevision:0,nodes:[{id:'A',kind:'boundary',label:'Source EP1',position:{x:100,y:180},source:ref('Anchor '+s.startAnchorId)},{id:'B',kind:'boundary',label:'Source EP2',position:{x:600,y:180},source:ref('Anchor '+s.endAnchorId)}],edges:[{id:'SOURCE-SPAN',from:'A',to:'B',label:x.line.slice(0,180)+' · source pipe',lengthM:L,source:ref('Segment '+s.id)}],attachments:a});
 const b='UXML '+g.source.sha256+' · revision '+g.revision+' · '+s.id;
 const property=(v:Value,label:string)=>v.value===null?{value:'',basis:''}:{value:String(v.value),basis:`${b} · ${label}: ${v.basis}`.slice(0,500)};
 const basis=`${b} · ${section.basis} physical nominal section; independent review required`;
 return readFitNetwork({...d,graph,caseId:`${x.line} · pipe ${x.index} · single source straight span`.slice(0,500),frame:'UXML PSI116 XYZ metres; source '+g.source.sha256+' revision '+g.revision,properties:{od:{value:String(section.odMm/1000),basis},wall:{value:String(section.wallMm/1000),basis},young:{value:'',basis:''},density:property(x.metal,'source metal density kg/m3'),fluidDensity:choice.mass==='filled'?property(x.fluid,'source-declared fluid density kg/m3'):{value:'',basis:''}},coords:[{id:'A',xyz:[String(start.x/1000),String(start.y/1000),String(start.z/1000)] as Triple,basis:`${b} · EP1 source anchor; independent review required`},{id:'B',xyz:[String(end.x/1000),String(end.y/1000),String(end.z/1000)] as Triple,basis:`${b} · EP2 source anchor; independent review required`}],edges:[{id:'SOURCE-SPAN',basis:`${b} · exact source straight pipe; separate cut diagnostic, no actual adjacent continuity inferred`}],mass:choice.mass,massBasis:choice.mass==='dry'?'Selected dry bare nominal-wall metal diagnostic; excludes insulation, fittings and corrosion reduction.':choice.mass==='filled'?'Selected filled bare nominal-wall metal + explicitly reviewed source fluid density diagnostic; excludes insulation, fittings and corrosion reduction.':'',restraints:a.map(y=>({...blankRestraint(y.id),basis:y.source?'Source station reference only; condition, stiffness and actual engagement not inferred':'Independent diagnostic cut; actual connected boundary not established'})),reviewed:false});
}
