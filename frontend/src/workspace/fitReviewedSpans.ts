// R10 bounded physical support-span evidence. No source support is assumed
// active, no fitting equivalent is invented, and no full vibration response
// or engineering approval is inferred from a turbulence score.
import {buildSourceSpatialTopology,type SpatialEdge,type SpatialNode,type SpatialTopology} from './sourceSpatialTopology.ts';
import type {SourceSupportRow} from '../engineering/geometry/supportMapping.ts';
import {rec,str,sub,norm,unit,dot,distance,type GeometryDraft,type PointMm} from '../engineering/uxml/model.ts';
import {bindingSha256,canonicalBinding} from './sourceBindingDigest.ts';
import {fit} from '../engineering/fit.ts';
import type {EngineeringResult,FieldValues} from '../engineering/values.ts';
export type Plane='X'|'Y'|'Z';
export type SpanSupportReview={condition:'TRANSVERSE_ENGAGED'|'NOT_EFFECTIVE'|'UNREVIEWED';basis:string};
export type SpanReview={caseId:string;plane:Plane;sourceKey:string;chainId:string;rows:Record<string,SpanSupportReview>};
export type ChainStation={nodeId:string;stationMm:number;xyzMm:PointMm;rows:SourceSupportRow[]};
export type FitSourceChain={id:string;sourceKey:string;line:string;material:string;sectionMm:{odMm:number;wallMm:number};edges:{id:string;segmentId:string;componentId:string;lengthMm:number;from:string;to:string}[];stations:ChainStation[];direction:PointMm;lengthMm:number;groupIndex:number;blocked:string[]};
export type FitReviewedSpan={id:string;chainId:string;sourceKey:string;caseId:string;plane:Plane;start:ChainStation;end:ChainStation;lengthMm:number;edgeIds:string[];sourceSegmentIds:string[];supportRowIds:string[];reviews:Record<string,SpanSupportReview>;sectionMm:{odMm:number;wallMm:number};status:'REVIEW_REQUIRED'|'REVIEWED_GEOMETRY';reason:string};
const axis:Record<Plane,PointMm>={X:{x:1,y:0,z:0},Y:{x:0,y:1,z:0},Z:{x:0,y:0,z:1}};
const unique=(a:string[])=>[...new Set(a)].sort();
const supported=new Set(['ANCHOR','REST','HOLDDOWN','GUIDE','AXIS_SIGNED','AXIS_BILATERAL','LIMIT_STOP']);
function geometryKey(g:GeometryDraft,t:SpatialTopology){return bindingSha256(canonicalBinding({source:g.source.sha256,revision:g.revision,geometryId:g.id,nodes:t.nodes.map(n=>({id:n.id,xyz:n.pointMm,anchors:n.anchors,corners:n.corners,supports:n.sourceSupports})),edges:t.edges,issues:t.issues,issueOwners:t.issueOwners??[],groups:t.groups,repairs:t.repairs,materials:g.components.map(c=>({id:c.id,material:rec(c.raw.rawAttributes).MATERIAL??null}))}))}
export function reviewedFitChains(g:GeometryDraft):{sourceKey:string;chains:FitSourceChain[];groupCount:number;unassessedComponentIds:string[]}{
 if(!/^[a-f0-9]{64}$/.test(g.source.sha256))throw Error('Exact saved/imported UXML source SHA-256 required');
 const t=buildSourceSpatialTopology(g),sourceKey=geometryKey(g,t),nodes=new Map(t.nodes.map(n=>[n.id,n])),comp=new Map(g.components.map(c=>[c.id,c])),inc=new Map(t.nodes.map(n=>[n.id,[] as SpatialEdge[]]));
 for(const e of t.edges){inc.get(e.from)?.push(e);inc.get(e.to)?.push(e)}
 const other=(e:SpatialEdge,n:string)=>e.from===n?e.to:e.from;
 const material=(e:SpatialEdge)=>str(rec(comp.get(e.componentId)?.raw.rawAttributes).MATERIAL);
 const valid=(e:SpatialEdge)=>e.structural==='pipe'&&e.kind==='PIPE_AXIS'&&!!e.sectionMm&&e.sectionMm.wallMm>0&&e.sectionMm.odMm>2*e.sectionMm.wallMm&&e.lengthMm>0&&!!e.line&&!!material(e)&&Math.abs(distance(nodes.get(e.from)!.pointMm,nodes.get(e.to)!.pointMm)-e.lengthMm)<1e-5;
 const compatible=(a:SpatialEdge,b:SpatialEdge,j:string)=>valid(a)&&valid(b)&&a.line===b.line&&material(a)===material(b)&&a.sectionMm!.odMm===b.sectionMm!.odMm&&a.sectionMm!.wallMm===b.sectionMm!.wallMm&&dot(unit(sub(nodes.get(other(a,j))!.pointMm,nodes.get(j)!.pointMm)),unit(sub(nodes.get(other(b,j))!.pointMm,nodes.get(j)!.pointMm)))<-1+1e-10;
 const unseen=new Set(t.edges.filter(valid).map(e=>e.id)),chains:FitSourceChain[]=[];
 for(const first of t.edges.filter(valid)){if(!unseen.has(first.id))continue;unseen.delete(first.id);let route=[{e:first,from:first.from,to:first.to}];
  const extend=(left:boolean)=>{while(true){const a=left?route[0]!:route[route.length-1]!,j=left?a.from:a.to,n=nodes.get(j)!,all=inc.get(j)!;if(n.corners.length||n.equipmentTerminal||all.length!==2)break;const b=all.find(x=>x.id!==a.e.id)!;if(!unseen.has(b.id)||!compatible(a.e,b,j))break;unseen.delete(b.id);if(left)route.unshift({e:b,from:other(b,j),to:j});else route.push({e:b,from:j,to:other(b,j)})}};
  extend(true);extend(false);if(route[0]!.from.localeCompare(route[route.length-1]!.to)>0)route=route.reverse().map(x=>({e:x.e,from:x.to,to:x.from}));
  let length=0;const station=(id:string,at:number):ChainStation=>({nodeId:id,stationMm:at,xyzMm:{...nodes.get(id)!.pointMm},rows:structuredClone(nodes.get(id)!.sourceSupports)});const stations=[station(route[0]!.from,0)];for(const x of route){length+=x.e.lengthMm;stations.push(station(x.to,length))}
  const ids=new Set(route.map(x=>x.e.componentId)),ns=new Set(stations.map(x=>x.nodeId)),blocked:string[]=[];
  // Unknown ownership and unresolved supports are not silently filtered. Only
  // known descriptive corner/specialty labels are non-blocking on isolated
  // straight runs ending before these fittings.
  for(const issue of t.issues){if(issue.startsWith('Visual-corner elbow at ')||issue.startsWith('Geometry-only specialty fitting '))continue;const own=(t.issueOwners??[]).filter(x=>x.message===issue);if(!own.length||own.some(o=>!o.componentIds.length&&!o.nodeIds.length||o.componentIds.some(id=>ids.has(id))||o.nodeIds.some(id=>ns.has(id))))blocked.push(issue)}
  const dir=unit(sub(stations[stations.length-1]!.xyzMm,stations[0]!.xyzMm));if(Math.abs(distance(stations[stations.length-1]!.xyzMm,stations[0]!.xyzMm)-length)>1e-5)blocked.push('Route length is not collinear physical separation');
  const es=route.map(x=>({id:x.e.id,segmentId:x.e.segmentId,componentId:x.e.componentId,lengthMm:x.e.lengthMm,from:x.from,to:x.to}));
  chains.push({id:'FIT-CHAIN-'+bindingSha256(canonicalBinding({sourceKey,es})).slice(0,20),sourceKey,line:first.line,material:material(first),sectionMm:{...first.sectionMm!},edges:es,stations,direction:dir,lengthMm:length,groupIndex:t.groups.findIndex(group=>group.includes(stations[0]!.nodeId)),blocked:unique(blocked)});
 }
 const represented=new Set(chains.flatMap(c=>c.edges.map(e=>e.componentId)));return {sourceKey,chains,groupCount:t.groups.length,unassessedComponentIds:g.components.filter(c=>!represented.has(c.id)).map(c=>c.id).sort()};
}
function reviewRow(r:SourceSupportRow,review:SpanSupportReview|undefined,plane:Plane){if(!review||review.condition==='UNREVIEWED'||!review.basis.trim())return false;if(review.condition==='NOT_EFFECTIVE')return true;if(review.condition!=='TRANSVERSE_ENGAGED'||!supported.has(r.family)||!r.host||r.family!=='ANCHOR'&&(!r.sourceDirectionQualified||!r.sourceAxisCandidates.some(d=>Math.abs(dot(unit(d),axis[plane]))>1-1e-9)))throw Error('No reviewed effective transverse source direction for '+r.rowId+'; use full operating structural model');return true}
export function reviewedFitSpans(chain:FitSourceChain,review:SpanReview):FitReviewedSpan[]{
 if(review.chainId!==chain.id||review.sourceKey!==chain.sourceKey||!review.caseId.trim()||!axis[review.plane])throw Error('Explicit current source/case/plane review required');
 if(Math.abs(dot(chain.direction,axis[review.plane]))>1e-9)throw Error('Selected global restraint direction is not transverse to exact pipe axis');
 const known=new Set(chain.stations.flatMap(s=>s.rows.map(r=>r.rowId)));if(Object.keys(review.rows).some(id=>!known.has(id)))throw Error('Stale or unrelated support row review');
 const state=chain.stations.map(s=>({s,complete:s.rows.every(r=>reviewRow(r,review.rows[r.rowId],review.plane)),engaged:s.rows.some(r=>review.rows[r.rowId]?.condition==='TRANSVERSE_ENGAGED'&&reviewRow(r,review.rows[r.rowId],review.plane))}));
 const boundaries=state.filter(x=>x.engaged),out:FitReviewedSpan[]=[];
 for(let i=1;i<boundaries.length;i++){const a=boundaries[i-1]!.s,b=boundaries[i]!.s,interval=state.filter(x=>x.s.stationMm>=a.stationMm&&x.s.stationMm<=b.stationMm),rows=interval.flatMap(x=>x.s.rows),edges=chain.edges.filter(e=>{const j=chain.stations.findIndex(s=>s.nodeId===e.from);return chain.stations[j]!.stationMm>=a.stationMm&&chain.stations[j+1]!.stationMm<=b.stationMm}),length=b.stationMm-a.stationMm,complete=interval.every(x=>x.complete)&&!chain.blocked.length&&length>0&&Math.abs(edges.reduce((n,e)=>n+e.lengthMm,0)-length)<1e-5;
  const reviews=Object.fromEntries(rows.filter(r=>review.rows[r.rowId]).map(r=>[r.rowId,structuredClone(review.rows[r.rowId]!)]));const basis={chainId:chain.id,sourceKey:chain.sourceKey,caseId:review.caseId,plane:review.plane,start:a.nodeId,end:b.nodeId,reviews,edgeIds:edges.map(e=>e.id)};
  out.push({id:'FIT-SPAN-'+bindingSha256(canonicalBinding(basis)).slice(0,20),chainId:chain.id,sourceKey:chain.sourceKey,caseId:review.caseId,plane:review.plane,start:a,end:b,lengthMm:length,edgeIds:edges.map(e=>e.id),sourceSegmentIds:unique(edges.map(e=>e.segmentId)),supportRowIds:rows.map(r=>r.rowId),reviews,sectionMm:chain.sectionMm,status:complete?'REVIEWED_GEOMETRY':'REVIEW_REQUIRED',reason:complete?'Explicit transverse engaged supports; intervening physical support rows reviewed. No stiffness/pressure/damping inference.':chain.blocked.length?chain.blocked.join('; '):'Unreviewed support row or invalid interval; do not skip or infer engagement.'})
 }return out;
}
export type FitFlowReview={phase:'gas'|'liquid'|'';density:string;velocity:string;viscosity:string;actualOdMm:string;actualWallMm:string;sectionBasis:string;flowBasis:string;reviewed:boolean};
const positive=(s:string,label:string,allowZero=false)=>{if(typeof s!=='string'||!s.trim()||!Number.isFinite(Number(s))||Number(s)<0||(!allowZero&&Number(s)===0))throw Error('Explicit '+label+' required');return Number(s)};
export function prepareReviewedFitSpan(chain:FitSourceChain,review:SpanReview,spanId:string,flow:FitFlowReview){
 const s=reviewedFitSpans(chain,review).find(x=>x.id===spanId);if(!s||s.status!=='REVIEWED_GEOMETRY')throw Error('Current reviewed physical support-to-support interval required');
 if(!flow.reviewed||!['gas','liquid'].includes(flow.phase)||!flow.sectionBasis.trim()||!flow.flowBasis.trim())throw Error('Explicit single-phase flow and actual section evidence required');
 const od=positive(flow.actualOdMm,'reviewed actual OD'),wall=positive(flow.actualWallMm,'reviewed actual net wall');if(od<=2*wall)throw Error('Actual bore is not positive');
 const inputs:FieldValues={units:'SI',phase:flow.phase,od_m:od/1000,wall_m:wall/1000,span_m:s.lengthMm/1000,density_kg_m3:positive(flow.density,'density'),velocity_m_s:positive(flow.velocity,'velocity magnitude',true),...(flow.phase==='gas'||flow.viscosity.trim()?{viscosity_pa_s:positive(flow.viscosity,'viscosity')}:{})};
 const canonicalInput=canonicalBinding({sourceKey:chain.sourceKey,span:s,flow,inputs});return {span:s,inputs,canonicalInput,inputSha256:bindingSha256(canonicalInput)};
}
export type ReviewedFitReceipt={schema:'CFDEI-reviewed-fit-span/1';sourceDigest:string;sourceKey:string;request:ReturnType<typeof prepareReviewedFitSpan>;outputSha256:string;result:EngineeringResult;engineeringQualified:false;scope:string};
export function makeReviewedFitReceipt(g:GeometryDraft,chain:FitSourceChain,review:SpanReview,spanId:string,flow:FitFlowReview,result:EngineeringResult):ReviewedFitReceipt{
 const current=reviewedFitChains(g).chains.find(x=>x.id===chain.id);if(!current||canonicalBinding(current)!==canonicalBinding(chain))throw Error('Current exact source chain changed');const request=prepareReviewedFitSpan(current,review,spanId,flow);if(canonicalBinding(result)!==canonicalBinding(fit(request.inputs)))throw Error('Result does not match exact current input');return {schema:'CFDEI-reviewed-fit-span/1',sourceDigest:g.source.sha256,sourceKey:chain.sourceKey,request,outputSha256:bindingSha256(canonicalBinding(result)),result,engineeringQualified:false,scope:'Existing historical EI turbulence screen on explicitly reviewed straight uniform physical support interval, not structural response, pressure, fatigue or plant qualification'};
}
