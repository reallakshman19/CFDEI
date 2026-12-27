import {eiFip} from "../engineering/eiFip.ts";
import {validGraphNumerics} from "../engineering/branchedAcoustic.ts";
// V5 bounded graphical adapter. Never changes existing worker inputs or equations.
import {emptyNetworkDocument,networkEngineeringKey,readNetworkDocument,type NetworkDocument,type NetworkEdge} from "./networkDocument.ts";
import {flareFromGeometry,flareFromSharedPiping,sha256} from "./flareNetwork.ts";
import type {GeometryDraft} from "../engineering/uxml/model.ts";
import type {FieldValues,EngineeringResult} from "../engineering/values.ts";
export type FipMethod="FIP_EI"|"FIP"|"BRANCH_ACOUSTIC";
export type NodeReview={id:string;condition:""|"junction"|"open"|"rigid";basis:string;reviewed:boolean};
export type EdgeReview={id:string;role:""|"main"|"branch";idM:string;density:string;sound:string;elements:string;basis:string;reviewed:boolean};
export type Settings={phase:""|"gas"|"liquid"|"multiphase";caseName:string;basis:string;reviewed:boolean;mouth:string;end:string;mainEdge:string;flowBasis:""|"velocity"|"mass";velocity:string;mass:string;viscosity:string;mouthCondition:""|"open"|"rigid";endCorrection:string;modes:string;tolerance:string;sweeps:string;strouhal:string;throat:string;forcingHz:string;sourcePressure:string;attenuation:string;forcedTermination:""|"open"|"rigid"|"impedance";resistance:string;reactance:string};
export type FipDraft={schema:"CFDEI-fip-network/1";revision:number;graph:NetworkDocument;nodes:NodeReview[];edges:EdgeReview[];settings:Settings;sourceNote:string};
export type Request={method:FipMethod;values:FieldValues;path:string[];lengthM:number|null;scope:string};
export type Receipt={schema:"CFDEI-fip-network-receipt/1";inputSha256:string;canonicalInput:string;request:Request;result:EngineeringResult;engineeringQualified:false;designAuthority:false;lof:number|null;sourceCrosswalk:typeof FIP_REFERENCE};
export const FIP_REFERENCE={commit:"3e4c339689ac9ff2db1fa67bd1a73f1d78760609",manifest:"ValidationRecords/EngineeringCalculations/VIB.DEADLEG.PULSATION/index.json",manifestSha256:"4235dbfdb527b893b15d818ed30914650cc7386806d2cc46d9351c960af87a40",sourceCases:21,sourceChecks:88,line7:{eiLof:.29,legacyLof:1,status:"UNRESOLVED_LEGACY_DISCREPANCY"},domainHold:{caseId:"VERIDIAN_LINE_4",status:"HELD",reason:"Branch/main ID exceeds 1; source bore reconciliation required"},scope:"Source evidence only; CFDEI adapter not a source-engine qualification"} as const;
export const blankNode=(id:string):NodeReview=>({id,condition:"",basis:"",reviewed:false});
export const blankEdge=(id:string):EdgeReview=>({id,role:"",idM:"",density:"",sound:"",elements:"",basis:"",reviewed:false});
export const blankSettings=():Settings=>({phase:"",caseName:"",basis:"",reviewed:false,mouth:"",end:"",mainEdge:"",flowBasis:"",velocity:"",mass:"",viscosity:"",mouthCondition:"",endCorrection:"",modes:"",tolerance:"",sweeps:"",strouhal:"",throat:"",forcingHz:"",sourcePressure:"",attenuation:"",forcedTermination:"",resistance:"",reactance:""});
export function emptyFip(id:string):FipDraft{return {schema:"CFDEI-fip-network/1",revision:0,graph:emptyNetworkDocument(id),nodes:[],edges:[],settings:blankSettings(),sourceNote:"Manual graph; no dimensions inferred"};}
const exact=(x:unknown,keys:string[])=>{if(!x||typeof x!=="object"||Array.isArray(x)||Object.keys(x).some(k=>!keys.includes(k))||keys.some(k=>!Object.prototype.hasOwnProperty.call(x,k)))throw Error("Unexpected or missing draft field");return x as Record<string,unknown>;};
const string=(x:unknown)=>{if(typeof x!=="string"||x.length>1000)throw Error("Invalid draft text");return x;};
const bool=(x:unknown)=>{if(typeof x!=="boolean")throw Error("Invalid review state");return x;};
const pick=<T extends string>(x:unknown,a:readonly T[])=>{if(!a.includes(x as T))throw Error("Invalid selection");return x as T;};
export function readFip(raw:unknown,reset=false):FipDraft{const r=exact(raw,["schema","revision","graph","nodes","edges","settings","sourceNote"]);if(r.schema!=="CFDEI-fip-network/1"||!Number.isSafeInteger(r.revision)||Number(r.revision)<0)throw Error("Unsupported FIP draft");const graph=readNetworkDocument(r.graph);if(graph.nodes.length>80||graph.edges.length>120||graph.attachments.length)throw Error("Bounded acoustic graph: 80 nodes, 120 edges; no modeled attachments");
 if(!Array.isArray(r.nodes)||!Array.isArray(r.edges)||r.nodes.length!==graph.nodes.length||r.edges.length!==graph.edges.length)throw Error("Review rows must match exact graph");
 const nodes=r.nodes.map(x=>{const a=exact(x,Object.keys(blankNode("")));return {id:string(a.id),condition:pick(a.condition,["","junction","open","rigid"] as const),basis:string(a.basis),reviewed:bool(a.reviewed)&&!reset};});
 const edges=r.edges.map(x=>{const a=exact(x,Object.keys(blankEdge("")));return {id:string(a.id),role:pick(a.role,["","main","branch"] as const),idM:string(a.idM),density:string(a.density),sound:string(a.sound),elements:string(a.elements),basis:string(a.basis),reviewed:bool(a.reviewed)&&!reset};});
 for(const e of edges){const g=edgeGasBasis(e);if(g.origins&&e.reviewed&&!g.section.trim())throw Error(e.id+" requires explicit section/role/mesh source basis");}
 if(new Set(nodes.map(x=>x.id)).size!==nodes.length||new Set(edges.map(x=>x.id)).size!==edges.length||graph.nodes.some(n=>!nodes.some(a=>a.id===n.id))||graph.edges.some(e=>!edges.some(a=>a.id===e.id)))throw Error("Review IDs mismatch");
 const x=exact(r.settings,Object.keys(blankSettings())),settings=Object.fromEntries(Object.entries(x).map(([k,v])=>[k,k==="reviewed"?bool(v)&&!reset:string(v)])) as Settings;pick(settings.phase,["","gas","liquid","multiphase"]);pick(settings.flowBasis,["","velocity","mass"]);pick(settings.mouthCondition,["","open","rigid"]);pick(settings.forcedTermination,["","open","rigid","impedance"]);
 return {schema:"CFDEI-fip-network/1",revision:Number(r.revision),graph,nodes,edges,settings,sourceNote:string(r.sourceNote)};}
export function adoptGraph(d:FipDraft,g:NetworkDocument):FipDraft{if(networkEngineeringKey(d.graph)===networkEngineeringKey(g))return {...d,graph:g};return readFip({...d,graph:g,revision:d.revision+1,nodes:g.nodes.map(n=>({...d.nodes.find(x=>x.id===n.id)??blankNode(n.id),reviewed:false})),edges:g.edges.map(e=>({...d.edges.find(x=>x.id===e.id)??blankEdge(e.id),reviewed:false})),settings:{...d.settings,reviewed:false}});}
export function fipFromGeometry(g:GeometryDraft,id:string){const a=flareFromGeometry(g,id),d=adoptGraph(emptyFip(id),a.graph);return {...d,sourceNote:"UXML straight-segment subset only. "+a.importNote,edges:d.edges.map(e=>{const q=a.edgeReviews.find(x=>x.edgeId===e.id);const od=Number(q?.odM),w=Number(q?.wallM);return {...e,idM:od>2*w&&w>0?String(od-2*w):"",basis:"UXML section candidate, ID from OD minus twice wall; review required"};})};}
export function fipFromSharedPiping(g:GeometryDraft,id:string){const a=flareFromSharedPiping(g,id),d=adoptGraph(emptyFip(id),a.graph);return readFip({...d,sourceNote:'Full shared piping model, '+a.importNote+' No acoustic boundary, density or sound speed inferred.',edges:d.edges.map(e=>{const q=a.edgeReviews.find(x=>x.edgeId===e.id),od=Number(q?.odM),w=Number(q?.wallM);return {...e,idM:od>2*w&&w>0?String(od-2*w):'',basis:'Source geometry nominal ID candidate only; acoustic section/role/mesh and gas state require explicit review'};})});}
export function exampleFip(id:string,kind:"branch"|"star"|"divided"="branch"):FipDraft{
 const pts=kind==="star"?[["J",400,170],["A",100,170],["B",650,65],["C",650,290]]:kind==="divided"?[["L",100,100],["M",350,100],["R",650,100],["T",350,210],["E",200,300],["Q",520,300]]:[["L",100,100],["M",350,100],["R",650,100],["E",350,290]];
 const links=kind==="star"?[["E1","J","A"],["E2","J","B"],["E3","J","C"]]:kind==="divided"?[["ML","L","M"],["MR","M","R"],["B1","M","T"],["B2","T","E"],["B3","T","Q"]]:[["ML","L","M"],["MR","M","R"],["B1","M","E"]];
 const g=readNetworkDocument({schema:"CFDEI-network-document/1",documentId:id,engineeringRevision:0,presentationRevision:0,nodes:pts.map(([i,x,y])=>({id:i,label:i,kind:i==="J"||i==="M"||i==="T"?"junction":"boundary",position:{x,y}})),edges:links.map(([id,from,to])=>({id,from,to,label:id,lengthM:1})),attachments:[]});
 // Synthetic examples explicitly authored and reviewed as fixtures, never real plant.
 return readFip({...emptyFip(id),graph:g,nodes:g.nodes.map(n=>({id:n.id,condition:n.kind==="junction"?"junction":kind==="star"||n.id==="L"||n.id==="R"?"open":"rigid",basis:"Synthetic fixture only",reviewed:true})),edges:g.edges.map(e=>({id:e.id,role:e.id.startsWith("M")?"main":"branch",idM:String(Math.sqrt(.01*4/Math.PI)),density:"1.2",sound:"340",elements:"16",basis:"Synthetic fixture only",reviewed:true})),settings:{...blankSettings(),phase:"gas",caseName:"TEST "+kind,basis:"Synthetic fixture only",reviewed:true,mouth:kind==="star"?"J":"M",end:kind==="star"?"A":"E",mainEdge:kind==="star"?"":"ML",flowBasis:"velocity",velocity:"10",viscosity:"0.000018",mouthCondition:"open",endCorrection:"0",modes:"3",tolerance:"1e-12",sweeps:"80"}});
}
const num=(s:string|number|null,n:string,min=0,strict=true)=>{if(s===null||typeof s==="string"&&!s.trim()||!Number.isFinite(Number(s))||(strict?Number(s)<=min:Number(s)<min))throw Error(n+" requires explicit valid value");return Number(s);};
const int=(s:string,n:string,max:number)=>{const x=num(s,n);if(!Number.isInteger(x)||x>max)throw Error(n+" outside 1–"+max);return x;};
const area=(x:number)=>Math.PI*x*x/4;
const near=(a:number,b:number)=>Math.abs(a-b)<=1e-10*Math.max(Math.abs(a),Math.abs(b));
function node(d:FipDraft,id:string){const n=d.nodes.find(n=>n.id===id);if(!n?.reviewed||!n.condition||!n.basis.trim())throw Error(id+" acoustic boundary unreviewed");return n.condition;}
function property(d:FipDraft,e:NetworkEdge,mesh=false){const r=d.edges.find(x=>x.id===e.id);if(!r?.reviewed||!r.basis.trim()||!r.role)throw Error(e.id+" segment properties/role unreviewed");const idM=num(r.idM,e.id+" ID"),density=num(r.density,e.id+" density"),sound=num(r.sound,e.id+" sound speed"),length=num(e.lengthM,e.id+" length");return {r,idM,length,density,sound,segment:{length_m:length,area_m2:area(idM),density_kg_m3:density,sound_m_s:sound},...(mesh?{elements:int(r.elements,e.id+" elements",360)}:{})};}
// Both the authoritative request and the advisory read the same explicitly
// selected, reviewed incident main reach and governing flow conversion.
// This does not review or adopt any draft input.
function incidentMain(d:FipDraft){
 const s=d.settings,e=d.graph.edges.find(e=>e.id===s.mainEdge&&(e.from===s.mouth||e.to===s.mouth));
 if(!e)throw Error("Select explicit incident main reach");
 const m=property(d,e);if(m.r.role!=="main")throw Error("Selected main reach not reviewed as main");
 return m;
}
function governingEiVelocity(s:Settings,m:{density:number;idM:number}){
 if(!s.flowBasis)throw Error("Select one governing flow basis");
 if(s.velocity.trim()&&s.mass.trim())throw Error("Enter one flow basis only, not both");
 return s.flowBasis==="velocity"?num(s.velocity,"Velocity",0,false):num(s.mass,"Mass flow",0,false)/(m.density*area(m.idM));
}
/** Advisory only, even before the operating case checkbox is accepted.
 *  Missing/unreviewed reach or ambiguous flow remains unassessed, not zero.
 */
export function reviewedFipEiFlow(d:FipDraft):{mainEdge:string;velocityMps:number;soundMps:number}|null{
 if(d.settings.phase!=="gas")return null;
 try{const m=incidentMain(d);return {mainEdge:m.r.id,velocityMps:governingEiVelocity(d.settings,m),soundMps:m.sound}}
 catch{return null}
}
export function selectedBranch(d:FipDraft){const s=d.settings;if(!s.mouth||!s.end||s.mouth===s.end||!d.graph.nodes.some(n=>n.id===s.mouth)||!d.graph.nodes.some(n=>n.id===s.end))throw Error("Select distinct mouth and terminal nodes");
 // All incident roles must be known and reviewed, including main reaches, to exclude a divided branch.
 const adj=(id:string)=>d.graph.edges.filter(e=>e.from===id||e.to===id);
 const branch=(id:string)=>adj(id).filter(e=>{const q=d.edges.find(r=>r.id===e.id);if(!q?.reviewed||!q.role||!q.basis.trim())throw Error(e.id+" role unreviewed");return q.role==="branch";});
 node(d,s.mouth);const first=branch(s.mouth);if(first.length!==1)throw Error("Selected mouth must have exactly one declared branch; divided branches require graph diagnostic");
 let at=s.mouth,prev="",seen=new Set([at]);const path:NetworkEdge[]=[];while(at!==s.end){const b=branch(at).filter(e=>e.id!==prev);if(b.length!==1)throw Error("Selected branch divides, dead-ends or is ambiguous; use metric graph diagnostic");const e=b[0];path.push(e);prev=e.id;at=e.from===at?e.to:e.from;if(seen.has(at))throw Error("Cyclic selected branch");seen.add(at);if(at!==s.end&&(adj(at).some(x=>d.edges.find(r=>r.id===x.id)?.role==="main")||node(d,at)!=="junction"))throw Error("Intermediate branch junction has boundary or main continuation");}
 if(branch(at).length!==1||adj(at).length!==1)throw Error("Terminal has continuation; no simple branch");return {path,properties:path.map(e=>property(d,e)),terminal:node(d,s.end)};
}
export function prepareFip(d:FipDraft,method:FipMethod):Request{readFip(d);const s=d.settings;if(!s.reviewed||!s.caseName.trim()||!s.basis.trim())throw Error("Explicit operating case review required");if(s.phase!=="gas")throw Error("Gas phase explicitly required in this workspace");
 if(method==="BRANCH_ACOUSTIC"){const nodes=d.graph.nodes.map(n=>({id:n.id,condition:node(d,n.id)})),edges=d.graph.edges.map(e=>{const p=property(d,e,true);return {from:e.from,to:e.to,...p.segment,elements:p.elements!};});
  if(!nodes.length||!edges.length)throw Error("Draw a connected acoustic network");const degree=new Map(nodes.map(n=>[n.id,0])),visited=new Set([nodes[0].id]),queue=[nodes[0].id];for(const e of edges){degree.set(e.from,degree.get(e.from)!+1);degree.set(e.to,degree.get(e.to)!+1);}while(queue.length){const a=queue.pop()!;for(const e of edges){const b=e.from===a?e.to:e.to===a?e.from:null;if(b&&!visited.has(b)){visited.add(b);queue.push(b);}}}if(visited.size!==nodes.length)throw Error("Acoustic graph disconnected");if(nodes.some(n=>!degree.get(n.id)||n.condition==="junction"&&degree.get(n.id)!<2||n.condition!=="junction"&&degree.get(n.id)!==1))throw Error("Boundary degree incompatible");const dofs=nodes.filter(x=>x.condition!=="open").length+edges.reduce((a,e)=>a+e.elements-1,0);if(dofs<1||dofs+edges.reduce((a,e)=>a+e.elements,0)>360)throw Error("Requested and 2× refinement meshes must each fit 1–360 free pressure DOFs");
  return {method,values:{graph_json:JSON.stringify({nodes,edges}),modes:int(s.modes,"Modes",16),tolerance:num(s.tolerance,"Tolerance"),sweeps:int(s.sweeps,"Sweeps",150)},path:d.graph.edges.map(e=>e.id),lengthM:null,scope:"Lossless metric graph positive frequencies only; no pressure eigenvectors returned, no LOF"};}
 const b=selectedBranch(d),p=b.properties,L=p.reduce((a,x)=>a+x.length,0),path=b.path.map(e=>e.id);if(b.terminal!=="rigid"&&b.terminal!=="open")throw Error("Declare open or rigid branch end");
 if(method==="FIP_EI"){if(b.terminal!=="rigid"||node(d,s.mouth)!=="junction")throw Error("EI simple closed-ended branch from a reviewed junction only");if(!p.every(x=>near(x.idM,p[0].idM)&&near(x.density,p[0].density)&&near(x.sound,p[0].sound)))throw Error("EI scalar requires uniform reviewed branch properties; use numerical diagnostic");const m=incidentMain(d);if(!near(m.density,p[0].density)||!near(m.sound,p[0].sound))throw Error("EI scalar needs one gas state");const u=governingEiVelocity(s,m);if(p[0].idM>m.idM)throw Error("OUT_OF_DOMAIN: Branch ID exceeds main-line ID; no EI LOF");if(!Number.isFinite(u)||u>=m.sound)throw Error("Velocity at/above sound speed outside bounded EI scope");const values={length_m:L,diameter_m:p[0].idM,main_id_m:m.idM,sound_m_s:m.sound,density_kg_m3:m.density,viscosity_pa_s:num(s.viscosity,"Viscosity"),velocity_m_s:u};return {method,values,path,lengthM:L,scope:"EI T2.6 simple closed-ended gas sidebranch screening only, not acoustic fatigue or lock-in"};}
 if(!s.mouthCondition)throw Error("Explicit serial mouth termination required");if(p.length>30)throw Error("Existing serial solver supports 30 segments");const values:FieldValues={length_m:p[0].length,diameter_m:p[0].idM,density_kg_m3:p[0].density,sound_m_s:p[0].sound,end_correction_m:num(s.endCorrection,"End correction",0,false),left:s.mouthCondition,right:b.terminal,modes:int(s.modes,"Modes",12),segments_json:JSON.stringify(p.slice(1).map(x=>x.segment))};if(s.strouhal||s.throat){values.strouhal=num(s.strouhal,"Strouhal");values.throat_m=num(s.throat,"Throat");values.velocity_m_s=num(s.velocity,"Excitation velocity",0,false);}
 if(s.forcingHz){values.forcing_hz=num(s.forcingHz,"Forcing frequency");values.source_pressure_pa=num(s.sourcePressure,"Source pressure",0,false);values.attenuation_np_m=num(s.attenuation,"Attenuation",0,false);if(!s.forcedTermination)throw Error("Select forced termination");values.forced_termination=s.forcedTermination;if(s.forcedTermination==="impedance"){values.termination_r=num(s.resistance,"Resistance",0,false);if(!s.reactance.trim()||!Number.isFinite(Number(s.reactance)))throw Error("Explicit reactance required");values.termination_x=Number(s.reactance);}}
 return {method,values,path,lengthM:L,scope:"Lossless serial frequency diagnostic; optional forced response, no LOF"};}
export const fipKey=(d:FipDraft)=>JSON.stringify({schema:d.schema,revision:d.revision,graph:networkEngineeringKey(d.graph),nodes:d.nodes,edges:d.edges,settings:d.settings,sourceNote:d.sourceNote});
const validFipResult=(request:Request,result:EngineeringResult)=>{if(request.method==="BRANCH_ACOUSTIC")return validGraphNumerics(result,Number(request.values.modes),Number(request.values.tolerance));if(request.method==="FIP_EI")return JSON.stringify(eiFip(request.values).values)===JSON.stringify(result.values);return true;};
export async function makeFipReceipt(d:FipDraft,request:Request,result:EngineeringResult):Promise<Receipt>{if(JSON.stringify(prepareFip(d,request.method))!==JSON.stringify(request))throw Error("Request no longer current");if(!validFipResult(request,result))throw Error("NUMERICAL_INVALID: No qualified graph result for receipt");const canonicalInput=JSON.stringify({draftKey:fipKey(d),request});return {schema:"CFDEI-fip-network-receipt/1",canonicalInput,inputSha256:await sha256(canonicalInput),request,result,engineeringQualified:false,designAuthority:false,lof:request.method==="FIP_EI"&&typeof result.values.lof==="number"?result.values.lof:null,sourceCrosswalk:FIP_REFERENCE};}
export function currentFip(d:FipDraft,r:Receipt|null){if(!r)return false;try{return validFipResult(r.request,r.result)&&r.canonicalInput===JSON.stringify({draftKey:fipKey(d),request:prepareFip(d,r.request.method)});}catch{return false;}}
const csv=(x:unknown)=>{let s=String(x??"");if(/^[=+@\-]/.test(s)&&!/^[-+]?\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
export const fipCsv=(r:Receipt)=>[["method","quantity","value","input_sha256","scope"],...Object.entries(r.result.values).map(([k,v])=>[r.request.method,k,v,r.inputSha256,r.request.scope])].map(a=>a.map(csv).join(",")).join("\r\n")+"\r\n";
// Postprocess only the already returned serial eigenfrequency: normalized signed pressure and physical probe.
// Graph worker returns no eigenvectors, so no invented graph pressure amplitude.
export function serialShape(r:Receipt,mode:number){if(r.request.method!=="FIP")throw Error("Serial modes only");const v=r.request.values,f=r.result.values["mode_"+mode+"_hz"];if(typeof f!=="number"||!Number.isFinite(f)||f<=0)throw Error("Select returned mode");const seg=[{length_m:Number(v.length_m)+Number(v.end_correction_m),area_m2:area(Number(v.diameter_m)),density_kg_m3:Number(v.density_kg_m3),sound_m_s:Number(v.sound_m_s)},...JSON.parse(String(v.segments_json||"[]"))];const z0=seg[0].density_kg_m3*seg[0].sound_m_s/seg[0].area_m2;let p=v.left==="open"?0:1,q=v.left==="open"?1:0,x=0;const points=[{x:0,p}];for(const s of seg){const z=s.density_kg_m3*s.sound_m_s/s.area_m2/z0;for(let i=1;i<=24;i++){const t=s.length_m*i/24,a=2*Math.PI*f*t/s.sound_m_s;points.push({x:x+t,p:Math.cos(a)*p-z*Math.sin(a)*q});}const a=2*Math.PI*f*s.length_m/s.sound_m_s,c=Math.cos(a),sn=Math.sin(a);[p,q]=[c*p-z*sn*q,sn*p/z+c*q];x+=s.length_m;}const peak=Math.max(...points.map(x=>Math.abs(x.p)));return points.map(x=>({x:x.x,p:x.p/peak}));}

// V16: explicit gas group transaction; original v1 draft and worker request schema retained.
// A tagged suffix in the existing source basis records the exact values and origins,
// leaving the old untagged source basis readable and preserving section/role/mesh evidence.
const gasMarker="\nCFDEI gas provenance/1: ";
export type GasOrigin={value:string;kind:"shared manual"|"individual manual";basis:string};
export type GasOrigins={density:GasOrigin;sound:GasOrigin};
export function edgeGasBasis(e:EdgeReview):{section:string;origins:GasOrigins|null}{
 const i=e.basis.indexOf(gasMarker);if(i<0)return {section:e.basis,origins:null};
 const section=e.basis.slice(0,i);const raw=exact(JSON.parse(e.basis.slice(i+gasMarker.length)),["density","sound"]);
 const origins=Object.fromEntries((["density","sound"] as const).map(k=>{const x=exact(raw[k],["value","kind","basis"]);const value=string(x.value),basis=string(x.basis),kind=pick(x.kind,["shared manual","individual manual"] as const);if(value!==e[k]||!basis.trim())throw Error(e.id+" gas provenance does not match current "+k);return [k,{value,kind,basis}];})) as GasOrigins;
 return {section,origins};
}
function gasBasis(section:string,origins:GasOrigins){if(section.includes(gasMarker))throw Error("Reserved gas provenance marker");return string(section+gasMarker+JSON.stringify(origins));}
export type SharedGas={density:string;sound:string;basis:string};
export function previewSharedGas(d:FipDraft,ids:string[],gas:SharedGas):{baseKey:string;ids:string[];gas:SharedGas;next:FipDraft}{
 readFip(d);if(d.settings.phase!=="gas")throw Error("Declare gas phase before applying a shared state");
 if(!ids.length||new Set(ids).size!==ids.length||ids.some(i=>!d.edges.some(e=>e.id===i)))throw Error("Select explicit existing reaches");
 num(gas.density,"Shared density");num(gas.sound,"Shared sound speed");if(!gas.basis.trim())throw Error("Explicit shared gas source/operating basis required");
 const chosen=new Set(ids),edges=d.edges.map(e=>{if(!chosen.has(e.id))return e;const {section}=edgeGasBasis(e);const origins:GasOrigins={density:{value:gas.density,kind:"shared manual",basis:gas.basis},sound:{value:gas.sound,kind:"shared manual",basis:gas.basis}};return {...e,density:gas.density,sound:gas.sound,basis:gasBasis(section,origins),reviewed:false};});
 return {baseKey:fipKey(d),ids:[...ids],gas:{...gas},next:readFip({...d,revision:d.revision+1,edges,settings:{...d.settings,reviewed:false}})};
}
export function applySharedGas(d:FipDraft,p:ReturnType<typeof previewSharedGas>):FipDraft{
 if(fipKey(d)!==p.baseKey)throw Error("Shared gas preview is stale; prepare it again");
 const expected=previewSharedGas(d,p.ids,p.gas);if(fipKey(expected.next)!==fipKey(p.next))throw Error("Shared gas preview mismatch");
 return expected.next;
}
// Optional explicit per-reach review in the same shared-gas preview. Existing
// applySharedGas continues to reset reviews. This is presentation workflow only.
export function applySharedGasReviewed(d:FipDraft,p:ReturnType<typeof previewSharedGas>,reviewedIds:string[],method:FipMethod):FipDraft{
 if(!reviewedIds.length||new Set(reviewedIds).size!==reviewedIds.length||reviewedIds.some(id=>!p.ids.includes(id)))throw Error("Select distinct explicitly reviewed preview reaches");
 const base=applySharedGas(d,p),chosen=new Set(reviewedIds);
 const next=readFip({...base,edges:base.edges.map(e=>chosen.has(e.id)?{...e,reviewed:true}:e)});
 for(const id of reviewedIds){const e=next.graph.edges.find(x=>x.id===id),r=next.edges.find(x=>x.id===id);
  if(!e||!r||!edgeGasBasis(r).section.trim())throw Error(id+" explicit retained reach section basis required");
  property(next,e,method==="BRANCH_ACOUSTIC");
 }
 return next; // operating case remains unreviewed; worker validation unchanged.
}
export function editGasEdge(old:EdgeReview,draft:EdgeReview,manualBasis:string):EdgeReview{
 const {origins}=edgeGasBasis(old);if(!origins){if(draft.basis.includes(gasMarker))throw Error("Reserved gas provenance marker");return draft;}
 const changed=(["density","sound"] as const).filter(k=>draft[k]!==old[k]);
 if(changed.length&&(!manualBasis.trim()))throw Error("Enter explicit individual gas source basis for changed fields");
 const next={...origins};for(const k of changed){num(draft[k],"Individual "+k);next[k]={value:draft[k],kind:"individual manual",basis:manualBasis};}
 return {...draft,basis:gasBasis(draft.basis,next)};
}

// Optional explicit bulk review of source geometry roles/mesh; unknown IDs or
// length are never silently filled. Terminal acoustic boundaries stay separate.
export type SharedReachSetup={role:'main'|'branch';elements:string;basis:string;reviewJunctions:boolean};
export function previewSharedReachSetup(d:FipDraft,ids:string[],setup:SharedReachSetup){
 readFip(d);if(!ids.length||new Set(ids).size!==ids.length||ids.some(x=>!d.edges.some(e=>e.id===x))||!setup.basis.trim()||!['main','branch'].includes(setup.role))throw Error('Select existing source reaches and declare explicit role/mesh basis');
 int(setup.elements,'FEM elements',360);const chosen=new Set(ids);
 const edges=d.edges.map(e=>{if(!chosen.has(e.id))return e;const g=d.graph.edges.find(x=>x.id===e.id)!;num(g.lengthM,e.id+' exact physical length');num(e.idM,e.id+' reviewed nominal section ID');const base=edgeGasBasis(e);return editGasEdge(e,{...e,role:setup.role,elements:setup.elements,basis:setup.basis+'; '+base.section.slice(0,350),reviewed:false},'')});
 const junctionIds=setup.reviewJunctions?d.graph.nodes.filter(n=>d.graph.edges.filter(e=>e.from===n.id||e.to===n.id).length>=2&&d.graph.edges.filter(e=>e.from===n.id||e.to===n.id).every(e=>chosen.has(e.id))).map(n=>n.id):[];
 const nodes=d.nodes.map(n=>junctionIds.includes(n.id)?{...n,condition:'junction' as const,basis:setup.basis+'; explicitly reviewed interior acoustic connection',reviewed:true}:n);
 return {baseKey:fipKey(d),ids:[...ids],setup:{...setup},junctionIds,next:readFip({...d,revision:d.revision+1,edges,nodes,settings:{...d.settings,reviewed:false}})}
}
export function applySharedReachSetup(d:FipDraft,p:ReturnType<typeof previewSharedReachSetup>){if(fipKey(d)!==p.baseKey)throw Error('Reach setup preview stale');const now=previewSharedReachSetup(d,p.ids,p.setup);if(fipKey(now.next)!==fipKey(p.next))throw Error('Reach setup preview mismatch');return now.next;}
