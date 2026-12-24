import transSource from "../../qualification/transient/source-crosswalk.json" with {type:"json"};
import cavSource from "../../qualification/cavitation/source-crosswalk.json" with {type:"json"};
import {emptyTransient,blankSettings,readTransient,transKey,evaluateCandidate,prepareReach,makeReachReceipt,currentReceipt,type Draft as TransDraft,type Candidate,type Receipt as TransReceipt,type ReachMethod} from "./transientReach.ts";
import {emptyCav,blankDevice,readCav,cavKey,currentCav,type Draft as CavDraft,type Receipt as CavReceipt} from "./cavitationNetwork.ts";
import {sha256} from "./flareNetwork.ts";
const str=(x:unknown)=>x===undefined||x===null?"":String(x);
const graph=(id:string,l:number,r:number,tag:string)=>({schema:"CFDEI-network-document/1",documentId:id,engineeringRevision:0,presentationRevision:0,nodes:[{id:"R",kind:"boundary",label:"Declared upstream boundary",position:{x:90,y:180}},{id:"V",kind:"connection",label:tag,position:{x:370,y:180}},{id:"B",kind:"boundary",label:"Declared downstream boundary",position:{x:650,y:180}}],edges:[{id:"U1",from:"R",to:"V",label:"Upstream reach",lengthM:l},{id:"D1",from:"V",to:"B",label:"Downstream reach",lengthM:r}],attachments:[]});
export const transReferenceOptions=transSource.rows.map(r=>({id:"CV07-"+r.id,label:r.id+" · source-only T2.8 arithmetic"}));
const bound=[{id:"CV07-FAST-CLOSURE",label:"Signed Joukowsky closure −1 m/s",operation:"LIQUID_CLOSURE" as const,delta:-1,L:50},{id:"CV07-FAST-OPENING",label:"Signed Joukowsky opening +1 m/s",operation:"LIQUID_OPENING" as const,delta:1,L:50},{id:"CV07-FAST-CLOSURE-2",label:"Signed Joukowsky closure −2 m/s",operation:"LIQUID_CLOSURE" as const,delta:-2,L:100}];
export const transBoundOptions=bound.map(b=>({id:b.id,label:b.label}));
export function transReference(id:string,docId:string){
 const row=transSource.rows.find(r=>"CV07-"+r.id===id),b=bound.find(r=>r.id===id);
 if(!row&&!b)throw Error("Unknown transient reference");
 const c=row?.declaredCanonical as Candidate|undefined,op=c?.op??b!.operation;
 const basis=c?"Pinned "+row!.id+" reported quantities only; schematic 1 m reaches where source length absent, no actual support extent/pump/design pressure inferred. Source arithmetic not plant assessment.":"Independent uniform one-phase Joukowsky signed analytical control; no design qualification.";
 const L=c?.length??b?.L??1,od=c?.od??.12,wall=c?.wall??.01,idM=c?.id??.1,sch=c?.sch40??.01,g=graph(docId,L,1,"Event valve");
 const draft=readTransient({...emptyTransient(docId),graph:g,nodes:g.nodes.map(n=>({id:n.id,role:n.id==="R"?"reservoir":n.id==="V"?"valve":"boundary",basis})),edges:g.edges.map(e=>({id:e.id,idM:str(idM),odM:str(od),wallM:str(wall),sch40M:str(sch),basis})),supports:[],settings:{...blankSettings(),operation:op,valve:"V",reservoir:"R",caseName:id,basis,confirmed:false, candidateSide:row?.id.includes("DOWNSTREAM")||row?.id==="VERIDIAN_LINE_8"?"downstream":"upstream",candidateBasis:basis,rho:str(c?.rho??(b?1000:undefined)),wave:str(b?1000:undefined),delta:str(b?.delta),ramp:str(c?.time),initialP:str(c?.p1),mass:str(c?.mass),temperature:str(c?.temperature),gamma:str(c?.gamma),molecular:str(c?.molecular),gasConstant:str(c?.gasConstant),drop:str(c?.drop),bulk:str(c?.bulk),young:str(c?.young),velocity:str(c?.velocity),phi:str(c?.phi),phiTime:str(c?.time),valveCharacteristic:c?.phi!==undefined?"Source reported phi; not a derived valve curve":"",theta:str(c?.theta),supportClass:str(c?.class),designP:str(c?.designP),pump:""},sourceNote:basis});
 const expected=row?row.expected.map(x=>({key:x.key,value:x.value,tolerance:x.tolerance*Math.max(Math.abs(x.value),1),quantity:x.quantity})): [{key:"joukowsky_dp_pa",quantity:"Signed pressure change",value:-1000*1000*b!.delta,tolerance:1e-7},{key:"fast_force_n",quantity:"Signed force",value:-1000*1000*b!.delta*Math.PI*.1**2/4,tolerance:1e-7}];
 return {id,draft,method:row?"source":"fast_bound",canonical:c,expected,source:row?{case:row.id,commit:transSource.commit,manifestSha256:transSource.manifestSha256,sourceSha256:row.sourceSha256,basis:row.basis}:{formula:"Δp = −ρcΔv; F = Δp π ID²/4"}};
}
const key=(d:TransDraft)=>{const k=JSON.parse(transKey(d)),g=JSON.parse(k.graph);delete k.revision;delete g.engineeringRevision;k.graph=g;k.settings.confirmed=false;return JSON.stringify(k)};
export const transReferenceMatch=(d:TransDraft)=>{try{return key(d)===key(transReference(d.settings.caseName,d.graph.documentId).draft)}catch{return false}};
export async function runTransSourceReference(d:TransDraft){
 if(!d.settings.confirmed||!transReferenceMatch(d))throw Error("Exact reviewed source benchmark required. Ordinary engineering candidate still requires complete inputs.");
 const b=transReference(d.settings.caseName,d.graph.documentId);if(!b.canonical)throw Error("Choose a source-arithmetic benchmark");
 const result=evaluateCandidate(b.canonical),canonicalInput=JSON.stringify({draftKey:key(d),sourceCanonical:b.canonical}),inputSha256=await sha256(canonicalInput);
 return {schema:"CFDEI-transient-source-reference/1",caseId:d.graph.documentId,benchmarkId:b.id,runId:"RUN-"+crypto.randomUUID(),canonicalInput,inputSha256,input:b.canonical,result,engineeringQualified:false};
}
type SourceReceipt=Awaited<ReturnType<typeof runTransSourceReference>>;
export function transReferenceValidation(d:TransDraft,method:ReachMethod,r:TransReceipt|null,sourceReceipt:SourceReceipt|null,runId:string|null){
 if(![...transReferenceOptions,...transBoundOptions].some(b=>b.id===d.settings.caseName))return null;
 const b=transReference(d.settings.caseName,d.graph.documentId),match=transReferenceMatch(d);
 const s=b.method==="source"&&match&&d.settings.confirmed&&sourceReceipt?.canonicalInput===JSON.stringify({draftKey:key(d),sourceCanonical:b.canonical})?sourceReceipt:null;
 const actual=b.method==="fast_bound"&&match&&method==="fast_bound"&&r&&currentReceipt(d,r)?r:null;
 const disputed=s&&b.id==="CV07-EI_D42_FCV1002_CLOSURE";
 const comparisons=b.expected.map(x=>{const raw=s?.result.values[x.key]??actual?.result.values[x.key],v=typeof raw==="number"?raw:null,delta=v===null?null:v-x.value;return {...x,actual:v,signedError:delta,status:!match?"NOT_COMPARABLE":delta===null?"NOT_RUN":Math.abs(delta)<=x.tolerance?"MATCH":"SOURCE_DISCREPANCY"}});
 return {schema:"CFDEI-transient-graph-validation/1",benchmark_id:b.id,case_id:d.graph.documentId,run_id:s?.runId??(actual?runId:null),method_class:b.method==="source"?"Empirical EI source arithmetic / analytical transient correlation (no engineering LOF)":"Analytical Joukowsky one-phase bound",source:b.source,reference_draft:b.draft,actual_draft:d,receipt:s??actual,input_sha256:s?.inputSha256??actual?.inputSha256??null,status:!match?"REFERENCE_INPUT_CHANGED":!s&&!actual?"NOT_RUN":disputed?"SOURCE_PUBLISHED_CONFLICT_NOT_COMPARED":comparisons.every(x=>x.status==="MATCH")?"REFERENCE_MATCH":"SOURCE_DISCREPANCY",comparisons,disputedD42:transSource.disputedD42,engineeringQualified:false,engineeringLof:null};
}
export const cavReferenceOptions=cavSource.rows.filter(r=>r.canonical).map(r=>({id:"CV07-"+r.id,label:r.id,held:r.basis==="REFUSAL"}));
export const cavHeldSourceIds=cavSource.rows.filter(r=>!r.canonical).map(r=>r.id);
export function cavReference(id:string,docId:string){
 const r=cavSource.rows.find(r=>"CV07-"+r.id===id&&r.canonical);if(!r||!r.canonical)throw Error("Unknown cavitation reference");const c=r.canonical,basis="Pinned "+r.id+" source case; metric 1 m reaches are schematic. Temperature 300 K placeholder for entered-Pv arithmetic if source temperature absent, not a fluid-property calculation or plant assertion.";
 const g=graph(docId,1,1,c.kind);
 const d=readCav({...emptyCav(docId),graph:g,nodes:g.nodes.map(n=>({...blankDevice(n.id),role:n.id==="V"?c.kind:"boundary",basis,...(n.id==="V"?{caseId:id,datum:c.datum,p1:str(c.p1),p2:str(c.p2),pv:str(c.pv),pvBasis:c.pvBasis,pvSource:basis,fluid:c.fluid,temperature:c.pvBasis==="B5"?"":r.id==="DB_WATER_80C_GLOBE"?"353.15":r.id==="DB_WATER_80_5C_INTERPOLATED"?"353.65":r.id==="DB_HEXANE_40C_ORIFICE"?"313.15":"300",valveType:str(c.valveType),fl:str(c.fl),flSource:c.kind==="valve"&&c.fl!==undefined?basis:""}:{})})),edges:g.edges.map(e=>({id:e.id,basis})),supports:[],sourceNote:basis});
 return {id,draft:d,source:{id:r.id,sourceSha256:r.sourceSha256,commit:cavSource.commit,manifestSha256:cavSource.manifestSha256,disposition:r.disposition},expected:r.mapped??[],refusal:r.basis==="REFUSAL"};
}
const ck=(d:CavDraft)=>{const k=JSON.parse(cavKey(d)),g=JSON.parse(k.graph);delete k.revision;delete g.engineeringRevision;k.graph=g;k.nodes=k.nodes.map((n:any)=>({...n,confirmed:false}));return JSON.stringify(k)};
export function cavReferenceValidation(d:CavDraft,r:CavReceipt|null,runId:string|null,eligibilityError:string){
 const id=d.nodes.find(x=>x.id==="V")?.caseId;if(!id||!cavReferenceOptions.some(b=>b.id===id))return null;
 const b=cavReference(id,d.graph.documentId),match=ck(b.draft)===ck(d),current=!!r&&currentCav(d,r,null),confirmed=!!d.nodes.find(n=>n.id==="V")?.confirmed;
 const rows=b.expected.map(x=>{const raw=current?(r!.candidate as any)[x.key]:null,v=typeof raw==="number"||typeof raw==="string"?raw:null,delta=typeof v==="number"&&typeof x.expected==="number"?v-x.expected:null,tolerance=typeof x.expected==="number"?x.tolerance*Math.max(Math.abs(x.expected),1):null;return {quantity:x.key,expected:x.expected,actual:v,signedError:delta,tolerance,status:!match?"NOT_COMPARABLE":!current?"NOT_RUN":typeof x.expected==="number"?delta!==null&&Math.abs(delta)<=tolerance!?"MATCH":"SOURCE_DISCREPANCY":v===x.expected?"MATCH":"SOURCE_DISCREPANCY"}});
 return {schema:"CFDEI-cavitation-graph-validation/1",benchmark_id:id,case_id:d.graph.documentId,run_id:current?runId:null,method_class:"Empirical EI T2.9 candidate arithmetic with separate analytical pressure diagnostic",source:b.source,reference_draft:b.draft,actual_draft:d,receipt:current?r:null,input_sha256:current?r!.inputSha256:null,status:!match?"REFERENCE_INPUT_CHANGED":!confirmed?"NOT_RUN":b.refusal?eligibilityError&&!current?"SOURCE_REFUSAL_REPRODUCED":"SOURCE_REFUSAL_FAILED":!current?"NOT_RUN":rows.every(x=>x.status==="MATCH")?"REFERENCE_MATCH":"SOURCE_DISCREPANCY",eligibilityError,comparisons:rows,engineeringQualified:false,engineeringLof:null,aggregateLof:null};
}
