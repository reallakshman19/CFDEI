import type {FlareDocument,FlareReceipt} from "./flareNetwork.ts";
import {currentFlareReceipt} from "./flareNetwork.ts";
import type {PointReceipt} from "./aivPointCandidate.ts";
import {calculatePointCandidate,sumSameCasePointPower} from "./aivPointCandidate.ts";
import {sha256} from "./flareNetwork.ts";

export const R12_HOLDS=["Controlled source qualification requires independent OD/Dt/PWL and device/nozzle evidence; no guessed trim or vendor sizing.","General acoustic domain, upstream/reflected propagation and mean flow are unqualified.","Local shell/solid dynamic stress, excitation spectra and duty are not assessed by a beam or point PWL."] as const;
export type SimultaneousContribution={sourceId:string;caseId:string;pointId:string;group:string;levelDb:number|null;routeReviewed:boolean};
export function reviewedIncoherentSum(rows:SimultaneousContribution[],reviewed:boolean,basis:string) {
 if(!reviewed||!basis.trim())throw Error("Explicit same-case simultaneity and incoherence evidence required");
 if(rows.some(r=>!r.routeReviewed||r.levelDb===null))throw Error("Unresolved source or route; no partial sum");
 return sumSameCasePointPower(rows.map(r=>({...r,pointPwlDb:r.levelDb!})));
}
export function cutoffInterval(nominal:number,minus:number,plus:number,basis:string){
 if(![nominal,minus,plus].every(Number.isFinite)||minus<0||plus<0||!basis.trim())throw Error("Explicit finite nonnegative uncertainty and evidence basis required");
 const lower=nominal-minus,upper=nominal+plus;
 if(!Number.isFinite(lower)||!Number.isFinite(upper))throw Error("Uncertainty interval exceeds numeric domain");
 const status=lower<155&&upper>=155?"REVIEW_CUTOFF":upper<155?"BELOW_CUTOFF":"AT_OR_ABOVE_CUTOFF";
 return {lowerDb:lower,upperDb:upper,cutoffDb:155,status,engineeringQualified:false as const};
}
export type R12Review={simultaneousReviewed:boolean;simultaneityBasis:string;pressureBasis:string;flowBasis:string;pwlBasis:string;boundaryBasis:string;uncertaintyMinusDb:string;uncertaintyPlusDb:string;uncertaintyBasis:string;connectionInventoryBasis:string};
export const blankR12Review=():R12Review=>({simultaneousReviewed:false,simultaneityBasis:"",pressureBasis:"",flowBasis:"",pwlBasis:"",boundaryBasis:"",uncertaintyMinusDb:"",uncertaintyPlusDb:"",uncertaintyBasis:"",connectionInventoryBasis:""});
export const r12Key=(source:FlareReceipt,point:PointReceipt,review:R12Review)=>JSON.stringify({source,point,review});
export function r12Current(doc:FlareDocument,caseId:string,source:FlareReceipt|null,point:PointReceipt|null,pointCurrent:boolean,review:R12Review,receipt:R12Receipt|null){
 return !!source&&!!point&&pointCurrent&&currentFlareReceipt(doc,caseId,source)&&receipt?.canonicalInput===r12Key(source,point,review);
}
const num=(s:string)=>s.trim()?Number(s):NaN;
export async function assessR12(doc:FlareDocument,caseId:string,source:FlareReceipt,point:PointReceipt,pointCurrent:boolean,review:R12Review){
 if(!pointCurrent||!currentFlareReceipt(doc,caseId,source)||point.documentId!==source.documentId||point.caseId!==caseId||point.sourceInputSha256!==source.inputSha256||point.sourceReceiptSha256!==await sha256(JSON.stringify(source)))throw Error("Exact current source and point receipt required");
 const verifiedPoint=await calculatePointCandidate(doc,source,point.plan);
 if(JSON.stringify(verifiedPoint)!==JSON.stringify(point))throw Error("Point receipt content does not replay from current source and plan");
 const active=source.sources.filter(s=>s.declaration.state==="active"),unknown=source.sources.filter(s=>s.declaration.state==="unknown");
 const inventory=source.sources.map(s=>({sourceId:s.sourceId,caseId,state:s.declaration.state,device:s.declaration.device,sourcePwlDb:s.result?.values.source_pwl_db??null,idealNozzle:s.result?.values.ideal_nozzle??null,actualSonicDeclaration:s.inputs.sonic_factor??null,inputs:s.inputs,operatingBasis:s.declaration.basis,sourceEvidence:s.declaration.evidence??null,declaredTrimNotAutomaticallyApplied:s.declaration.trimDb,trimBasis:s.declaration.trimBasis}));
 const missing=active.filter(s=>s.status!=="assessed"||!s.declaration.evidence||!s.declaration.basis.trim()||!s.declaration.device||!s.inputs.mass_kg_s||!s.inputs.pressure_basis||!s.inputs.up_pa||!s.inputs.down_pa||!s.inputs.temperature_k||!s.inputs.molar_mass_kg_kmol);
 const bases=[review.pressureBasis,review.flowBasis,review.pwlBasis,review.boundaryBasis,review.connectionInventoryBasis];
 const points=point.points.map(p=>{
  let reason="",combinedDb:number|null=null,interval:ReturnType<typeof cutoffInterval>|null=null;
  try{
   if(missing.length||unknown.length||bases.some(s=>!s.trim()))throw Error("Incomplete source, device boundary, pressure/flow/PWL or connection inventory provenance");
   if(p.caseId!==caseId||p.group!==point.group||p.status!=="candidate"||p.combinedPointPwlDb===null)throw Error("Point relationship unresolved; no partial sum");
   if(new Set(p.contributions.map(c=>c.sourceId)).size!==inventory.length||inventory.some(s=>!p.contributions.some(c=>c.sourceId===s.sourceId)))throw Error("Incomplete point contribution inventory");
   const contributions=p.contributions.filter(c=>c.status==="candidate");
   const candidates=contributions.map(c=>({sourceId:c.sourceId,caseId:c.caseId,pointId:c.pointId,group:c.group,levelDb:c.pointPwlDb,routeReviewed:c.pathReview?.reviewed===true&&c.pathReview.applicability==="applicable"&&c.physicalDistanceM!==null}));
   if(p.contributions.some(c=>c.status==="unknown"||c.status==="unassessed"))throw Error("Unresolved contribution");
   const value=reviewedIncoherentSum(candidates,review.simultaneousReviewed,review.simultaneityBasis);
   if(Math.abs(value-p.combinedPointPwlDb)>1e-9)throw Error("Existing point sum mismatch");
   interval=cutoffInterval(value,num(review.uncertaintyMinusDb),num(review.uncertaintyPlusDb),review.uncertaintyBasis);
   combinedDb=value;
   reason=interval.status==="REVIEW_CUTOFF"?"Uncertainty crosses 155 dB; escalate review, do not select a low branch or smooth cutoff.":"Bounded arithmetic only; engineering qualification held.";
  }catch(e){reason=e instanceof Error?e.message:String(e);}
  return {pointId:p.pointId,status:interval?.status??"UNASSESSED",combinedDb,interval,reason,pointLof:null};
 });
 const canonicalInput=r12Key(source,point,review);
 return {schema:"CFDEI-AIV-R12-review/1" as const,caseId,documentId:source.documentId,group:point.group,sourceInputSha256:source.inputSha256,pointInputSha256:point.inputSha256,inputSha256:await sha256(canonicalInput),canonicalInput,review,inventory,points,engineeringQualified:false as const,pointLof:null,lineLof:null,testOnlyTrim:point.points.some(p=>p.contributions.some(c=>c.modifier?.trimMode==="qualification-fixture-reduction")),holds:R12_HOLDS};
}
export type R12Receipt=Awaited<ReturnType<typeof assessR12>>;
