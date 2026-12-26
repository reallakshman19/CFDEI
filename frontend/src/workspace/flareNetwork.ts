// V2 AIV-A: directed topology and declared source operating cases. No hydraulic,
// attenuation, point power, fatigue or LOF solver. Existing AIV worker is used verbatim.
import {NETWORK_LIMITS,emptyNetworkDocument,networkEngineeringKey,readNetworkDocument,validId,type NetworkDocument,type NetworkEdge,type SourceRef} from "./networkDocument.ts";
import {fullSharedPipingGraph} from './sharedPipingGraph.ts';
import type {GeometryDraft} from "../engineering/uxml/model.ts";
import type {EngineeringResult,FieldValues} from "../engineering/values.ts";
import {csvCell} from "../engineering/csvSafe.ts";
export const FLARE_SCHEMA="CFDEI-flare-network/1" as const;
export const FLARE_LIMITS={sources:20,points:60,cases:20,bytes:5*1024*1024} as const;
export const SOURCE_KEYS=["pressure_basis","reference_pa","up_pa","down_pa","mass_kg_s","temperature_k","molar_mass_kg_kmol","gamma","sonic_factor"] as const;
export type SourceKey=typeof SOURCE_KEYS[number];
export type SourceInputs=Partial<Record<SourceKey,string>>;
export type SourceRow={sourceId:string;state:"unknown"|"inactive"|"active";device:""|"relief-valve"|"control-valve"|"restriction-orifice"|"pressure-reducing"|"other-gas-device";basis:string;inputs:SourceInputs;evidence?:SourceRef;trimDb:string;trimBasis:string};
export type FlareCase={id:string;label:string;reviewed:boolean;rows:SourceRow[]};
export type EdgeReview={edgeId:string;lineId:string;role:""|"branch"|"subheader"|"header"|"vessel-connection";directionReviewed:boolean;odM:string;wallM:string;material:string;basis:string};
export type FlareDocument={schema:typeof FLARE_SCHEMA;revision:number;graph:NetworkDocument;cases:FlareCase[];edgeReviews:EdgeReview[];importNote:string};
export type PathState="resolved"|"missing-length"|"unreviewed-direction"|"disconnected"|"ambiguous"|"cyclic"|"unresolved-target";
export type PathReceipt={status:PathState;edgeIds:string[];distanceM:number|null;reason:string};
export type Relationship={caseId:string;sourceId:string;pointId:string;state:"unknown"|"inactive"|"unreviewed-case"|"active";path:PathReceipt;lof:null;pointPwlDb:null};
export type SourceAssessment={sourceId:string;status:"assessed"|"unassessed"|"inactive"|"unknown";reason:string;inputs:SourceInputs;declaration:SourceRow;result:EngineeringResult|null;solveMs?:number};
export type FlareReceipt={schema:"CFDEI-flare-source-receipt/1";documentId:string;caseId:string;revision:number;engineeringKey:string;inputSha256:string;status:"completed";sources:SourceAssessment[];relationships:Relationship[];pointLof:null;pointPower:null;engineeringQualified:false;scope:"AIV-A source power and topology only"};
const fail=(s:string):never=>{throw Error(s);};
function rec(x:unknown,keys:string[]){if(!x||typeof x!=="object"||Array.isArray(x))fail("Expected flare record");const r=x as Record<string,unknown>;if(Object.keys(r).some(k=>!keys.includes(k)))fail("Unknown flare field; unsupported schema");return r;}
const str=(x:unknown,max=500):string=>typeof x==="string"&&x.length<=max?x:fail("Invalid bounded text");
const id=(x:unknown):string=>validId(x)?x:fail("Invalid stable ID");
const list=(x:unknown,max:number):unknown[]=>Array.isArray(x)&&x.length<=max?x:fail("Flare array limit or type");
const one=<T extends string>(x:unknown,opts:readonly T[]):T=>opts.includes(x as T)?x as T:fail("Invalid declared choice");
const bool=(x:unknown)=>typeof x==="boolean"?x:fail("Explicit boolean required");
const noDup=(a:string[])=>{if(new Set(a).size!==a.length)fail("Duplicate flare identity");};
function ref(x:unknown):SourceRef|undefined{if(x===undefined)return;const r=rec(x,["sha256","locator","revision"]);const sha256=str(r.sha256,64),locator=str(r.locator,200),revision=str(r.revision,200);if(!/^[a-f0-9]{64}$/.test(sha256)||!locator.trim()||!revision.trim())fail("Exact source reference required");return {sha256,locator,revision};}
function sourceRow(x:unknown):SourceRow{const r=rec(x,["sourceId","state","device","basis","inputs","evidence","trimDb","trimBasis"]),raw=rec(r.inputs,[...SOURCE_KEYS]),inputs:SourceInputs={};for(const k of SOURCE_KEYS)if(raw[k]!==undefined)inputs[k]=str(raw[k],100);
 const evidence=ref(r.evidence);return {sourceId:id(r.sourceId),state:one(r.state,["unknown","inactive","active"]),device:one(r.device,["","relief-valve","control-valve","restriction-orifice","pressure-reducing","other-gas-device"]),basis:str(r.basis),inputs,trimDb:str(r.trimDb,100),trimBasis:str(r.trimBasis),...(evidence?{evidence}:{})};}
function edgeReview(x:unknown):EdgeReview{const r=rec(x,["edgeId","lineId","role","directionReviewed","odM","wallM","material","basis"]);const out:EdgeReview={edgeId:id(r.edgeId),lineId:str(r.lineId,200),role:one(r.role,["","branch","subheader","header","vessel-connection"]),directionReviewed:bool(r.directionReviewed),odM:str(r.odM,100),wallM:str(r.wallM,100),material:str(r.material,200),basis:str(r.basis)};
 for(const k of ["odM","wallM"] as const)if(out[k]!==""&&(!out[k].trim()||!Number.isFinite(Number(out[k]))||Number(out[k])<=0))fail("Positive explicit section values required");
 if(out.odM!==""&&out.wallM!==""&&Number(out.odM)<=2*Number(out.wallM))fail("Section wall leaves no bore");
 if(out.directionReviewed&&(!out.lineId.trim()||!out.basis.trim()||/flow direction unresolved/i.test(out.basis)))fail("Reviewed direction requires line and basis");return out;}
export const blankSource=(sourceId:string):SourceRow=>({sourceId,state:"unknown",device:"",basis:"",inputs:{},trimDb:"",trimBasis:""});
export const blankEdge=(edgeId:string):EdgeReview=>({edgeId,lineId:"",role:"",directionReviewed:false,odM:"",wallM:"",material:"",basis:""});
export const points=(g:NetworkDocument)=>[...g.nodes.filter(n=>n.kind==="assessment").map(n=>n.id),...g.attachments.filter(a=>a.kind==="assessment-point").map(a=>a.id)];
export const sources=(g:NetworkDocument)=>g.nodes.filter(n=>n.kind==="source").map(n=>n.id);
export function readFlare(raw:unknown):FlareDocument{
 const r=rec(raw,["schema","revision","graph","cases","edgeReviews","importNote"]);if(r.schema!==FLARE_SCHEMA||typeof r.revision!=="number"||!Number.isSafeInteger(r.revision)||r.revision<0||r.revision>=Number.MAX_SAFE_INTEGER)fail("Invalid flare schema/revision");
 const graph=readNetworkDocument(r.graph),sourceIds=sources(graph),pointIds=points(graph);if(sourceIds.length>FLARE_LIMITS.sources||pointIds.length>FLARE_LIMITS.points)fail("Source or assessment point limit exceeded");
 const cases=list(r.cases,FLARE_LIMITS.cases).map(x=>{const c=rec(x,["id","label","reviewed","rows"]),rows=list(c.rows,FLARE_LIMITS.sources).map(sourceRow);noDup(rows.map(z=>z.sourceId));if(rows.some(z=>!sourceIds.includes(z.sourceId)))fail("Operating source is not a current source node");const label=str(c.label,200);if(!label.trim())fail("Case label required");return {id:id(c.id),label,reviewed:bool(c.reviewed),rows};});
 noDup(cases.map(c=>c.id));const edgeReviews=list(r.edgeReviews,NETWORK_LIMITS.edges).map(edgeReview);noDup(edgeReviews.map(e=>e.edgeId));if(edgeReviews.some(x=>!graph.edges.some(e=>e.id===x.edgeId)))fail("Edge review has no current edge");
 return {schema:FLARE_SCHEMA,revision:r.revision as number,graph,cases,edgeReviews,importNote:str(r.importNote,1000)};
}
export const emptyFlare=(id:string)=>readFlare({schema:FLARE_SCHEMA,revision:0,graph:emptyNetworkDocument(id),cases:[],edgeReviews:[],importNote:"Manual draft; no hydraulic or plant qualification."});
export function parseFlare(s:string){if(new TextEncoder().encode(s).byteLength>FLARE_LIMITS.bytes)fail("Flare document exceeds bounded size");return readFlare(JSON.parse(s));}
export function adoptFlareGraph(d:FlareDocument,g:NetworkDocument):FlareDocument{
 const graph=readNetworkDocument(g);if(graph.documentId!==d.graph.documentId)fail("Graph identity changed; review a full document replacement");if(JSON.stringify(graph)===JSON.stringify(d.graph))return d;
 const engineering=networkEngineeringKey(graph)!==networkEngineeringKey(d.graph),sourceIds=sources(graph),oldEdges=new Map(d.graph.edges.map(e=>[e.id,e]));
 const edgeReviews=d.edgeReviews.filter(e=>graph.edges.some(x=>x.id===e.edgeId)).map(e=>{const a=oldEdges.get(e.edgeId),b=graph.edges.find(x=>x.id===e.edgeId)!;return a?.from===b.from&&a.to===b.to?e:{...e,directionReviewed:false};});
 return readFlare({...d,graph,revision:d.revision+(engineering?1:0),cases:engineering?d.cases.map(c=>({...c,reviewed:false,rows:c.rows.filter(r=>sourceIds.includes(r.sourceId))})):d.cases,edgeReviews});
}
export function editFlareCase(d:FlareDocument,c:FlareCase){const prior=d.cases.find(x=>x.id===c.id);if(JSON.stringify(prior)===JSON.stringify(c))return d;return readFlare({...d,revision:d.revision+1,cases:prior?d.cases.map(x=>x.id===c.id?c:x):[...d.cases,c]});}
export function editFlareEdge(d:FlareDocument,e:EdgeReview){const prior=d.edgeReviews.find(x=>x.edgeId===e.edgeId);if(JSON.stringify(prior)===JSON.stringify(e))return d;return readFlare({...d,revision:d.revision+1,edgeReviews:prior?d.edgeReviews.map(x=>x.edgeId===e.edgeId?e:x):[...d.edgeReviews,e],cases:d.cases.map(c=>({...c,reviewed:false}))});}
const byId=<T>(xs:T[],key:(x:T)=>string)=>[...xs].sort((a,b)=>key(a).localeCompare(key(b)));
export function flareKey(d:FlareDocument,caseId:string){const c=d.cases.find(x=>x.id===caseId);if(!c)fail("Select an operating case");return JSON.stringify({schema:FLARE_SCHEMA,revision:d.revision,graph:JSON.parse(networkEngineeringKey(d.graph)),case:{...c,rows:byId(c!.rows,x=>x.sourceId)},edgeReviews:byId(d.edgeReviews,x=>x.edgeId)},(_,v)=>v&&typeof v==="object"&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))):v);}
export const sha256=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");
export const currentFlareReceipt=(d:FlareDocument,caseId:string,r:FlareReceipt|null)=>!!r&&r.documentId===d.graph.documentId&&r.caseId===caseId&&r.revision===d.revision&&r.engineeringKey===flareKey(d,caseId);
const bad=(status:PathState,reason:string,edgeIds:string[]=[]):PathReceipt=>({status,reason,edgeIds,distanceM:null});
// The unique drawn route is only unique if no unreviewed line, taken in either
// direction, offers another. Another simple route exists exactly when the target
// stays reachable after removing some edge of the drawn route.
function unreviewedAlternative(d:FlareDocument,sourceId:string,target:string,route:string[],terminal:Set<string>):string[]|null{
 const reviewed=new Set(d.edgeReviews.filter(e=>e.directionReviewed).map(e=>e.edgeId));if(d.graph.edges.every(e=>reviewed.has(e.id)))return null;
 const steps=new Map<string,{edgeId:string;to:string}[]>(),add=(from:string,to:string,edgeId:string)=>{if(!terminal.has(from))steps.set(from,[...(steps.get(from)??[]),{edgeId,to}]);};
 for(const e of d.graph.edges){add(e.from,e.to,e.id);if(!reviewed.has(e.id))add(e.to,e.from,e.id);}
 for(const removed of route){
  const via=new Map<string,{node:string;edgeId:string}|null>([[sourceId,null]]),todo=[sourceId];
  while(todo.length&&!via.has(target)){const n=todo.shift()!;for(const s of steps.get(n)??[])if(s.edgeId!==removed&&!via.has(s.to)){via.set(s.to,{node:n,edgeId:s.edgeId});todo.push(s.to);}}
  if(via.has(target)){const found:string[]=[];for(let p=via.get(target);p;p=via.get(p.node))if(!reviewed.has(p.edgeId))found.push(p.edgeId);return found.reverse();}
 }
 return null;
}
export function directedPath(d:FlareDocument,sourceId:string,pointId:string):PathReceipt{
 const g=d.graph,source=g.nodes.find(n=>n.id===sourceId&&n.kind==="source"),point=g.nodes.find(n=>n.id===pointId&&n.kind==="assessment"),attachment=g.attachments.find(a=>a.id===pointId&&a.kind==="assessment-point"),host=attachment?g.edges.find(e=>e.id===attachment.hostEdgeId):undefined;
 if(!source||(!point&&!host))return bad("unresolved-target","Explicit source and assessment identities required");
 const target=point?.id??host!.from,terminal=new Set(g.nodes.filter(n=>n.kind==="boundary"||n.kind==="off-page"||n.kind==="equipment").map(n=>n.id));
 const edges=g.edges.filter(e=>!terminal.has(e.from)),out=new Map<string,NetworkEdge[]>(),incoming=new Map<string,NetworkEdge[]>();
 for(const e of edges){out.set(e.from,[...(out.get(e.from)??[]),e]);incoming.set(e.to,[...(incoming.get(e.to)??[]),e]);}
 const reachable=(seed:string,map:Map<string,NetworkEdge[]>,back:boolean)=>{const seen=new Set([seed]),todo=[seed];while(todo.length){for(const e of map.get(todo.pop()!)??[]){const k=back?e.from:e.to;if(!seen.has(k)){seen.add(k);todo.push(k);}}}return seen;};
 const forward=reachable(sourceId,out,false);if(!forward.has(target)||host&&terminal.has(host.from))return bad("disconnected","No directed reviewed route; off-page and vessel boundaries stop propagation");
 // Relevant path subgraph: every vertex reached from source and able to reach target.
 // Count DAG paths capped at two; refuse cycles, never choose shortest route.
 const back=reachable(target,incoming,true),relevant=new Set([...forward].filter(n=>back.has(n))),degree=new Map([...relevant].map(n=>[n,0]));
 for(const e of edges)if(relevant.has(e.from)&&relevant.has(e.to))degree.set(e.to,degree.get(e.to)!+1);
 const queue=[...degree].filter(([,n])=>n===0).map(([k])=>k),counts=new Map<string,number>([[sourceId,1]]),unique=new Map<string,string[]>([[sourceId,[]]]);let visited=0;
 while(queue.length){const n=queue.shift()!;visited++;for(const e of out.get(n)??[]){if(!relevant.has(e.to))continue;const prev=counts.get(e.to)??0,addition=counts.get(n)??0;counts.set(e.to,Math.min(2,prev+addition));if(prev===0&&addition===1)unique.set(e.to,[...(unique.get(n)??[]),e.id]);degree.set(e.to,degree.get(e.to)!-1);if(degree.get(e.to)===0)queue.push(e.to);}}
 if(visited!==relevant.size)return bad("cyclic","A source-to-assessment cycle is unresolved");
 if((counts.get(target)??0)!==1)return bad("ambiguous","Multiple directed routes; explicit reviewed topology required");
 const ids=[...(unique.get(target)??[]),...(host?[host.id]:[])];
 if(ids.some(id=>g.edges.find(e=>e.id===id)?.lengthM===null))return bad("missing-length","One or more engineering lengths are unresolved",ids);
 if(ids.some(id=>!d.edgeReviews.some(e=>e.edgeId===id&&e.directionReviewed)))return bad("unreviewed-direction","Directed edge requires explicit line and direction review",ids);
 const hidden=unreviewedAlternative(d,sourceId,target,unique.get(target)??[],terminal);
 if(hidden)return bad("unreviewed-direction","A second route is possible through unreviewed line direction: "+hidden.join(", "),ids);
 const distanceM=ids.reduce((sum,id,i)=>sum+(host&&i===ids.length-1?attachment!.stationM:g.edges.find(e=>e.id===id)!.lengthM!),0);
 return {status:"resolved",edgeIds:ids,distanceM,reason:"One directed path, explicit engineering lengths; no attenuation calculated"};
}
export function relationships(d:FlareDocument,caseId:string):Relationship[]{const c=d.cases.find(x=>x.id===caseId);if(!c)return [];return sources(d.graph).flatMap(sourceId=>points(d.graph).map(pointId=>{const row=c.rows.find(r=>r.sourceId===sourceId),state=row?.state==="inactive"?"inactive":row?.state!=="active"?"unknown":!c.reviewed?"unreviewed-case":"active";return {caseId,sourceId,pointId,state,path:directedPath(d,sourceId,pointId),lof:null,pointPwlDb:null};}));}
export function sourceEligibility(c:FlareCase,row:SourceRow):{status:SourceAssessment["status"];reason:string}{
 if(row.state==="inactive")return {status:"inactive",reason:"Explicit inactive source; no worker run"};if(row.state==="unknown")return {status:"unknown",reason:"No declared active state; do not infer simultaneous flow"};
 if(!c.reviewed)return {status:"unassessed",reason:"Explicitly review this operating case first"};
 if(!row.device||!row.basis.trim())return {status:"unassessed",reason:"Device kind and operating data provenance required"};
 return {status:"assessed",reason:"Worker input candidate only"};
}
export const workerInputs=(r:SourceRow):FieldValues=>Object.fromEntries(SOURCE_KEYS.filter(k=>r.inputs[k]!==undefined&&r.inputs[k]!=="").map(k=>[k,r.inputs[k]]));
export function actualSourceResult(row:SourceRow,result:EngineeringResult|null,error="",solveMs?:number):SourceAssessment{
 const metric=result?.values.source_pwl_db;const valid=typeof metric==="number"&&Number.isFinite(metric)&&result?.values.lof===null;
 return {sourceId:row.sourceId,status:valid?"assessed":"unassessed",reason:valid?"Existing AIV source power only":error||result?.warnings.join(" | ")||"Source power unavailable",inputs:row.inputs,declaration:row,result:valid?result:null,...(solveMs!==undefined?{solveMs}:{})};
}
export function sourceCsv(r:FlareReceipt){return [["case_id","source_id","status","declared_state","device_kind","source_pwl_db","sonic_basis","ideal_nozzle","operating_basis","source_sha256","source_locator","source_revision","declared_trim_db_NOT_APPLIED","trim_basis","raw_inputs_json","reason","input_sha256","lof"],...r.sources.map(s=>[r.caseId,s.sourceId,s.status,s.declaration.state,s.declaration.device,s.result?.values.source_pwl_db??null,s.inputs.sonic_factor??"",s.result?.values.ideal_nozzle??null,s.declaration.basis,s.declaration.evidence?.sha256??"",s.declaration.evidence?.locator??"",s.declaration.evidence?.revision??"",s.declaration.trimDb,s.declaration.trimBasis,JSON.stringify(s.inputs),s.reason,r.inputSha256,null])].map(v=>v.map(csvCell).join(",")).join("\r\n")+"\r\n";}
export function relationshipCsv(r:FlareReceipt){return [["case_id","source_id","point_id","case_state","path_state","path_edges","distance_m","reason","point_pwl_db","lof","input_sha256"],...r.relationships.map(x=>[x.caseId,x.sourceId,x.pointId,x.state,x.path.status,x.path.edgeIds.join(" → "),x.path.distanceM,x.path.reason,null,null,r.inputSha256])].map(v=>v.map(csvCell).join(",")).join("\r\n")+"\r\n";}
export function exampleFlare(id:string):FlareDocument{
 const graph=readNetworkDocument({schema:"CFDEI-network-document/1",documentId:id,engineeringRevision:0,presentationRevision:0,nodes:[
 {id:"RV-101",kind:"source",label:"TEST RV-101",position:{x:80,y:80}},{id:"RV-102",kind:"source",label:"TEST RV-102",position:{x:80,y:245}},{id:"J-1",kind:"junction",label:"Subheader junction",position:{x:260,y:160}},{id:"W-1",kind:"assessment",label:"Weld assessment",position:{x:500,y:160}},{id:"W-2",kind:"assessment",label:"Tee assessment",position:{x:620,y:160}},{id:"V-1",kind:"boundary",label:"Vessel boundary",position:{x:710,y:160}}],edges:[{id:"BR-1",from:"RV-101",to:"J-1",label:"Branch 1",lengthM:10},{id:"BR-2",from:"RV-102",to:"J-1",label:"Branch 2",lengthM:13},{id:"HD-1",from:"J-1",to:"W-1",label:"Header",lengthM:28},{id:"HD-2",from:"W-1",to:"W-2",label:"Header continuation",lengthM:7},{id:"HD-3",from:"W-2",to:"V-1",label:"Vessel reach",lengthM:5}],attachments:[]});
 return readFlare({schema:FLARE_SCHEMA,revision:0,graph,edgeReviews:graph.edges.map(e=>({...blankEdge(e.id),lineId:e.id,role:e.id.startsWith("BR")?"branch":e.id==="HD-3"?"vessel-connection":"header",directionReviewed:true,basis:"SYNTHETIC TEST ONLY declared engineering path"})),cases:[{id:"TEST-RELIEF",label:"Synthetic relief case (declare sources explicitly)",reviewed:false,rows:sources(graph).map(sourceId=>({...blankSource(sourceId),device:"relief-valve"}))}],importNote:"SYNTHETIC TEST ONLY 38/41 m paths; fixture starts without operating values or simultaneous sources."});
}
// Adopt only supported explicit segment connectivity. No merging by coordinates,
// direction or source device inferred. Original UXML remains in existing geometry custody.
export function flareFromGeometry(g:GeometryDraft,id:string):FlareDocument{
 const known=new Map(g.anchors.map(a=>[a.id,a])),parent=new Map(g.anchors.map(a=>[a.id,a.id]));
 const find=(x:string):string=>{let n=parent.get(x);if(!n)fail("Missing anchor");while(n!==parent.get(n!))n=parent.get(n!)!;return n!;};
 const ports=new Map(g.ports.map(p=>[p.id,p]));for(const p of g.ports){const q=ports.get(p.connectsTo);if(q?.connectsTo===p.id&&known.has(p.anchorId)&&known.has(q.anchorId))parent.set(find(p.anchorId),find(q.anchorId));}
 const supported=g.segments.filter(s=>s.straightEligible&&s.endMm&&known.has(s.startAnchorId)&&known.has(s.endAnchorId)&&find(s.startAnchorId)!==find(s.endAnchorId));
 const roots=[...new Set(supported.flatMap(s=>[find(s.startAnchorId),find(s.endAnchorId)]))];if(roots.length>NETWORK_LIMITS.nodes||supported.length>NETWORK_LIMITS.edges)fail("Imported topology exceeds bounded graph size");
 const xid=new Map(roots.map((r,i)=>[r,"U-N-"+(i+1)])),coords=roots.map(r=>known.get(r)!.pointMm),minX=Math.min(...coords.map(p=>p.x)),maxX=Math.max(...coords.map(p=>p.x)),minY=Math.min(...coords.map(p=>p.y)),maxY=Math.max(...coords.map(p=>p.y)),scale=Math.max(maxX-minX,maxY-minY,1);
 const ref=(locator:string):SourceRef=>({sha256:g.source.sha256,locator:locator.slice(0,200),revision:String(g.revision)});
 const graph=readNetworkDocument({schema:"CFDEI-network-document/1",documentId:id,engineeringRevision:0,presentationRevision:0,nodes:roots.map(r=>{const a=known.get(r)!;return {id:xid.get(r),kind:"junction",label:r.slice(0,200),position:{x:70+620*(a.pointMm.x-minX)/scale,y:60+260*(a.pointMm.y-minY)/scale},source:ref("Anchor "+r)};}),edges:supported.map((s,i)=>({id:"U-E-"+(i+1),label:s.id.slice(0,200),from:xid.get(find(s.startAnchorId)),to:xid.get(find(s.endAnchorId)),lengthM:typeof s.lengthMm==="number"&&s.lengthMm>0?s.lengthMm/1000:null,source:ref("Segment "+s.id)})),attachments:[]});
 const edgeReviews=supported.map((s,i)=>({...blankEdge("U-E-"+(i+1)),odM:s.section?String(s.section.odMm/1000):"",wallM:s.section?String(s.section.wallMm/1000):"",basis:"Source segment "+s.id.slice(0,400)+"; flow direction unresolved"}));
 return readFlare({schema:FLARE_SCHEMA,revision:0,graph,cases:[],edgeReviews,importNote:"Reviewed UXML straight-segment subset only; "+(g.segments.length-supported.length)+" segments omitted or unresolved. Source orientation not flow direction. Original UXML stays in geometry custody. No source/assessment/vessel tags inferred; review every edge direction and missing continuity."});
}
export function flareFromSharedPiping(g:GeometryDraft,id:string):FlareDocument{
 const model=fullSharedPipingGraph(g,id);return readFlare({schema:FLARE_SCHEMA,revision:0,graph:model.graph,cases:[],edgeReviews:model.reaches.map(r=>({...blankEdge(r.id),lineId:r.line,role:r.kind==='NOZZLE_AXIS'?'vessel-connection':'',material:r.material,odM:r.odM,wallM:r.wallM,basis:r.basis})),importNote:model.note});
}
// Topology inventory only, not a declaration that the required welded points
// are complete. A terminal outside an explicit vessel is unresolved.
export function extentReview(d:FlareDocument,sourceId:string){
 const visited=new Set<string>(),todo=[sourceId],vessels=new Set<string>(),unresolved=new Set<string>(),edgeIds=new Set<string>();
 while(todo.length){const id=todo.pop()!;if(visited.has(id))continue;visited.add(id);const n=d.graph.nodes.find(x=>x.id===id);if(!n){unresolved.add(id+": missing node");continue;}
  if(n.kind==="boundary"){vessels.add(id);continue;}if(n.kind==="off-page"||n.kind==="equipment"){unresolved.add(id+": continuation or vessel identity unresolved");continue;}
  const es=d.graph.edges.filter(x=>x.from===id);if(!es.length)unresolved.add(id+": dead end");for(const e of es){edgeIds.add(e.id);if(e.lengthM===null)unresolved.add(e.id+": length unresolved");if(!d.edgeReviews.some(x=>x.edgeId===e.id&&x.directionReviewed))unresolved.add(e.id+": direction unresolved");todo.push(e.to);}
 }
 const degree=new Map([...visited].map(id=>[id,0]));const es=d.graph.edges.filter(e=>edgeIds.has(e.id));for(const e of es)degree.set(e.to,(degree.get(e.to)??0)+1);const q=[...degree].filter(([,n])=>n===0).map(([id])=>id);let count=0;while(q.length){const id=q.shift()!;count++;for(const e of es.filter(x=>x.from===id)){degree.set(e.to,degree.get(e.to)!-1);if(degree.get(e.to)===0)q.push(e.to);}}if(count!==degree.size)unresolved.add("Cyclic downstream connectivity");
 return {sourceId,vessels:[...vessels],unresolved:[...unresolved],edgeIds:[...edgeIds],inventoryQualified:false,status:unresolved.size||!vessels.size?"extent-unresolved":"declared-vessel-reached; inventory unverified"};
}
