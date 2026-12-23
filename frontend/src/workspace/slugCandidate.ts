// V14 independent, bounded momentum-flux candidate. No pressure thrust, hydraulic/structural response or LOF.
import {emptyNetworkDocument,readNetworkDocument,networkEngineeringKey,type NetworkDocument} from "./networkDocument.ts";
import {csvCell} from "../engineering/csvSafe.ts";
export type V3=[number,number,number];
export type Mode="static"|"history";
export const fields=["density","bore","velocity","slugLength","dlf"] as const;
export type Field=typeof fields[number];
export type Evidence={value:string;basis:string};
export type Section={id:string;direction:[string,string,string];basis:string};
export type Turn={id:string;role:""|"straight"|"bend";arc:string;basis:string};
export type SlugDraft={schema:"CFDEI-slug-candidate/1";graph:NetworkDocument;caseId:string;frame:string;origin:string;properties:Record<Field,Evidence>;sections:Section[];turns:Turn[];reviewed:boolean;historyReviewed:boolean};
export type Bend={id:string;upstream:string;downstream:string;stationM:number;arcM:number;inDirection:V3;outDirection:V3;angleDeg:number;forceN:V3;magnitudeN:number;history:null|{arrivalS:number;riseEndS:number;plateauEndS:number;departureS:number;samples:{timeS:number;forceN:V3}[]}};
export type SlugResult={mode:Mode;forceSign:"action-on-pipe";frame:string;origin:string;momentumN:number;dlf:number;routeLengthM:number;bends:Bend[];engineeringLof:null;engineeringQualified:false;designAuthority:false;scope:string};
export type SlugReceipt={schema:"CFDEI-slug-candidate-receipt/1";canonicalInput:string;inputSha256:string;resultSha256:string;result:SlugResult;engineeringQualified:false};
const fail=(s:string):never=>{throw Error(s)};
const rec=(x:unknown,ks:readonly string[])=>{if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).some(k=>!ks.includes(k)))fail("Unexpected slug candidate fields");return x as Record<string,unknown>};
const txt=(x:unknown)=>typeof x==="string"&&x.length<=500?x:fail("Bounded text required");
const bool=(x:unknown)=>typeof x==="boolean"?x:fail("Explicit review boolean required");
const positive=(s:string,k:string)=>{if(!s.trim()||!Number.isFinite(Number(s))||Number(s)<=0)fail(k+" must be explicitly positive and finite");return Number(s)};
const number=(s:string,k:string)=>{if(!s.trim()||!Number.isFinite(Number(s)))fail(k+" requires finite declared components");return Number(s)};
const basis=(s:string,k:string)=>{if(!s.trim())fail(k+" evidence basis required");return s};
export const blankSection=(id:string):Section=>({id,direction:["","",""],basis:""});
export const blankTurn=(id:string):Turn=>({id,role:"",arc:"",basis:""});
export const blankProperties=()=>Object.fromEntries(fields.map(k=>[k,{value:"",basis:""}])) as Record<Field,Evidence>;
export function emptySlug(id:string):SlugDraft{return {schema:"CFDEI-slug-candidate/1",graph:emptyNetworkDocument(id),caseId:"",frame:"",origin:"",properties:blankProperties(),sections:[],turns:[],reviewed:false,historyReviewed:false}}
export function readSlug(raw:unknown):SlugDraft{
 const r=rec(raw,["schema","graph","caseId","frame","origin","properties","sections","turns","reviewed","historyReviewed"]);if(r.schema!=="CFDEI-slug-candidate/1")fail("Unsupported slug draft schema");
 const graph=readNetworkDocument(r.graph),p=rec(r.properties,fields),properties=Object.fromEntries(fields.map(k=>{const v=rec(p[k],["value","basis"]);return [k,{value:txt(v.value),basis:txt(v.basis)}]})) as Record<Field,Evidence>;
 if(!Array.isArray(r.sections)||!Array.isArray(r.turns)||r.sections.length!==graph.edges.length||r.turns.length!==graph.nodes.length)fail("Explicit graph evidence inventory must match every node/edge");
 const sections=(r.sections as unknown[]).map(x=>{const a=rec(x,["id","direction","basis"]);if(!Array.isArray(a.direction)||a.direction.length!==3)fail("Three declared direction components required");return {id:txt(a.id),direction:(a.direction as unknown[]).map(txt) as Section["direction"],basis:txt(a.basis)}});
 const turns=(r.turns as unknown[]).map(x=>{const a=rec(x,["id","role","arc","basis"]);if(!["","straight","bend"].includes(String(a.role)))fail("Unsupported turn role");return {id:txt(a.id),role:a.role as Turn["role"],arc:txt(a.arc),basis:txt(a.basis)}});
 for(const [rows,entities] of [[sections,graph.edges],[turns,graph.nodes]] as const){if(new Set(rows.map(x=>x.id)).size!==rows.length||rows.some(x=>!entities.some(e=>e.id===x.id)))fail("Duplicate or missing graph evidence ID");}
 return {schema:"CFDEI-slug-candidate/1",graph,caseId:txt(r.caseId),frame:txt(r.frame),origin:txt(r.origin),properties,sections,turns,reviewed:bool(r.reviewed),historyReviewed:bool(r.historyReviewed)};
}
export function adoptSlugGraph(d:SlugDraft,g:NetworkDocument):SlugDraft{
 const changed=networkEngineeringKey(d.graph)!==networkEngineeringKey(g);
 const old=new Map(d.graph.edges.map(e=>[e.id,e]));
 const sections=g.edges.map(e=>{const before=old.get(e.id);return before&&before.from===e.from&&before.to===e.to&&before.lengthM===e.lengthM?d.sections.find(x=>x.id===e.id)??blankSection(e.id):blankSection(e.id)});
 // Invalidation of turn evidence when adjacent directed connections or explicit physical lengths change.
 const incident=(graph:NetworkDocument,id:string)=>JSON.stringify(graph.edges.filter(e=>e.from===id||e.to===id).map(e=>[e.id,e.from,e.to,e.lengthM]).sort());
 const turns=g.nodes.map(n=>incident(d.graph,n.id)===incident(g,n.id)?d.turns.find(x=>x.id===n.id)??blankTurn(n.id):blankTurn(n.id));
 return {...d,graph:g,sections,turns,reviewed:changed?false:d.reviewed,historyReviewed:changed?false:d.historyReviewed};
}
export function slugKey(d:SlugDraft,mode:Mode){const p=readSlug(d);return JSON.stringify({schema:p.schema,mode,graph:JSON.parse(networkEngineeringKey(p.graph)),caseId:p.caseId,frame:p.frame,origin:p.origin,properties:p.properties,sections:[...p.sections].sort((a,b)=>a.id.localeCompare(b.id)),turns:[...p.turns].sort((a,b)=>a.id.localeCompare(b.id)),reviewed:p.reviewed,historyReviewed:mode==="history"?p.historyReviewed:undefined});}
const norm=(a:V3)=>Math.hypot(...a);
const scale=(a:V3,b:number):V3=>a.map(v=>v*b) as V3;
const dot=(a:V3,b:V3)=>a.reduce((s,v,i)=>s+v*b[i]!,0);
function vector(row:Section):V3{basis(row.basis,row.id+" direction/length");const a=row.direction.map(v=>number(v,row.id+" direction")) as V3;if(Math.abs(norm(a)-1)>1e-6)fail(row.id+" direction must be a declared unit vector (tolerance 1e-6)");return scale(a,1/norm(a))}
export function pathOf(d:SlugDraft){
 const g=d.graph;if(g.nodes.length<3||g.edges.length!==g.nodes.length-1||g.attachments.length)fail("One directed unbranched open route of at least three nodes; no attachments");
 const outgoing=new Map<string,typeof g.edges>(),incoming=new Map<string,typeof g.edges>();
 for(const e of g.edges){outgoing.set(e.from,[...(outgoing.get(e.from)??[]),e]);incoming.set(e.to,[...(incoming.get(e.to)??[]),e]);}
 if(g.nodes.some(n=>(outgoing.get(n.id)?.length??0)>1||(incoming.get(n.id)?.length??0)>1))fail("Branched route unsupported");
 const starts=g.nodes.filter(n=>!incoming.has(n.id)),ends=g.nodes.filter(n=>!outgoing.has(n.id));if(starts.length!==1||ends.length!==1)fail("Single open connected directed route required; no cycle");
 const route:typeof g.edges=[],seen=new Set<string>();let at=starts[0]!.id;while(outgoing.has(at)){if(seen.has(at))fail("Cycle unsupported");seen.add(at);const e=outgoing.get(at)![0]!;if(e.lengthM===null)fail(e.id+" explicit positive straight tangent length required");route.push(e);at=e.to;}
 if(route.length!==g.edges.length||at!==ends[0]!.id)fail("Disconnected route unsupported");return route;
}
export function calculateSlug(raw:SlugDraft,mode:Mode):SlugResult{
 const d=readSlug(raw);if(mode!=="static"&&mode!=="history")fail("Unsupported calculation mode");if(!d.reviewed)fail("Review the current explicit static case");if(mode==="history"&&!d.historyReviewed)fail("Review the separate bounded time-history assumptions");
 basis(d.caseId,"Case ID");basis(d.frame,"Coordinate frame");basis(d.origin,"Origin/direction convention");
 const v=Object.fromEntries(fields.map(k=>{basis(d.properties[k].basis,k);return[k,positive(d.properties[k].value,k)]})) as Record<Field,number>;
 const momentumN=v.density*Math.PI*v.bore**2/4*v.velocity**2,fac=momentumN*v.dlf;if(!Number.isFinite(fac)||fac<=0)fail("Momentum magnitude outside finite bounds");
 const route=pathOf(d);if(d.turns.some(t=>(t.id===route[0]!.from||t.id===route[route.length-1]!.to)&&t.role!==""))fail("Route endpoints have no through-bend declaration");const vectors=route.map(e=>vector(d.sections.find(s=>s.id===e.id)!));
 const bends:Bend[]=[];let stationM=0;
 for(let i=0;i<route.length;i++){const e=route[i]!;stationM+=e.lengthM!;if(i===route.length-1)break;const n=route[i+1]!,r=d.turns.find(x=>x.id===e.to)!;basis(r.basis,r.id+" turn");const u=vectors[i]!,w=vectors[i+1]!,diff=u.map((x,j)=>x-w[j]!) as V3,delta=norm(diff);
 if(r.role==="straight"){if(delta>1e-6)fail(r.id+" straight declaration contradicts directions");if(r.arc.trim()&&Number(r.arc)!==0)fail(r.id+" straight has no bend arc");continue;}
 if(r.role!=="bend"||delta<=1e-6)fail(r.id+" explicit non-straight bend or reviewed straight required");
 const arcM=positive(r.arc,r.id+" bend arc"),angleDeg=Math.acos(Math.max(-1,Math.min(1,dot(u,w))))*180/Math.PI;
 if(v.slugLength<arcM)fail(r.id+" slug shorter than bend arc; full-occupancy bounded model refused");
 const forceN=scale(diff,fac),magnitudeN=norm(forceN);if(!Number.isFinite(magnitudeN))fail("Nonfinite force");
 let history:Bend["history"]=null;if(mode==="history"){
 const arrivalS=stationM/v.velocity,riseEndS=arrivalS+arcM/v.velocity,plateauEndS=arrivalS+v.slugLength/v.velocity,departureS=plateauEndS+arcM/v.velocity;
 if(![arrivalS,riseEndS,plateauEndS,departureS].every(Number.isFinite)||arrivalS<=0||riseEndS<=arrivalS||plateauEndS<riseEndS||departureS<=plateauEndS)fail("Unrepresentable time interval");
 const samples=[{timeS:0,forceN:[0,0,0] as V3},{timeS:arrivalS,forceN:[0,0,0] as V3},{timeS:riseEndS,forceN},...(plateauEndS>riseEndS?[{timeS:plateauEndS,forceN}]:[]),{timeS:departureS,forceN:[0,0,0] as V3}];history={arrivalS,riseEndS,plateauEndS,departureS,samples};
 }
 bends.push({id:r.id,upstream:e.id,downstream:n.id,stationM,arcM,inDirection:u,outDirection:w,angleDeg,forceN,magnitudeN,history});stationM+=arcM;
 }
 if(!Number.isFinite(stationM))fail("Nonfinite route length");
 return {mode,forceSign:"action-on-pipe",frame:d.frame,origin:d.origin,momentumN,dlf:v.dlf,routeLengthM:stationM,bends,engineeringLof:null,engineeringQualified:false,designAuthority:false,scope:mode==="static"?"Declared uniform full-bend momentum flux times DLF only; force on pipe = m-dot (v-in minus v-out). No pressure thrust, stress, fluid impact or code qualification.":"Separate prescribed constant-speed front, linear arc-fill and empty ramps; straight tangent lengths plus explicit bend arcs, no hydraulic propagation or structural response. No CAESAR transfer."};
}
async function hash(s:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,"0")).join("")}
export async function makeSlugReceipt(d:SlugDraft,mode:Mode):Promise<SlugReceipt>{const canonicalInput=slugKey(d,mode),result=calculateSlug(d,mode);return {schema:"CFDEI-slug-candidate-receipt/1",canonicalInput,inputSha256:await hash(canonicalInput),resultSha256:await hash(JSON.stringify(result)),result,engineeringQualified:false}}
export const slugCurrent=(d:SlugDraft,m:Mode,r:SlugReceipt)=>slugKey(d,m)===r.canonicalInput;
export function slugCsv(r:SlugReceipt){const rows:unknown[][]=[["mode","case input SHA256","result SHA256","frame","origin","force sign","bend","station m","bend arc m","angle deg","time s","Fx N","Fy N","Fz N","magnitude N","engineering LOF"],...r.result.bends.flatMap(b=>(b.history?b.history.samples:[{timeS:null,forceN:b.forceN}]).map(s=>[r.result.mode,r.inputSha256,r.resultSha256,r.result.frame,r.result.origin,r.result.forceSign,b.id,b.stationM,b.arcM,b.angleDeg,s.timeS,...s.forceN,norm(s.forceN),null]))];return rows.map(a=>a.map(csvCell).join(",")).join("\r\n")+"\r\n"}
export function exampleSlug(id:string):SlugDraft{
 const d=emptySlug(id),nodes=[{id:"N0",kind:"boundary",label:"Start",position:{x:80,y:100}},{id:"B1",kind:"junction",label:"Bend 1",position:{x:250,y:100}},{id:"B2",kind:"junction",label:"Bend 2",position:{x:250,y:260}},{id:"N3",kind:"boundary",label:"End",position:{x:500,y:260}}];
 const g=readNetworkDocument({...d.graph,nodes,edges:[{id:"E1",from:"N0",to:"B1",label:"Tangent 1",lengthM:10},{id:"E2",from:"B1",to:"B2",label:"Tangent 2",lengthM:20},{id:"E3",from:"B2",to:"N3",label:"Tangent 3",lengthM:15}]});
 const test="Synthetic independent SI demonstration; not plant data";
 return {...d,graph:g,caseId:"TEST-SLUG",frame:"TEST right-handed global XYZ",origin:"TEST +X right, +Y up, +Z normal; SVG schematic not physical geometry",properties:Object.fromEntries(fields.map((k,i)=>[k,{value:["1000","0.1","2","4","2"][i]!,basis:test}])) as SlugDraft["properties"],sections:[{id:"E1",direction:["1","0","0"],basis:test},{id:"E2",direction:["0","1","0"],basis:test},{id:"E3",direction:["-1","0","0"],basis:test}],turns:g.nodes.map(n=>({...blankTurn(n.id),...(n.id.startsWith("B")?{role:"bend" as const,arc:"1",basis:test}:{})}))};
}
