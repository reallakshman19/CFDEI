import {blankSource,editFlareCase,exampleFlare,flareKey,readFlare,currentFlareReceipt,type FlareDocument,type FlareReceipt} from "./flareNetwork.ts";
import {newPointPlan,revisePointPlan,POINT_REFERENCE,pointReceiptCurrent,type PointPlan,type PointReceipt} from "./aivPointCandidate.ts";
import {newFatiguePlan,reviseFatiguePlan,fatigueReceiptCurrent,type FatiguePlan,type FatigueReceipt} from "./aivFatigue.ts";
export const AIV_GRAPH_ID="CV05-D23-CONTROL";
export const AIV_GRAPH_BASIS="EI D.2.3 published worked-example control as mapped in pinned 3D_Converters product-path record. W-1 is the source-mapped point; second RV inactive and W-2 schematic extension are test topology only.";
const geometry={connection:"weldolet" as const,material:"not-duplex" as const,mainOdMm:"168.3",mainWallMm:"7.11",corrosionMm:"0",branchOdMm:"60.3",supportLengthMm:"",supportAngleDeg:"",basis:AIV_GRAPH_BASIS,revision:"CV05-reference",reviewed:true};
export function aivGraphBenchmark(id:string):FlareDocument{
 const x=exampleFlare(id),relief={...blankSource("RV-101"),state:"active" as const,device:"relief-valve" as const,basis:AIV_GRAPH_BASIS,inputs:{pressure_basis:"absolute",up_pa:"9900000",down_pa:"100000",mass_kg_s:"14.856111111111112",temperature_k:"410",molar_mass_kg_kmol:"21.75",sonic_factor:"nonsonic"},trimDb:"",trimBasis:""},idle={...blankSource("RV-102"),state:"inactive" as const};
 const d=readFlare({...x,importNote:AIV_GRAPH_BASIS,graph:{...x.graph,edges:x.graph.edges.map(e=>({...e,lengthM:({"BR-1":.3,"HD-1":.5,"HD-2":7} as Record<string,number>)[e.id]??e.lengthM}))}});
 return editFlareCase({...d,cases:[]},{id:AIV_GRAPH_ID,label:"EI D.2.3 mapped single-point reference",reviewed:false,rows:[relief,idle]});
}
const noReviewKey=(d:FlareDocument)=>{const k=JSON.parse(flareKey(d,AIV_GRAPH_ID));delete k.revision;delete k.graph.engineeringRevision;k.case.reviewed=false;return JSON.stringify(k)};
export function aivGraphReferenceMatches(d:FlareDocument,caseId:string){try{return caseId===AIV_GRAPH_ID&&noReviewKey(d)===noReviewKey(aivGraphBenchmark(d.graph.documentId))}catch{return false}}
export function aivGraphPointPlan(d:FlareDocument,r:FlareReceipt):PointPlan{
 if(!aivGraphReferenceMatches(d,r.caseId)||!currentFlareReceipt(d,r.caseId,r))throw Error("Exact current AIV reference source receipt required.");
 const p=newPointPlan(d,r);return revisePointPlan(p,{group:"D23 single active source reference",acknowledged:true,modifiers:p.modifiers.map(x=>({...x,trimMode:"none",basis:AIV_GRAPH_BASIS,revision:"CV05-reference",reviewed:true})),assessments:p.assessments.map(x=>({...x,mainInsideDiameterMm:"154.08",basis:AIV_GRAPH_BASIS,revision:"CV05-reference",reviewed:x.pointId==="W-1"})),paths:p.paths.map(x=>({...x,applicability:"applicable",distanceBasis:AIV_GRAPH_BASIS,distanceRevision:"CV05-reference",uniformMainIdReviewed:true,reviewed:x.pointId==="W-1"}))});
}
export function aivGraphFatiguePlan(d:FlareDocument):FatiguePlan{
 if(!aivGraphReferenceMatches(d,AIV_GRAPH_ID))throw Error("Exact AIV reference graph required.");const p=newFatiguePlan(d);return reviseFatiguePlan(p,{acknowledged:true,allConnectionsDeclared:false,rows:p.rows.map(x=>x.pointId==="W-1"?{...x,...geometry}:x)});
}
const stripRevision=(p:PointPlan|FatiguePlan)=>JSON.stringify({...p,revision:0});
export function aivGraphValidation(d:FlareDocument,source:FlareReceipt|null,point:PointReceipt|null,plan:FatiguePlan,fatigue:FatigueReceipt|null,pointCurrent:boolean){
 const matching=aivGraphReferenceMatches(d,AIV_GRAPH_ID),sourceCurrent=!!source&&currentFlareReceipt(d,AIV_GRAPH_ID,source);
 let pointMatch=false,fatigueMatch=false;try{pointMatch=!!source&&!!point&&pointCurrent&&pointReceiptCurrent(d,AIV_GRAPH_ID,point.plan,source,point)&&stripRevision(point.plan)===stripRevision(aivGraphPointPlan(d,source));fatigueMatch=pointMatch&&stripRevision(plan)===stripRevision(aivGraphFatiguePlan(d))}catch{}
 const current=fatigueMatch&&fatigueReceiptCurrent(d,plan,point,pointCurrent,fatigue);
 const w=pointCurrent?point?.points.find(x=>x.pointId==="W-1"):null,f=current?fatigue?.points.find(x=>x.pointId==="W-1"):null;
 const s=sourceCurrent?source?.sources.find(x=>x.sourceId==="RV-101")?.result?.values.source_pwl_db:null;
 const ms:[string,string,number,number,unknown][]=[
 ["Source sound power","dB",164.68326964253205,1e-6,s],
 ["Source-to-W1 distance","m",.8,1e-10,w?.contributions.find(x=>x.sourceId==="RV-101")?.physicalDistanceM],
 ["Point sound power","dB",164.68326964253205-60*.8/154.08,1e-6,w?.combinedPointPwlDb],
 ["Fatigue curve Lf","",.31,.005,f?.result?.chain?.lf],
 ["Published FLM1 (known difference)","",1.2133,.0001,f?.result?.chain?.flm1],
 ["T2.7 reported LOF","",.29,1e-12,f?.lof]];
 const comparisons=ms.map(([quantity,unit,expected,tolerance,actual])=>{const value=typeof actual==="number"?actual:null,delta=value===null?null:value-expected;return {quantity,unit,expected,actual:value,signedError:delta,tolerance,status:!matching?"NOT_COMPARABLE":delta===null?"NOT_RUN_OR_UNASSESSED":Math.abs(delta)<=tolerance?"MATCH":"SOURCE_DISCREPANCY"}});
 return {schema:"CFDEI-aiv-graph-validation/1",benchmark_id:AIV_GRAPH_ID,case_id:d.graph.documentId,method_classes:["Empirical EI source sound power correlation","Analytical attenuation and logarithmic power addition","Empirical EI T2.7 fatigue LOF"],source_reference:POINT_REFERENCE,source_basis:AIV_GRAPH_BASIS,status:!matching?"REFERENCE_INPUT_CHANGED":!pointMatch||!fatigueMatch?"REFERENCE_REVIEW_OR_PLAN_INCOMPLETE":!current?"NOT_RUN":comparisons.some(c=>c.status==="SOURCE_DISCREPANCY")?"SOURCE_DISCREPANCY":"REFERENCE_MATCH",source_receipt:sourceCurrent?source:null,point_receipt:pointMatch?point:null,fatigue_receipt:current?fatigue:null,source_input_sha256:sourceCurrent?source!.inputSha256:null,point_input_sha256:pointMatch?point!.inputSha256:null,fatigue_input_sha256:current?fatigue!.inputSha256:null,comparisons,engineeringQualified:false,highest_line_lof:null,warnings:["Published FLM1 discrepancy retained, not tuned.","W-2 is schematic only and remains unassessed. No full-line LOF, acoustic mode, CFD, fatigue life approval or plant qualification."]};
}
