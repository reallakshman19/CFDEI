// V4: EI T2.7 fatigue screening LOF at the declared branches and welded supports of one flare case.
// Consumes the exact V3 point-power receipt; V2 and V3 results are not modified.
import {aivFatigueLof,supportEquivalentMm,T27_LIMITS,type FatigueResult} from "../engineering/aivFatigueLof.ts";
import {csvCell} from "../engineering/csvSafe.ts";
import {calculatePointCandidate,TEST_TRIM_CAUTION,usesTestTrim,type PointReceipt} from "./aivPointCandidate.ts";
import {FLARE_LIMITS,points,sha256,type FlareDocument,type FlareReceipt} from "./flareNetwork.ts";
import {validId} from "./networkDocument.ts";
export const FATIGUE_PLAN_SCHEMA="CFDEI-aiv-fatigue-plan/2" as const,FATIGUE_RECEIPT_SCHEMA="CFDEI-aiv-fatigue-receipt/2" as const;
export const FATIGUE_AUTHORITY="EI_T2.7_SCREENING_ONLY_NOT_DESIGN_APPROVAL" as const;
export const FATIGUE_METHOD={source:"Energy Institute, Guidelines for the Avoidance of Vibration Induced Fatigue in Process Pipework, 2nd ed., January 2008, with errata",locator:"Technical Module T2.7, fatigue stage",acceptance:"Accepted by the repository owner for screening use, 2026-12-23",limits:T27_LIMITS,supportRule:"Welded support treated as a branch of diameter min(length along pipe, main OD x sin(included angle / 2)), without the weldolet factor. Not part of the EI flowchart; accepted by the repository owner for screening use, 2026-12-23",wallRule:"D/T uses the main wall less the declared corrosion allowance",benchmark:"Appendix D.2.3: final LOF 0.29 reproduced; FLM1 1.2110 calculated vs 1.2133 published, equation used as written"} as const;
export const FATIGUE_WARNINGS=[
 "Screening only. Not design approval, and not a check of welds, supports, small-bore bending or other mechanisms.",
 "Welded supports use an owner-accepted equivalent-diameter rule that is not in the EI flowchart. It does not rate the support weld itself.",
 "Wall-thickness changes, full-encirclement supports and intrusive fittings are also AIV discontinuities but have no rule here.",
 "Added sound power from sonic flow at a downstream tee or size change is not detected. Declare it as its own source.",
 "Point sound power comes from the step above, which is also screening only and carries its own review limits.",
] as const;
export type Connection="unreviewed"|"weldolet"|"other-branch"|"support";
export type Material="unreviewed"|"duplex"|"not-duplex";
export type FatigueRow={pointId:string;connection:Connection;material:Material;mainOdMm:string;mainWallMm:string;corrosionMm:string;branchOdMm:string;supportLengthMm:string;supportAngleDeg:string;basis:string;revision:string;reviewed:boolean};
export type FatiguePlan={schema:typeof FATIGUE_PLAN_SCHEMA;documentId:string;revision:number;acknowledged:boolean;allConnectionsDeclared:boolean;rows:FatigueRow[]};
export type FatiguePoint={pointId:string;status:"assessed"|"unassessed";reason:string;pointPwlDb:number|null;declaration:FatigueRow;effectiveWallMm:number|null;equivalentOdMm:number|null;result:FatigueResult|null;lof:number|null};
export type FatigueReceipt={schema:typeof FATIGUE_RECEIPT_SCHEMA;authority:typeof FATIGUE_AUTHORITY;method:typeof FATIGUE_METHOD;engineeringQualified:false;documentId:string;caseId:string;group:string;planRevision:number;pointInputSha256:string;sourceInputSha256:string;canonicalInput:string;inputSha256:string;plan:FatiguePlan;points:FatiguePoint[];highestLof:number|null;highestReason:string;lineLof:null;warnings:readonly string[]};
const fail=(m:string):never=>{throw Error(m);};
function rec(x:unknown,keys:string[]){if(!x||typeof x!=="object"||Array.isArray(x))fail("Expected fatigue record");const r=x as Record<string,unknown>;if(Object.keys(r).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(r,k)))fail("Unexpected or missing fatigue plan field");return r;}
const str=(x:unknown,max:number):string=>typeof x==="string"&&x.length<=max?x:fail("Invalid bounded text");
const bool=(x:unknown):boolean=>typeof x==="boolean"?x:fail("Explicit review flag required");
const one=<T extends string>(x:unknown,opts:readonly T[]):T=>opts.includes(x as T)?x as T:fail("Invalid fatigue choice");
export const blankFatigue=(pointId:string):FatigueRow=>({pointId,connection:"unreviewed",material:"unreviewed",mainOdMm:"",mainWallMm:"",corrosionMm:"",branchOdMm:"",supportLengthMm:"",supportAngleDeg:"",basis:"",revision:"",reviewed:false});
export function readFatiguePlan(raw:unknown,reset=false):FatiguePlan{
 const r=rec(raw,["schema","documentId","revision","acknowledged","allConnectionsDeclared","rows"]);
 const old=r.schema==="CFDEI-aiv-fatigue-plan/1";if(old)reset=true; // older plans reopen for a fresh review
 if(!old&&r.schema!==FATIGUE_PLAN_SCHEMA||!validId(r.documentId)||!Number.isSafeInteger(r.revision)||Number(r.revision)<0||Number(r.revision)>=Number.MAX_SAFE_INTEGER)fail("Invalid fatigue plan schema or revision");
 if(!Array.isArray(r.rows)||r.rows.length>FLARE_LIMITS.points)fail("Fatigue plan exceeds the point limit");
 const rows=(r.rows as unknown[]).map(x=>{const added={corrosionMm:"",supportLengthMm:"",supportAngleDeg:""},fields=Object.keys(blankFatigue("")),v=old?{...rec(x,fields.filter(k=>!(k in added))),...added}as Record<string,unknown>:rec(x,fields);if(!validId(v.pointId))fail("Stable point identity required");
  return {pointId:v.pointId as string,connection:one(v.connection,old?["unreviewed","weldolet","other-branch"]as const:["unreviewed","weldolet","other-branch","support"]as const),material:one(v.material,["unreviewed","duplex","not-duplex"] as const),mainOdMm:str(v.mainOdMm,40),mainWallMm:str(v.mainWallMm,40),corrosionMm:str(v.corrosionMm,40),branchOdMm:str(v.branchOdMm,40),supportLengthMm:str(v.supportLengthMm,40),supportAngleDeg:str(v.supportAngleDeg,40),basis:str(v.basis,500),revision:str(v.revision,200),reviewed:bool(v.reviewed)&&!reset};});
 if(new Set(rows.map(x=>x.pointId)).size!==rows.length)fail("Duplicate fatigue point");
 return {schema:FATIGUE_PLAN_SCHEMA,documentId:r.documentId as string,revision:r.revision as number,acknowledged:bool(r.acknowledged)&&!reset,allConnectionsDeclared:bool(r.allConnectionsDeclared)&&!reset,rows};
}
export function parseFatiguePlan(text:string,reset=false){if(new TextEncoder().encode(text).length>FLARE_LIMITS.bytes)fail("Fatigue plan exceeds 5 MiB");return readFatiguePlan(JSON.parse(text),reset);}
const samePoints=(d:FlareDocument,p:FatiguePlan)=>JSON.stringify([...points(d.graph)].sort())===JSON.stringify(p.rows.map(x=>x.pointId).sort());
/** Geometry is independent of the operating case, so a plan is bound to the network and its points only. */
export const fatiguePlanMatches=(d:FlareDocument,p:FatiguePlan|null):p is FatiguePlan=>!!p&&p.documentId===d.graph.documentId&&samePoints(d,p);
/** Keeps the geometry of points that still exist; every review must be repeated. */
export function newFatiguePlan(d:FlareDocument,previous?:FatiguePlan|null):FatiguePlan{
 const keep=previous?.documentId===d.graph.documentId?previous:null;
 return readFatiguePlan({schema:FATIGUE_PLAN_SCHEMA,documentId:d.graph.documentId,revision:keep?keep.revision+1:0,acknowledged:false,allConnectionsDeclared:false,rows:points(d.graph).map(id=>({...(keep?.rows.find(r=>r.pointId===id)??blankFatigue(id)),reviewed:false}))});
}
export const reviseFatiguePlan=(p:FatiguePlan,patch:Partial<Pick<FatiguePlan,"acknowledged"|"allConnectionsDeclared"|"rows">>)=>readFatiguePlan({...p,...patch,revision:p.revision+1});
export function fatigueCanonical(p:FatiguePlan,r:PointReceipt){return JSON.stringify({schema:FATIGUE_RECEIPT_SCHEMA,documentId:r.documentId,caseId:r.caseId,pointInputSha256:r.inputSha256,points:r.points.map(x=>({pointId:x.pointId,pwlDb:x.combinedPointPwlDb})),plan:{...p,rows:[...p.rows].sort((a,b)=>a.pointId.localeCompare(b.pointId))}});}
export const fatigueReceiptCurrent=(d:FlareDocument,p:FatiguePlan|null,r:PointReceipt|null,pointCurrent:boolean,x:FatigueReceipt|null)=>!!x&&!!r&&pointCurrent&&fatiguePlanMatches(d,p)&&x.canonicalInput===fatigueCanonical(p,r);
const number=(x:string,label:string)=>{const v=Number(x);return x.trim()&&Number.isFinite(v)&&v>0?v:fail(label+" requires a positive value");};
type Assessed={result:FatigueResult;effectiveWallMm:number;equivalentOdMm:number};
function assess(d:FlareDocument,row:FatigueRow,pwl:number|null,idText:string,pointReason:string):Assessed{
 if(row.connection==="unreviewed"||row.material==="unreviewed")fail("Declare the connection type and whether the main line is duplex");
 if(!row.reviewed||!row.basis.trim()||!row.revision.trim())fail("Review the connection geometry with its basis and revision");
 const od=number(row.mainOdMm,"Main OD (mm)"),wall=number(row.mainWallMm,"Main wall (mm)"),corrosion=Number(row.corrosionMm);
 if(!row.corrosionMm.trim()||!Number.isFinite(corrosion)||corrosion<0)fail("Declare the corrosion allowance (mm); enter 0 if none");
 if(corrosion>=wall)fail("Corrosion allowance leaves no main wall");
 const equivalentOdMm=row.connection==="support"?supportEquivalentMm(number(row.supportLengthMm,"Support length (mm)"),number(row.supportAngleDeg,"Support angle (degrees)"),od):number(row.branchOdMm,"Branch OD (mm)"),effectiveWallMm=wall-corrosion;
 if(pwl===null)fail("Point sound power not available: "+pointReason);
 // Attenuation used the reviewed main ID, so the uncorroded wall has to describe the same pipe.
 const decimals=/\.(\d+)$/.exec(idText.trim())?.[1].length??0,tolerance=.5*10**-decimals+1e-8;
 if(Math.abs(od-2*wall-Number(idText))>tolerance)fail("Main OD and wall give ID "+(od-2*wall).toFixed(2)+" mm, but the point step used "+idText+" mm");
 const host=d.graph.attachments.find(a=>a.id===row.pointId)?.hostEdgeId;
 for(const e of d.graph.edges.filter(e=>host?e.id===host:e.to===row.pointId)){const s=d.edgeReviews.find(x=>x.edgeId===e.id);
  if(s?.odM&&Math.abs(Number(s.odM)*1000-od)>.05||s?.wallM&&Math.abs(Number(s.wallM)*1000-wall)>.005)fail("Main OD or wall differs from the section recorded on "+e.id);}
 return {equivalentOdMm,effectiveWallMm,result:aivFatigueLof({pwlDb:pwl!,mainOdMm:od,mainWallMm:effectiveWallMm,branchOdMm:equivalentOdMm,weldolet:row.connection==="weldolet",duplex:row.material==="duplex"})};
}
export async function calculateFatigue(d:FlareDocument,source:FlareReceipt,r:PointReceipt,raw:FatiguePlan):Promise<FatigueReceipt>{
 const p=readFatiguePlan(raw);if(!fatiguePlanMatches(d,p))fail("Fatigue plan does not match the points of this network; update the plan first");
 if(!p.acknowledged)fail("Acknowledge screening-only use first");
 // Recompute the point step instead of trusting the supplied receipt.
 if(JSON.stringify(await calculatePointCandidate(d,source,r.plan))!==JSON.stringify(r))fail("Point receipt does not match the current source case");
 const rows=r.points.map((x):FatiguePoint=>{const row=p.rows.find(q=>q.pointId===x.pointId)!,id=r.plan.assessments.find(q=>q.pointId===x.pointId)!.mainInsideDiameterMm;
  try{const {result,effectiveWallMm,equivalentOdMm}=assess(d,row,x.combinedPointPwlDb,id,x.reason);return {pointId:x.pointId,status:"assessed",reason:result.belowCutoff?"Below 155 dB: T2.7 assigns 0.29 without a fatigue-life calculation"+(result.lofAtCutoff!>=.5?". Caution: this connection would score "+result.lofAtCutoff!.toFixed(2)+" at 155 dB, so check the margin in the sound power":""):"T2.7 fatigue-life calculation"+(row.connection==="support"?" with the accepted support rule":"")+(usesTestTrim(x)?". "+TEST_TRIM_CAUTION:""),pointPwlDb:x.combinedPointPwlDb,declaration:row,effectiveWallMm,equivalentOdMm,result,lof:result.lof};}
  catch(e){return {pointId:x.pointId,status:"unassessed",reason:e instanceof Error?e.message:String(e),pointPwlDb:x.combinedPointPwlDb,declaration:row,effectiveWallMm:null,equivalentOdMm:null,result:null,lof:null};}});
 const missing=rows.filter(x=>x.lof===null).map(x=>x.pointId),complete=rows.length>0&&!missing.length&&p.allConnectionsDeclared;
 const canonicalInput=fatigueCanonical(p,r);
 return {schema:FATIGUE_RECEIPT_SCHEMA,authority:FATIGUE_AUTHORITY,method:FATIGUE_METHOD,engineeringQualified:false,documentId:d.graph.documentId,caseId:r.caseId,group:r.group,planRevision:p.revision,pointInputSha256:r.inputSha256,sourceInputSha256:r.sourceInputSha256,canonicalInput,inputSha256:await sha256(canonicalInput),plan:p,points:rows,
  highestLof:complete?Math.max(...rows.map(x=>x.lof!)):null,highestReason:complete?"Highest of all declared connections":missing.length?"Not reported: "+missing.join(", ")+" not assessed":"Not reported: confirm that every connection is declared",lineLof:null,warnings:FATIGUE_WARNINGS};
}
export function fatigueCsv(r:FatigueReceipt){return [["case","group","point","status","authority","lof","lof_band","lof_at_155_db","point_pwl_db","main_od_mm","main_wall_mm","corrosion_allowance_mm","effective_wall_mm","main_d_over_t","branch_od_mm","support_length_mm","support_angle_deg","equivalent_od_mm","connection","main_material","a","s","b","log10_n","d_over_d","flm1","flm2","flm3","final_log10_n","lf","reason","basis","revision","fatigue_input_sha256","point_input_sha256","warnings"],
 ...r.points.map(p=>{const c=p.result?.chain,q=p.declaration;return [r.caseId,r.group,p.pointId,p.status,r.authority,p.lof,p.result?.band??null,p.result?.lofAtCutoff??null,p.pointPwlDb,q.mainOdMm,q.mainWallMm,q.corrosionMm,p.effectiveWallMm,p.result?.dOverT??null,q.connection==="support"?null:q.branchOdMm,q.connection==="support"?q.supportLengthMm:null,q.connection==="support"?q.supportAngleDeg:null,p.equivalentOdMm,q.connection,q.material,c?.a??null,c?.s??null,c?.b??null,c?.log10N??null,c?.dOverD??null,c?.flm1??null,c?.flm2??null,c?.flm3??null,c?.finalLog10N??null,c?.lf??null,p.reason,q.basis,q.revision,r.inputSha256,r.pointInputSha256,r.warnings.join(" ")];})].map(x=>x.map(csvCell).join(",")).join("\r\n")+"\r\n";}
