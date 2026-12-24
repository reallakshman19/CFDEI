import {emptyFitNetwork,readFitNetwork,prepareFitNetwork,type NetworkModalDraft,type Triple,fields,type Field} from "./fitNetworkCandidate.ts";
import {readNetworkDocument,type NetworkAttachment} from "./networkDocument.ts";
export type QuickSupport={condition:""|"free"|"pin"|"clamp"|"spring";stiffness:string};
export type QuickFitRoute={caseId:string;basis:string;lengths:string;od:string;wall:string;young:string;density:string;mass:""|"dry"|"filled";fluidDensity:string;supports:QuickSupport[];localFrameAccepted:boolean};
export const blankQuickSupport=():QuickSupport=>({condition:"",stiffness:""});
export const blankQuickFit=():QuickFitRoute=>({caseId:"",basis:"",lengths:"",od:"",wall:"",young:"",density:"",mass:"",fluidDensity:"",supports:[],localFrameAccepted:false});
function value(raw:string,label:string,allowZero=false){const x=Number(raw);if(!raw.trim()||!Number.isFinite(x)||(allowZero?x<0:x<=0))throw Error(label+" requires explicit "+(allowZero?"nonnegative":"positive")+" SI value");return x}
export function fitQuickLengths(text:string){if(!text.trim())return [];const parts=text.split(/[,;\n]/);if(parts.length>16)throw Error("Maximum 16 declared straight segments");return parts.map((x,i)=>value(x,"Segment "+(i+1)+" length"))}
export function createQuickFitRoute(v:QuickFitRoute,documentId:string):NetworkModalDraft{
 const lengths=fitQuickLengths(v.lengths);
 if(!lengths.length||!v.caseId.trim()||!v.basis.trim()||!v.localFrameAccepted)throw Error("Name case, declare evidence basis, lengths, and explicitly accept the local route frame");
 if(v.supports.length!==lengths.length+1||v.supports.some(s=>!s.condition))throw Error("Choose an explicit condition, including Free, at every node");
 const od=value(v.od,"OD"),wall=value(v.wall,"Wall"),young=value(v.young,"Modulus"),density=value(v.density,"Metal density");
 if(od<=2*wall)throw Error("OD must exceed twice wall");
 if(!v.mass)throw Error("Select dry or filled mass basis");
 const fluid=v.mass==="filled"?value(v.fluidDensity,"Filled fluid density"):null;if(v.mass==="dry"&&v.fluidDensity.trim())throw Error("Dry selection conflicts with entered fluid density");
 let station=0;const stations=[0,...lengths.map(l=>station+=l)];
 const d=emptyFitNetwork(documentId),nodes=stations.map((s,i)=>({id:"N"+i,kind:i===0||i===stations.length-1?"boundary" as const:"junction" as const,label:"Station "+s+" m",position:{x:80+i*600/(stations.length-1),y:180}})),edges=lengths.map((l,i)=>({id:"E"+(i+1),from:nodes[i].id,to:nodes[i+1].id,label:"Span segment "+(i+1),lengthM:l})),attachments:NetworkAttachment[]=[];
 const restraints:NetworkModalDraft["restraints"]=[];
 for(let i=0;i<v.supports.length;i++){const s=v.supports[i];if(s.condition==="free"){if(s.stiffness.trim())throw Error("Free node cannot carry spring stiffness");continue;}if(s.condition!=="spring"&&s.stiffness.trim())throw Error("Only explicit spring can define stiffness");
  const stiffness=s.condition==="spring"?String(value(s.stiffness,"Node "+i+" spring stiffness",true)):"";const id="S"+i,index=i===0?0:i-1;
  attachments.push({id,hostEdgeId:edges[index].id,stationM:i===0?0:lengths[index],kind:"support-reference",label:"Node "+i+" "+s.condition});restraints.push({id,condition:s.condition as "pin"|"clamp"|"spring",stiffness,basis:v.basis+"; explicit local-Y bilateral equivalent at station "+stations[i]+" m",engaged:true});
 }
 const graph=readNetworkDocument({...d.graph,nodes,edges,attachments});
 const vals:Record<Field,string>={od:String(od),wall:String(wall),young:String(young),density:String(density),fluidDensity:fluid===null?"":String(fluid)};
 const next=readFitNetwork({...d,graph,caseId:v.caseId,frame:"Declared local Cartesian +X route, transverse +Y; no plant coordinate authority",plane:["0","1","0"] as Triple,planeBasis:v.basis+"; explicitly accepted +Y transverse",properties:Object.fromEntries(fields.map(k=>[k,{value:vals[k],basis:v.basis}])),mass:v.mass,massBasis:v.basis,coords:nodes.map((n,i)=>({id:n.id,xyz:[String(stations[i]),"0","0"],basis:v.basis+"; explicit local frame from lengths"})),edges:edges.map(e=>({id:e.id,basis:v.basis+"; declared metric straight segment"})),restraints,reviewed:false});
 // Allow authoring but do not claim solve-ready; caller exposes actual review
 // and prepareFitNetwork eligibility. Incomplete/support mechanisms remain warnings.
 return next;
}
