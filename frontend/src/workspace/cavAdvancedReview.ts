// R18 reviewed valve/stage/pressure evidence, not IEC/vendor cavitation model.
// No new severity, valve sizing, choking, erosion or fatigue calculation.
import type {Receipt} from './cavitationNetwork.ts';
import {physicalCavitation,type CavPhysicalRegime} from '../engineering/cavitationDisposition.ts';
import {canonicalBinding,bindingSha256} from './sourceBindingDigest.ts';
export type StageEvidence={p1:string;p2:string;local:string;pv:string;temperatureK:string;uncertaintyPa:string;source:string};
export type AdvancedCavReview={caseId:string;deviceId:string;parentSha256:string;phase:''|'liquid';datum:''|'absolute';trim:string;openingPercent:string;stageCount:string;vendorBasis:string;fl:string;ff:string;criticalPa:string;criticalBasis:string;stages:StageEvidence[];downstreamPa:string;downstreamPv:string;downstreamUncertainty:string;downstreamBasis:string;reviewed:boolean};
export const blankStage=():StageEvidence=>({p1:'',p2:'',local:'',pv:'',temperatureK:'',uncertaintyPa:'',source:''});
export const blankAdvanced=(parent:Receipt):AdvancedCavReview=>({caseId:parent.request.caseId,deviceId:parent.request.deviceId,parentSha256:parent.inputSha256,phase:'',datum:'',trim:'',openingPercent:'',stageCount:'',vendorBasis:'',fl:'',ff:'',criticalPa:'',criticalBasis:'',stages:[],downstreamPa:'',downstreamPv:'',downstreamUncertainty:'',downstreamBasis:'',reviewed:false});
export type AdvancedStage={index:number;physicalRegime:CavPhysicalRegime|'UPSTREAM_NOT_ABOVE_VAPOR'|'MISSING_STAGE_PRESSURE_EVIDENCE';status:'REVIEW_REQUIRED'|'DIAGNOSTIC_ONLY';reason:string;data:StageEvidence};
export type AdvancedCavReceipt={schema:'CFDEI-cav-advanced-review/1';parentInputSha256:string;caseId:string;deviceId:string;inputSha256:string;canonicalInput:string;stages:AdvancedStage[];pressureReconciliation:'EXACT_REVIEWED_STATIONS'|'HELD';outletPersistence:string;criticalRatio:number|null;disposition:'REVIEW_REQUIRED'|'DIAGNOSTIC_ONLY';held:string[];historicalCandidateLof:number|null;engineeringLof:null;choking:null;erosion:null;fatigueLife:null;engineeringQualified:false;scope:string};
function opt(v:string,label:string,min=0,strict=false){if(typeof v!=='string')throw Error(label+' must be explicit text');if(!v.trim())return undefined;const n=Number(v);if(!Number.isFinite(n)||n<min||strict&&n===min)throw Error(label+' outside numerical domain');return n}
export function proposeSingleStage(parent:Receipt,review:AdvancedCavReview):AdvancedCavReview{
 if(review.stageCount!=='1')throw Error('Explicitly declare a one-stage device first');const i=parent.request.input,t=parent.request.sourceBasis.temperatureK;
 if(i.p1===undefined||i.p2===undefined||i.pv===undefined||t===null)throw Error('Parent absolute pressure and vapor evidence missing');
 return {...review,stages:[{p1:String(i.p1),p2:String(i.p2),local:i.local===undefined?'':String(i.local),pv:String(i.pv),temperatureK:String(t),uncertaintyPa:i.uncertainty===undefined?'':String(i.uncertainty),source:'Explicit proposal from parent reviewed pressure evidence; confirm stage applicability'}],reviewed:false};
}
export function evaluateCavAdvanced(parent:Receipt,d:AdvancedCavReview):AdvancedCavReceipt{
 if(parent.engineeringQualified!==false||parent.engineeringLof!==null||bindingSha256(parent.canonicalInput)!==parent.inputSha256||d.parentSha256!==parent.inputSha256||d.caseId!==parent.request.caseId||d.deviceId!==parent.request.deviceId)throw Error('Current exact parent device/case receipt required');
 if(!d.reviewed||d.phase!=='liquid'||d.datum!=='absolute'||!d.caseId.trim())throw Error('Explicit liquid, common absolute pressure and stage evidence review required');
 const count=opt(d.stageCount,'Stage count',0,true);if(count===undefined||!Number.isInteger(count)||count>8)throw Error('Declare integer stage count 1–8; no stage inference');
 if(d.stages.length!==count)throw Error('Stage list must match declared count; add explicit unknown blank rows');
 const held:string[]=['Controlled IEC/vendor valve sizing/cavitation authority not admitted','No qualified erosion, acoustic vibration or fatigue life model'];
 const opening=opt(d.openingPercent,'Valve opening percent');if(opening!==undefined&&opening>100)throw Error('Valve opening must be 0–100%');
 const fl=opt(d.fl,'Vendor FL',0,true),ff=opt(d.ff,'Vendor FF',0,true);if((fl??0)>1||(ff??0)>1)throw Error('FL and FF must be <=1');
 if(!d.vendorBasis.trim()||!d.trim.trim()||opening===undefined||fl===undefined||ff===undefined)held.push('Vendor trim/opening/FL/FF operating evidence incomplete; no inferred choke or coefficient');
 if((fl!==undefined||ff!==undefined)&&!d.vendorBasis.trim())throw Error('Explicit coefficient source required');
 const pc=opt(d.criticalPa,'Critical pressure absolute',0,true),parentPv=parent.request.input.pv;
 if(pc!==undefined&&!d.criticalBasis.trim())throw Error('Critical pressure property source required');if(pc!==undefined&&parentPv!==undefined&&parentPv>=pc)throw Error('Vapor pressure is not below declared critical pressure');
 if(pc===undefined||parentPv===undefined)held.push('Critical-pressure / vapor-pressure ratio unassessed');
 let reconcile=true;const stages:AdvancedStage[]=d.stages.map((s,index)=>{
  const p1=opt(s.p1,'Stage P1',0,true),p2=opt(s.p2,'Stage P2'),local=opt(s.local,'Stage Pmin'),pv=opt(s.pv,'Stage Pv',0,true),temp=opt(s.temperatureK,'Stage operating T',0,true),u=opt(s.uncertaintyPa,'Stage combined pressure uncertainty');
  if(p1!==undefined&&p2!==undefined&&p2>p1||local!==undefined&&p2!==undefined&&local>p2)throw Error('Contradictory declared stage pressure: Pmin <= P2 <= P1 required');
  if(p1===undefined||p2===undefined||pv===undefined||temp===undefined||u===undefined||!s.source.trim()){held.push('Stage '+(index+1)+' incomplete pressure, temperature, uncertainty, or source evidence');reconcile=false;return {index:index+1,physicalRegime:'MISSING_STAGE_PRESSURE_EVIDENCE',status:'REVIEW_REQUIRED',reason:'No guessed stage pressure or recovery.',data:structuredClone(s)}}
  if(index===0&&p1!==parent.request.input.p1||index===count-1&&p2!==parent.request.input.p2||index>0&&p1!==Number(d.stages[index-1]!.p2)){held.push('Stage '+(index+1)+' interface pressure does not exactly match parent/adjacent stated station; reconcile explicitly.');reconcile=false}
  if(pc!==undefined&&pv>=pc)throw Error('Stage vapor pressure is not below declared critical pressure');
  if(p1<=pv+u){held.push('Stage '+(index+1)+' incoming phase not verified single liquid');return {index:index+1,physicalRegime:'UPSTREAM_NOT_ABOVE_VAPOR',status:'REVIEW_REQUIRED',reason:'Single-phase inlet not demonstrated; no stage cavitation/flash inference.',data:structuredClone(s)}}
  const x=physicalCavitation(p1,p2,pv,local,u,null);if(x.physicalRegime!=='NO_SUBSATURATION_AT_DECLARED_STATIONS')held.push('Stage '+(index+1)+' '+x.physicalRegime);
  return {index:index+1,physicalRegime:x.physicalRegime,status:x.physicalRegime==='NO_SUBSATURATION_AT_DECLARED_STATIONS'?'DIAGNOSTIC_ONLY':'REVIEW_REQUIRED',reason:x.reason,data:structuredClone(s)}
 });
 const p3=opt(d.downstreamPa,'Downstream station absolute pressure'),pv3=opt(d.downstreamPv,'Downstream station vapor pressure',0,true),u3=opt(d.downstreamUncertainty,'Downstream comparison uncertainty');let persistence='NOT_ASSESSED';
 if(p3!==undefined&&pv3!==undefined&&u3!==undefined&&d.downstreamBasis.trim()){
  const final=stages[stages.length-1]!.physicalRegime;
  persistence=Math.abs(p3-pv3)<=u3?'DOWNSTREAM_SATURATION_UNCERTAIN':p3<pv3-u3?(final==='POSSIBLE_FLASHING'?'POSSIBLE_PERSISTING_FLASHING_AT_DECLARED_STATION':'POSSIBLE_DOWNSTREAM_SUBSATURATION'):final==='POSSIBLE_FLASHING'?'PRESSURE_RECOVERY_ABOVE_PV_AT_DECLARED_STATION':'NO_SUBSATURATION_AT_DECLARED_DOWNSTREAM_STATION';
 }else held.push('Downstream persistence not assessed; separate absolute station Pv/uncertainty/source required');
 if(!reconcile)held.push('Pressure reconciliation incomplete; downstream state may not describe the same connected stage train');
 const canonicalInput=canonicalBinding({parentInputSha256:parent.inputSha256,review:d});return {schema:'CFDEI-cav-advanced-review/1',parentInputSha256:parent.inputSha256,caseId:d.caseId,deviceId:d.deviceId,inputSha256:bindingSha256(canonicalInput),canonicalInput,stages,pressureReconciliation:reconcile?'EXACT_REVIEWED_STATIONS':'HELD',outletPersistence:persistence,criticalRatio:pc!==undefined&&parentPv!==undefined?parentPv/pc:null,disposition:stages.some(s=>s.status==='REVIEW_REQUIRED')||!reconcile||persistence==='NOT_ASSESSED'||persistence.includes('POSSIBLE')||persistence.includes('UNCERTAIN')||persistence.includes('RECOVERY')?'REVIEW_REQUIRED':'DIAGNOSTIC_ONLY',held:[...new Set(held)],historicalCandidateLof:parent.candidate.candidateLof,engineeringLof:null,choking:null,erosion:null,fatigueLife:null,engineeringQualified:false,scope:'Stage-by-stage declared pressure inequality and provenance only; no hydraulic/IEC/vendor calculation, actual phase distribution, choking, noise, erosion, fatigue or plant qualification'};
}
