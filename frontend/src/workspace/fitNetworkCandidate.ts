// V15 graph-to-existing EB kernel adapter. One continuous collinear, uniform pipe,
// one transverse bending plane, shared rotations across graph nodes. Not a 3D frame.
import {readNetworkDocument,emptyNetworkDocument,networkEngineeringKey,type NetworkDocument} from "./networkDocument.ts";
import {pipeModes,validateScenario,type ModalScenario,type ModalSolution,type ModalRestraint,type Vector} from "../engineering/modal/pipeModes.ts";
import {csvCell} from "../engineering/csvSafe.ts";
import {flareFromGeometry} from "./flareNetwork.ts";
import type {GeometryDraft} from "../engineering/uxml/model.ts";
export const fields=["od","wall","young","density","fluidDensity"] as const;
export type Field=typeof fields[number];export type Triple=[string,string,string];
type Evidence={value:string;basis:string};
export type Coord={id:string;xyz:Triple;basis:string};
export type EdgeReview={id:string;basis:string};
export type Restraint={id:string;condition:""|"pin"|"clamp"|"spring";stiffness:string;basis:string;engaged:boolean;direction?:Triple};
export type NetworkModalDraft={schema:"CFDEI-fit-network-modal/1";graph:NetworkDocument;caseId:string;frame:string;plane:Triple;planeBasis:string;properties:Record<Field,Evidence>;mass:""|"dry"|"filled";massBasis:string;coords:Coord[];edges:EdgeReview[];restraints:Restraint[];reviewed:boolean};
export type NetworkModalResult={scope:string;frame:string;lengthM:number;tangent:Vector;plane:Vector;stations:{nodeId:string;stationM:number;xyz:Vector}[];directionProjection?:{id:string;declaredCondition:string;direction?:Vector;cosine?:number;effectiveCondition:string;effectiveStiffnessNPerM?:number;basis:string}[];restraints:{id:string;stationM:number;condition:string;stiffnessNPerM?:number;basis:string}[];solution:ModalSolution;engineeringLof:null;engineeringQualified:false;designAuthority:false};
export type NetworkModalReceipt={schema:"CFDEI-fit-network-modal-receipt/1";canonicalInput:string;inputSha256:string;resultSha256:string;result:NetworkModalResult;engineeringQualified:false};
const fail=(s:string):never=>{throw Error(s)};
const rec=(x:unknown,ks:readonly string[])=>{if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).some(k=>!ks.includes(k)))fail("Unexpected network modal draft fields");return x as Record<string,unknown>};
const txt=(x:unknown)=>typeof x==="string"&&x.length<=500?x:fail("Bounded text required");
const bool=(x:unknown)=>typeof x==="boolean"?x:fail("Explicit review boolean required");
function triple(x:unknown):Triple{if(!Array.isArray(x)||x.length!==3)fail("Three explicit components required");return (x as unknown[]).map(txt) as Triple}
const number=(s:string,k:string)=>{if(!s.trim()||!Number.isFinite(Number(s)))fail(k+" requires finite explicit SI value");return Number(s)};
const positive=(s:string,k:string)=>{const n=number(s,k);if(n<=0)fail(k+" must be positive");return n};
const basis=(s:string,k:string)=>{if(!s.trim())fail(k+" evidence basis required");return s};
const vector=(a:Triple,k:string):Vector=>({x:number(a[0],k),y:number(a[1],k),z:number(a[2],k)});
const minus=(a:Vector,b:Vector):Vector=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const plus=(a:Vector,b:Vector):Vector=>({x:a.x+b.x,y:a.y+b.y,z:a.z+b.z});
const scale=(a:Vector,k:number):Vector=>({x:a.x*k,y:a.y*k,z:a.z*k});
const norm=(a:Vector)=>Math.hypot(a.x,a.y,a.z);
const dot=(a:Vector,b:Vector)=>a.x*b.x+a.y*b.y+a.z*b.z;
const unit=(a:Vector,k:string)=>{const n=norm(a);if(Math.abs(n-1)>1e-7)fail(k+" must be an explicit unit direction");return scale(a,1/n)};
const blankProperties=()=>Object.fromEntries(fields.map(k=>[k,{value:"",basis:""}])) as NetworkModalDraft["properties"];
export const blankCoord=(id:string):Coord=>({id,xyz:["","",""],basis:""});
export const blankEdge=(id:string):EdgeReview=>({id,basis:""});
export const blankRestraint=(id:string):Restraint=>({id,condition:"",stiffness:"",basis:"",engaged:false});
export function emptyFitNetwork(id:string):NetworkModalDraft{return {schema:"CFDEI-fit-network-modal/1",graph:emptyNetworkDocument(id),caseId:"",frame:"",plane:["","",""],planeBasis:"",properties:blankProperties(),mass:"",massBasis:"",coords:[],edges:[],restraints:[],reviewed:false}}
export function readFitNetwork(raw:unknown):NetworkModalDraft{
 const r=rec(raw,["schema","graph","caseId","frame","plane","planeBasis","properties","mass","massBasis","coords","edges","restraints","reviewed"]);
 if(r.schema!=="CFDEI-fit-network-modal/1"||!["","dry","filled"].includes(String(r.mass)))fail("Unsupported FIT network modal schema/mass basis");
 const graph=readNetworkDocument(r.graph),p=rec(r.properties,fields),properties=Object.fromEntries(fields.map(k=>{const v=rec(p[k],["value","basis"]);return [k,{value:txt(v.value),basis:txt(v.basis)}]})) as NetworkModalDraft["properties"];
 if(!Array.isArray(r.coords)||!Array.isArray(r.edges)||!Array.isArray(r.restraints)||r.coords.length!==graph.nodes.length||r.edges.length!==graph.edges.length||r.restraints.length!==graph.attachments.length)fail("Evidence inventory must match graph");
 const coords=(r.coords as unknown[]).map(x=>{const a=rec(x,["id","xyz","basis"]);return {id:txt(a.id),xyz:triple(a.xyz),basis:txt(a.basis)}});
 const edges=(r.edges as unknown[]).map(x=>{const a=rec(x,["id","basis"]);return {id:txt(a.id),basis:txt(a.basis)}});
 const restraints=(r.restraints as unknown[]).map(x=>{const a=rec(x,["id","condition","stiffness","basis","engaged","direction"]);if(!["","pin","clamp","spring"].includes(String(a.condition)))fail("Unsupported restraint condition");return {id:txt(a.id),condition:a.condition as Restraint["condition"],stiffness:txt(a.stiffness),basis:txt(a.basis),engaged:bool(a.engaged),...(a.direction!==undefined?{direction:triple(a.direction)}:{})}});
 for(const [rows,entities] of [[coords,graph.nodes],[edges,graph.edges],[restraints,graph.attachments]] as const){if(new Set(rows.map(x=>x.id)).size!==rows.length||rows.some(x=>!entities.some(e=>e.id===x.id)))fail("Duplicate or missing graph evidence identity");}
 return {schema:"CFDEI-fit-network-modal/1",graph,caseId:txt(r.caseId),frame:txt(r.frame),plane:triple(r.plane),planeBasis:txt(r.planeBasis),properties,mass:r.mass as NetworkModalDraft["mass"],massBasis:txt(r.massBasis),coords,edges,restraints,reviewed:bool(r.reviewed)};
}
export function adoptFitNetworkGraph(d:NetworkModalDraft,g:NetworkDocument):NetworkModalDraft{
 const changed=networkEngineeringKey(d.graph)!==networkEngineeringKey(g);
 const sameEdge=(id:string)=>{const a=d.graph.edges.find(x=>x.id===id),b=g.edges.find(x=>x.id===id);return a&&b&&a.from===b.from&&a.to===b.to&&a.lengthM===b.lengthM};
 const sameSupport=(id:string)=>{const a=d.graph.attachments.find(x=>x.id===id),b=g.attachments.find(x=>x.id===id);return a&&b&&a.hostEdgeId===b.hostEdgeId&&a.stationM===b.stationM&&a.kind===b.kind&&sameEdge(b.hostEdgeId)};
 return {...d,graph:g,coords:g.nodes.map(n=>d.coords.find(x=>x.id===n.id)??blankCoord(n.id)),edges:g.edges.map(e=>sameEdge(e.id)?d.edges.find(x=>x.id===e.id)??blankEdge(e.id):blankEdge(e.id)),restraints:g.attachments.map(a=>sameSupport(a.id)?d.restraints.find(x=>x.id===a.id)??blankRestraint(a.id):blankRestraint(a.id)),reviewed:changed?false:d.reviewed};
}
export function fitNetworkKey(d:NetworkModalDraft){const p=readFitNetwork(d),sort=<T extends {id:string}>(a:T[])=>[...a].sort((x,y)=>x.id.localeCompare(y.id));return JSON.stringify({...p,graph:JSON.parse(networkEngineeringKey(p.graph)),coords:sort(p.coords),edges:sort(p.edges),restraints:sort(p.restraints)})}
export function orderedRoute(d:NetworkModalDraft){
 const g=d.graph;if(g.nodes.length<2||g.edges.length!==g.nodes.length-1||g.edges.length>16)fail("One directed unbranched open straight route, maximum 16 edges");
 if(g.nodes.some(n=>!["junction","connection","boundary"].includes(n.kind)))fail("Only straight route junction/connection/boundary roles supported; no equipment or off-page termination");
 if(g.attachments.some(a=>a.kind!=="support-reference"))fail("Only explicitly reviewed support-reference attachments supported");
 const out=new Map<string,typeof g.edges>(),inc=new Map<string,typeof g.edges>();for(const e of g.edges){out.set(e.from,[...(out.get(e.from)??[]),e]);inc.set(e.to,[...(inc.get(e.to)??[]),e])}
 if(g.nodes.some(n=>(out.get(n.id)?.length??0)>1||(inc.get(n.id)?.length??0)>1))fail("Branched route unsupported");
 const start=g.nodes.filter(n=>!inc.has(n.id)),end=g.nodes.filter(n=>!out.has(n.id));if(start.length!==1||end.length!==1)fail("Single directed open route required; no cycle");
 const route:typeof g.edges=[];let at=start[0]!.id;const seen=new Set<string>();while(out.has(at)){if(seen.has(at))fail("Cycle unsupported");seen.add(at);const e=out.get(at)![0]!;if(e.lengthM===null||e.lengthM<=0)fail(e.id+" explicitly positive physical length required");route.push(e);at=e.to;}
 if(route.length!==g.edges.length||at!==end[0]!.id)fail("Disconnected route unsupported");return route;
}
// Explicit geometry construction action, never reads drawing coordinates.
export function constructStraightCoordinates(d:NetworkModalDraft,start:Triple,direction:Triple,declaredBasis:string):Coord[]{
 const route=orderedRoute(d),origin=vector(start,"Declared origin xyz m"),axis=unit(vector(direction,"Declared straight axis"),"Declared straight axis");basis(declaredBasis,"Constructed physical centerline");let s=0;const byId=new Map<string,Vector>([[route[0]!.from,origin]]);
 for(const e of route){s+=e.lengthM!;byId.set(e.to,plus(origin,scale(axis,s)))}
 return d.graph.nodes.map(n=>{const p=byId.get(n.id)!;return {id:n.id,xyz:[String(p.x),String(p.y),String(p.z)],basis:declaredBasis+"; explicit straight-axis and declared physical graph lengths"}});
}
// Original source remains available in shared UXML custody. No automatic support,
// material or section adoption, and disconnected/oblique source graph is refused.
export function draftFromUxml(g:GeometryDraft,id:string):NetworkModalDraft{
 const d=emptyFitNetwork(id),graph=flareFromGeometry(g,id).graph;
 return {...d,graph,frame:"UXML stored PSI116 XYZ, metres converted from mm; source "+g.source.sha256,coords:graph.nodes.map(n=>{const a=g.anchors.find(x=>"Anchor "+x.id===n.source?.locator);return a?{id:n.id,xyz:[String(a.pointMm.x/1000),String(a.pointMm.y/1000),String(a.pointMm.z/1000)],basis:"UXML "+g.source.sha256+" "+n.source!.locator+"; requires explicit current route review"}:blankCoord(n.id)}),edges:graph.edges.map(e=>({...blankEdge(e.id),basis:"UXML "+g.source.sha256+" "+e.source?.locator+"; source length/continuity requires explicit current route review"})),restraints:[]};
}
export function prepareFitNetwork(raw:NetworkModalDraft){
 const d=readFitNetwork(raw);if(!d.reviewed)fail("Explicitly review current continuous uniform collinear route, plane and equivalent operating restraints");
 basis(d.caseId,"Case");basis(d.frame,"Physical coordinate frame");basis(d.planeBasis,"Transverse plane");basis(d.massBasis,"Mass basis");if(d.mass==="")fail("Choose dry or filled mass");
 const v=Object.fromEntries(fields.filter(k=>k!=="fluidDensity"||d.mass==="filled").map(k=>{basis(d.properties[k].basis,k);return[k,positive(d.properties[k].value,k)]})) as Record<Field,number>;
 if(d.mass==="dry"&&d.properties.fluidDensity.value.trim())fail("Dry mass cannot include a fluid density");
 const route=orderedRoute(d),coords=new Map(d.coords.map(c=>{basis(c.basis,c.id+" physical coordinate");return [c.id,vector(c.xyz,c.id+" physical coordinate")]}));
 const dx=minus(coords.get(route[0]!.to)!,coords.get(route[0]!.from)!),firstLength=norm(dx);if(firstLength<=0)fail("Coincident physical endpoints");const tangent=scale(dx,1/firstLength),plane=unit(vector(d.plane,"Bending plane"),"Bending plane");if(Math.abs(dot(tangent,plane))>1e-7)fail("Transverse plane must be perpendicular to straight axis");
 let L=0;const stations=[{nodeId:route[0]!.from,stationM:0,xyz:coords.get(route[0]!.from)!}],starts=new Map<string,number>();
 for(const e of route){basis(d.edges.find(x=>x.id===e.id)!.basis,e.id+" straight continuity");const diff=minus(coords.get(e.to)!,coords.get(e.from)!),len=norm(diff);if(Math.abs(len-e.lengthM!)>1e-7*Math.max(1,e.lengthM!))fail(e.id+" physical endpoint separation contradicts declared edge length");if(len<=0||norm(minus(scale(diff,1/len),tangent))>1e-7)fail(e.id+" bend, reversal or oblique axis unsupported; one collinear route only");starts.set(e.id,L);L+=e.lengthM!;stations.push({nodeId:e.to,stationM:L,xyz:coords.get(e.to)!});}
 const projections:{id:string;declaredCondition:string;direction?:Vector;cosine?:number;effectiveCondition:string;effectiveStiffnessNPerM?:number;basis:string}[]=[];
 const restraintsSI:ModalRestraint[]=d.graph.attachments.map(a=>{
  const r=d.restraints.find(x=>x.id===a.id)!;if(!r.engaged||!r.condition)fail(a.id+" explicitly review equivalent bilateral engagement and condition");
  basis(r.basis,a.id+" operating restraint");if(r.condition!=="spring"&&r.stiffness.trim())fail(a.id+" only a spring has explicit stiffness");
  let condition=r.condition as ModalRestraint["condition"],k=r.condition==="spring"?number(r.stiffness,a.id+" stiffness"):undefined;
  if(k!==undefined&&k<0)fail(a.id+" stiffness must be nonnegative");
  let direction:Vector|undefined,cosine:number|undefined;
  if(r.direction){
   direction=unit(vector(r.direction,a.id+" declared restraint direction"),a.id+" restraint direction");
   if(Math.abs(dot(tangent,direction))>1e-7)fail(a.id+" restraint direction must be transverse; axial coupling unsupported");
   cosine=dot(plane,direction);
   if(condition==="clamp")fail(a.id+" directional rotational clamp unsupported; independently declare selected-plane clamp or use translational restriction");
   if(condition==="pin"){
    if(Math.abs(cosine)<1e-7){condition="spring";k=0;}
    else if(Math.abs(Math.abs(cosine)-1)>1e-7)fail(a.id+" oblique rigid restraint couples bending planes; use verified 3D model or explicit equivalent");
   }else k=k!*cosine*cosine;
  }
  projections.push({id:a.id,declaredCondition:r.condition,...(direction?{direction,cosine}:{}),effectiveCondition:condition,...(k!==undefined?{effectiveStiffnessNPerM:k}:{}),basis:r.basis});
  return {id:a.id,stationM:starts.get(a.hostEdgeId)!+a.stationM,condition,stiffnessNPerM:k,basis:r.basis,source:"manual"};
 });
 // Short physical unsupported intervals are excluded for this EB prototype.
 const boundaries=[0,...restraintsSI.filter(r=>r.condition!=="spring"||r.stiffnessNPerM!>0).map(r=>r.stationM).filter(x=>x>0&&x<L),L].sort((a,b)=>a-b);
 if(boundaries.slice(1).some((s,i)=>s-boundaries[i]!<10*v.od))fail("Unsupported span/OD < 10; shear/rotary inertia may matter");
 const scenario:ModalScenario={schema:"CFDEI-pipe-modal-scenario/1",geometryId:d.graph.documentId,geometryRevision:d.graph.engineeringRevision,scenarioRevision:d.graph.engineeringRevision,span:{segmentId:"continuous-reviewed-route",startStationM:0,endStationM:L,lengthM:L,tangent},plane,sectionSI:{odM:v.od,wallM:v.wall},materialSI:{youngPa:v.young,metalDensityKgM3:v.density},massBasis:d.mass==="dry"?{kind:"dry"}:{kind:"filled",fluidDensityKgM3:v.fluidDensity},restraintsSI,mesh:{maxElements:32},engagement:"explicit-equivalent-bilateral"};
 validateScenario(scenario);return {d,scenario,stations,projections};
}
export function calculateFitNetwork(d:NetworkModalDraft,progress?:(completed:number,total:number)=>void):NetworkModalResult{
 const p=prepareFitNetwork(d),s=p.scenario,solution=pipeModes(s,progress);
 return {scope:"Uniform continuous straight multi-span Euler–Bernoulli first transverse mode using existing unchanged kernel. Graph joints share rotation; no hinges, differing sections, torsion, bends, branches, nonlinear contact, pressure or fluid coupling. Not 3D frame, EI LOF or piping design qualification.",frame:p.d.frame,lengthM:s.span.lengthM,tangent:s.span.tangent,plane:s.plane,stations:p.stations,directionProjection:p.projections,restraints:s.restraintsSI.map(({source,...r})=>r),solution,engineeringLof:null,engineeringQualified:false,designAuthority:false};
}
async function hash(x:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(x)))).map(b=>b.toString(16).padStart(2,"0")).join("")}
export async function makeFitNetworkReceipt(d:NetworkModalDraft,progress?:(completed:number,total:number)=>void):Promise<NetworkModalReceipt>{const canonicalInput=fitNetworkKey(d),result=calculateFitNetwork(d,progress);return {schema:"CFDEI-fit-network-modal-receipt/1",canonicalInput,inputSha256:await hash(canonicalInput),resultSha256:await hash(JSON.stringify(result)),result,engineeringQualified:false}}
export const isFitNetworkCurrent=(d:NetworkModalDraft,r:NetworkModalReceipt)=>fitNetworkKey(d)===r.canonicalInput;
export function fitNetworkCsv(r:NetworkModalReceipt){const m=r.result.solution.mesh[r.result.solution.mesh.length-1]!;return [["input SHA256","result SHA256","frame","station m","normalized transverse displacement","first mode Hz","convergence","free DOF residual","engineering LOF"],...m.nodesM.map((x,i)=>[r.inputSha256,r.resultSha256,r.result.frame,x,m.normalizedDisplacement[i],r.result.solution.modeHz,r.result.solution.convergence,r.result.solution.residual,null])].map(a=>a.map(csvCell).join(",")).join("\r\n")+"\r\n"}
export function exampleFitNetwork(id:string):NetworkModalDraft{
 const d=emptyFitNetwork(id),graph=readNetworkDocument({...d.graph,nodes:[{id:"N0",kind:"boundary",label:"Start",position:{x:90,y:180}},{id:"N1",kind:"junction",label:"Continuous joint",position:{x:350,y:180}},{id:"N2",kind:"boundary",label:"End",position:{x:610,y:180}}],edges:[{id:"E1",from:"N0",to:"N1",label:"Span 1",lengthM:4},{id:"E2",from:"N1",to:"N2",label:"Span 2",lengthM:4}],attachments:[{id:"S0",hostEdgeId:"E1",stationM:0,kind:"support-reference",label:"Left pin"},{id:"S1",hostEdgeId:"E1",stationM:4,kind:"support-reference",label:"Intermediate pin"},{id:"S2",hostEdgeId:"E2",stationM:4,kind:"support-reference",label:"End pin"}]});
 const test="Synthetic independent SI benchmark; not plant data";
 return {...d,graph,caseId:"TEST-TWO-SPAN",frame:"TEST global XYZ metres",plane:["0","1","0"],planeBasis:test,properties:Object.fromEntries(fields.map((k,i)=>[k,{value:["0.1","0.005","200000000000","7850",""][i]!,basis:test}])) as NetworkModalDraft["properties"],mass:"dry",massBasis:test,coords:graph.nodes.map((n,i)=>({id:n.id,xyz:[String(4*i),"0","0"],basis:test})),edges:graph.edges.map(e=>({id:e.id,basis:test})),restraints:graph.attachments.map(a=>({id:a.id,condition:"pin",stiffness:"",basis:test,engaged:true}))};
}
