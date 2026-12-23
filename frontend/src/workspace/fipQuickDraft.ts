import {emptyFip,readFip,blankSettings,prepareFip,type FipDraft,type FipMethod,type NodeReview} from "./fipNetwork.ts";
import {readNetworkDocument} from "./networkDocument.ts";
export type QuickFip={method:FipMethod|"";caseName:string;basis:string;phase:""|"gas";mainId:string;branchId:string;length:string;mainLeft:string;mainRight:string;rho:string;sound:string;flowBasis:""|"velocity"|"mass";velocity:string;mass:string;viscosity:string;mouth:""|"open"|"rigid";end:""|"open"|"rigid";endCorrection:string;modes:string;elements:string;tolerance:string;sweeps:string;starLengths:string;openArmsConfirmed:boolean};
export const blankQuickFip=():QuickFip=>({method:"",caseName:"",basis:"",phase:"",mainId:"",branchId:"",length:"",mainLeft:"",mainRight:"",rho:"",sound:"",flowBasis:"",velocity:"",mass:"",viscosity:"",mouth:"",end:"",endCorrection:"",modes:"",elements:"",tolerance:"",sweeps:"",starLengths:"",openArmsConfirmed:false});
const positive=(s:string,k:string,zero=false)=>{const n=Number(s);if(!s.trim()||!Number.isFinite(n)||(zero?n<0:n<=0))throw Error(k+" must be explicit valid SI value");return n};
export function createQuickFip(v:QuickFip,documentId:string):{draft:FipDraft;method:FipMethod}{
 if(!v.method||!v.caseName.trim()||!v.basis.trim()||v.phase!=="gas")throw Error("Choose method, name and source basis; gas phase explicit");
 positive(v.branchId,"Branch bore");positive(v.rho,"Gas density");positive(v.sound,"Sound speed");let nodes,edges;
 const draft=emptyFip(documentId),basis=v.basis;
 let nodeConditions:Record<string,NodeReview["condition"]>={L:"open",M:"junction",R:"open",E:v.end};
 if(v.method==="BRANCH_ACOUSTIC"){
   const ls=v.starLengths.split(",").map((s,i)=>positive(s,"Arm "+(i+1)+" length"));if(ls.length!==3||!v.openArmsConfirmed)throw Error("Declare three arm lengths and explicitly confirm the three open boundary conditions");
   positive(v.elements,"Elements");positive(v.modes,"Modes");positive(v.tolerance,"Tolerance");positive(v.sweeps,"Sweeps");
   nodes=[{id:"J",label:"Junction",kind:"junction" as const,position:{x:350,y:170}},{id:"A",label:"Open A",kind:"boundary" as const,position:{x:90,y:170}},{id:"B",label:"Open B",kind:"boundary" as const,position:{x:650,y:80}},{id:"C",label:"Open C",kind:"boundary" as const,position:{x:650,y:280}}];edges=ls.map((l,i)=>({id:"E"+(i+1),from:"J",to:["A","B","C"][i],label:"Arm "+(i+1),lengthM:l}));nodeConditions={J:"junction",A:"open",B:"open",C:"open"};
 }else{
   positive(v.mainId,"Main bore");const L=positive(v.length,"Branch length"),a=positive(v.mainLeft,"Upstream main length"),b=positive(v.mainRight,"Downstream main length");
   if(v.method==="FIP_EI"){if(v.end!=="rigid")throw Error("EI branch requires explicitly selected rigid (closed) terminal");if(!v.flowBasis)throw Error("Declare velocity or mass flow");positive(v.flowBasis==="velocity"?v.velocity:v.mass,"Declared flow",true);positive(v.viscosity,"Dynamic viscosity");}
   else{if(!v.mouth||!v.end)throw Error("Explicit open/rigid mouth and endpoint required");positive(v.endCorrection,"End correction",true);positive(v.modes,"Modes");}
   nodes=[{id:"L",kind:"boundary" as const,label:"Upstream",position:{x:90,y:100}},{id:"M",kind:"junction" as const,label:"Branch mouth",position:{x:350,y:100}},{id:"R",kind:"boundary" as const,label:"Downstream",position:{x:650,y:100}},{id:"E",kind:"boundary" as const,label:"Branch end",position:{x:350,y:290}}];edges=[{id:"ML",from:"L",to:"M",label:"Declared upstream main reach",lengthM:a},{id:"MR",from:"M",to:"R",label:"Declared downstream main reach",lengthM:b},{id:"B1",from:"M",to:"E",label:"Declared branch",lengthM:L}];
 }
 const graph=readNetworkDocument({...draft.graph,nodes,edges});
 const d=readFip({...draft,graph,nodes:graph.nodes.map(n=>({id:n.id,condition:nodeConditions[n.id],basis,reviewed:true})),edges:graph.edges.map(e=>({id:e.id,role:e.id.startsWith("M")?"main":"branch",idM:e.id.startsWith("M")?v.mainId:v.branchId,density:v.rho,sound:v.sound,elements:v.elements,basis,reviewed:true})),settings:{...blankSettings(),caseName:v.caseName,basis,phase:v.phase,reviewed:false,mouth:v.method==="BRANCH_ACOUSTIC"?"":"M",end:v.method==="BRANCH_ACOUSTIC"?"":"E",mainEdge:v.method==="BRANCH_ACOUSTIC"?"":"ML",flowBasis:v.flowBasis,velocity:v.velocity,mass:v.mass,viscosity:v.viscosity,mouthCondition:v.mouth,endCorrection:v.endCorrection,modes:v.modes,tolerance:v.tolerance,sweeps:v.sweeps},sourceNote:"Explicit quick network geometry and declarations; no plant source unless independently reviewed: "+basis});
 // Source-bound quick draft, separate review below; do not assert qualification.
 return {draft:d,method:v.method};
}
