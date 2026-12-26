// R07 common operating model: typed, reviewed declarations and evidence only.
// No worker defaults or numerical method is changed by this contract.
import {type CommonModel,type CommonSourceIdentity,commonScope,type CommonObject} from './commonSourceModel.ts';
import {bindingSha256,canonicalBinding} from './sourceBindingDigest.ts';
export const COMMON_MECHANISMS=['FIT','FIV','FIP','AIV','TRANS','CAV_FLASH','TW','SBC','MECH','REC','RS','SLUG','VIV','HISTORY','FATIGUE'] as const;
export type CommonMechanism=typeof COMMON_MECHANISMS[number];
export type EvidenceStatus='INPUT_MISSING'|'DOMAIN_INVALID'|'NUMERICAL_INVALID'|'NOT_APPLICABLE_WITH_REASON'|'NOT_ASSESSED'|'DIAGNOSTIC_ONLY'|'SCREENED_WITHIN_SCOPE'|'REVIEW_REQUIRED'|'STALE';
export type Provenance={source:string;sourceDate:string;sourceRevision:string;reviewer:string;basis:string};
export type OperatingFields={phase:''|'gas'|'liquid'|'multiphase'|'empty';fluid:string;massState:''|'dry'|'filled';temperatureC:string;pressureDatum:''|'absolute'|'gauge';pressurePa:string;atmosphericPa:string;fluidDensityKgM3:string;viscosityPaS:string;soundSpeedMS:string;vaporPressureAbsPa:string;velocityMS:string;massRateKgS:string;flowDirection:''|'source-forward'|'source-reverse'|'static'|'unreviewed';insulationMm:string;insulationDensityKgM3:string;duty:string};
export type SectionFields={odMm:string;wallMm:string;corrosionMm:string;material:string;materialTemperatureC:string;youngGPa:string;shearGPa:string;metalDensityKgM3:string};
export type SupportFields={engagement:''|'engaged'|'inactive'|'unknown';condition:''|'fixed'|'spring'|'free';axisX:string;axisY:string;axisZ:string;stiffnessNPerM:string;gapMm:string};
export type BoundaryFields={equipmentState:''|'open'|'closed'|'isolated'|'operating';mechanical:''|'free6'|'fixed6'|'diagonal'|'matrix-required';acoustic:''|'open'|'rigid'|'impedance'|'unknown';kxNPerM:string;kyNPerM:string;kzNPerM:string;krxNmPerRad:string;kryNmPerRad:string;krzNmPerRad:string;impedanceReal:string;impedanceImag:string;matrixReference:string};
export type ExcitationFields={domain:''|'harmonic'|'time-history'|'psd';quantity:''|'force'|'pressure'|'volume-flow'|'base-displacement'|'acceleration';unit:string;amplitude:string;frequencyHz:string;phaseDeg:string;axisX:string;axisY:string;axisZ:string;durationS:string;historySha256:string;calibrationBasis:string};
export type Declaration<T>={fields:T;provenance:Provenance;reviewed:boolean};
export type CaseRecord={id:string;name:string;revision:number;groupId:string|null;operating:Declaration<OperatingFields>;sections:Record<string,Declaration<SectionFields>>;supports:Record<string,Declaration<SupportFields>>;boundaries:Record<string,Declaration<BoundaryFields>>;excitations:Record<string,Declaration<ExcitationFields>>};
export type CommonOperatingDraft={schema:'CFDEI-common-operating-evidence/1';identity:CommonSourceIdentity;activeCaseId:string;cases:CaseRecord[];revision:number;legacy?:{schema:string;sha256:string;sourceHashes:string[];note:string}};
export type CoverageRow={caseId:string;objectId:string;mechanism:CommonMechanism;scope:'INCLUDED'|'EXCLUDED'|'UNRESOLVED';status:EvidenceStatus;reason:string;engineeringResult:null;engineeringQualified:false};
export type CommonEvidenceReceipt={schema:'CFDEI-common-evidence-receipt/1';kind:'INPUT_REVIEW_ONLY';sourceSha256:string;geometrySha256:string;modelSha256:string;caseId:string;caseRevision:number;caseSha256:string;draftRevision:number;inputSha256:string;outputSha256:string;canonicalInput:string;output:ReturnType<typeof commonCoverage>;method:'COMMON_EVIDENCE';methodVersion:'R07/1';domain:'UNASSESSED';numerical:'NOT_RUN';engineeringQualified:false};
const hash=(v:unknown)=>bindingSha256(canonicalBinding(v));
const fail=(s:string):never=>{throw Error(s)};
const isRecord=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const notPlaceholder=(s:string)=>typeof s==='string'&&!!s.trim()&&!/^(unknown|tbd|n\/?a|none|blank|[-?]+|placeholder)$/i.test(s.trim());
const required=(s:string,label:string)=>notPlaceholder(s)?s.trim():fail('INPUT_MISSING: explicit '+label+' required; placeholder is not evidence');
const num=(s:string,label:string,min=-Infinity,strict=false)=>{required(s,label);const v=Number(s);if(!Number.isFinite(v)||(strict?v<=min:v<min))fail('DOMAIN_INVALID: '+label+' outside physical bounds');return v};
const blankProvenance=():Provenance=>({source:'',sourceDate:'',sourceRevision:'',reviewer:'',basis:''});
const blankOperating=():OperatingFields=>({phase:'',fluid:'',massState:'',temperatureC:'',pressureDatum:'',pressurePa:'',atmosphericPa:'',fluidDensityKgM3:'',viscosityPaS:'',soundSpeedMS:'',vaporPressureAbsPa:'',velocityMS:'',massRateKgS:'',flowDirection:'',insulationMm:'',insulationDensityKgM3:'',duty:''});
const blankSection=():SectionFields=>({odMm:'',wallMm:'',corrosionMm:'',material:'',materialTemperatureC:'',youngGPa:'',shearGPa:'',metalDensityKgM3:''});
const blankSupport=():SupportFields=>({engagement:'',condition:'',axisX:'',axisY:'',axisZ:'',stiffnessNPerM:'',gapMm:''});
const blankBoundary=():BoundaryFields=>({equipmentState:'',mechanical:'',acoustic:'',kxNPerM:'',kyNPerM:'',kzNPerM:'',krxNmPerRad:'',kryNmPerRad:'',krzNmPerRad:'',impedanceReal:'',impedanceImag:'',matrixReference:''});
const blankExcitation=():ExcitationFields=>({domain:'',quantity:'',unit:'',amplitude:'',frequencyHz:'',phaseDeg:'',axisX:'',axisY:'',axisZ:'',durationS:'',historySha256:'',calibrationBasis:''});
export const blankDeclaration=<T>(fields:T):Declaration<T>=>({fields,provenance:blankProvenance(),reviewed:false});
export const blankCommonOperating=()=>blankDeclaration(blankOperating()),blankCommonSection=()=>blankDeclaration(blankSection()),blankCommonSupport=()=>blankDeclaration(blankSupport()),blankCommonBoundary=()=>blankDeclaration(blankBoundary()),blankCommonExcitation=()=>blankDeclaration(blankExcitation());
export function validateProvenance(p:Provenance){
 required(p.source,'evidence source');required(p.sourceRevision,'source revision');required(p.reviewer,'reviewer');required(p.basis,'review basis');
 const date=required(p.sourceDate,'source date YYYY-MM-DD');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||Number.isNaN(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)fail('INPUT_MISSING: valid explicit source date required');
 return {...p};
}
function choice<T extends string>(v:T,allowed:readonly T[],label:string):T{if(!allowed.includes(v))fail('INPUT_MISSING: explicit '+label+' required');return v}
function direction(x:string,y:string,z:string,label:string){const v=[num(x,label+' X'),num(y,label+' Y'),num(z,label+' Z')];if(Math.abs(Math.hypot(...v)-1)>1e-6)fail('DOMAIN_INVALID: '+label+' must be an explicit unit vector');return v}
export function canonicalOperating(d:Declaration<OperatingFields>){
 if(!d.reviewed)fail('INPUT_MISSING: operating case needs explicit review');validateProvenance(d.provenance);
 const f=d.fields,phase=choice(f.phase,['gas','liquid','multiphase','empty'],'phase'),mass=choice(f.massState,['dry','filled'],'mass state'),temperatureC=num(f.temperatureC,'operating temperature °C',-273.15,true);
 const datum=choice(f.pressureDatum,['absolute','gauge'],'pressure datum'),p=num(f.pressurePa,'declared pressure Pa');
 if(datum==='absolute'&&f.atmosphericPa.trim())fail('DOMAIN_INVALID: do not mix absolute pressure with gauge reference');
 const atmosphericPa=datum==='gauge'?num(f.atmosphericPa,'reviewed atmospheric reference Pa absolute',0,true):null,pressureAbsPa=p+(atmosphericPa??0);
 if(!Number.isFinite(pressureAbsPa)||pressureAbsPa<=0)fail('DOMAIN_INVALID: converted absolute pressure must be positive');
 if((mass==='dry')!==(phase==='empty'))fail('DOMAIN_INVALID: dry/empty and filled fluid phase must agree');
 const filled=mass==='filled';
 if(!filled&&[f.fluidDensityKgM3,f.viscosityPaS,f.soundSpeedMS,f.vaporPressureAbsPa,f.velocityMS,f.massRateKgS].some(s=>s.trim()&&Number(s)!==0))fail('DOMAIN_INVALID: dry empty case cannot silently retain filled-fluid properties');
 if(filled&&phase!=='liquid'&&f.vaporPressureAbsPa.trim())fail('DOMAIN_INVALID: vapor pressure not interchangeable across phases');
 const fluid=filled?required(f.fluid,'fluid identity'):null;
 const fluidDensityKgM3=filled?num(f.fluidDensityKgM3,'fluid density kg/m³',0,true):null,viscosityPaS=filled?num(f.viscosityPaS,'dynamic viscosity Pa·s',0,true):null,soundSpeedMS=filled?num(f.soundSpeedMS,'sound speed m/s',0,true):null,vaporPressureAbsPa=filled&&phase==='liquid'?num(f.vaporPressureAbsPa,'vapor pressure Pa absolute',0,true):null;
 const velocityMS=filled?num(f.velocityMS,'flow speed magnitude m/s',0):null,massRateKgS=filled?num(f.massRateKgS,'mass flow magnitude kg/s',0):null,flowDirection=filled?choice(f.flowDirection,['source-forward','source-reverse','static'],'flow direction'):null;
 if(filled&&(((velocityMS===0)!==(massRateKgS===0))||(flowDirection==='static'&&(velocityMS!==0||massRateKgS!==0))||(flowDirection!=='static'&&velocityMS===0)))fail('DOMAIN_INVALID: static direction and speed/mass-flow magnitudes disagree');
 const insulationMm=num(f.insulationMm,'insulation thickness mm',0),insulationDensityKgM3=num(f.insulationDensityKgM3,'insulation density kg/m³',0);
 if((insulationMm===0)!==(insulationDensityKgM3===0))fail('DOMAIN_INVALID: insulation thickness and density must agree; explicit zero pair only for bare pipe');
 return {phase,fluid,massState:mass,temperatureC,temperatureK:temperatureC+273.15,pressureDatum:datum,declaredPressurePa:p,atmosphericPa,pressureAbsPa,fluidDensityKgM3,viscosityPaS,soundSpeedMS,vaporPressureAbsPa,velocityMS,massRateKgS,flowDirection,insulationMm,insulationDensityKgM3,duty:required(f.duty,'operating case duration/duty basis'),provenance:d.provenance};
}
export function canonicalSection(d:Declaration<SectionFields>,temperatureC:number){
 if(!d.reviewed)fail('INPUT_MISSING: actual section and E(T) need review');validateProvenance(d.provenance);
 const f=d.fields,odMm=num(f.odMm,'actual OD mm',0,true),wallMm=num(f.wallMm,'actual wall mm',0);
 // The existing conservative placeholder convention must stay explicit.
 if(wallMm<=.01)fail('INPUT_MISSING: zero/0.01 mm placeholder wall is not an assessed actual section');
 const corrosionMm=num(f.corrosionMm,'corrosion allowance mm',0),netWallMm=wallMm-corrosionMm;
 if(2*wallMm>=odMm||netWallMm<=.01)fail('DOMAIN_INVALID: actual hollow section or net wall invalid');
 const materialTemperatureC=num(f.materialTemperatureC,'material property temperature °C',-273.15,true);
 if(!Number.isFinite(temperatureC)||Math.abs(materialTemperatureC-temperatureC)>1e-8)fail('REVIEW_REQUIRED: E(T)/G(T) temperature does not match this operating case');
 const youngPa=num(f.youngGPa,'Young modulus GPa',0,true)*1e9,shearPa=num(f.shearGPa,'shear modulus GPa',0,true)*1e9,densityKgM3=num(f.metalDensityKgM3,'metal density kg/m³',0,true);
 if(!Number.isFinite(youngPa)||!Number.isFinite(shearPa))fail('DOMAIN_INVALID: material modulus overflow');
 return {odMm,wallMm,corrosionMm,netWallMm,material:required(f.material,'actual material identity'),materialTemperatureC,youngPa,shearPa,densityKgM3,provenance:d.provenance};
}
export function canonicalSupport(d:Declaration<SupportFields>,o:CommonObject){
 if(!d.reviewed)fail('INPUT_MISSING: support engagement and restraint evidence required');validateProvenance(d.provenance);
 if(!o.segmentId||o.stationMm===null||o.geometryStatus.includes('unresolved'))fail('REVIEW_REQUIRED: support source host/station unresolved; correct source geometry first');
 const f=d.fields,engagement=choice(f.engagement,['engaged','inactive'],'support engagement'),condition=choice(f.condition,['fixed','spring','free'],'restraint condition');
 if((engagement==='inactive')!==(condition==='free'))fail('DOMAIN_INVALID: engagement must agree with reviewed restraint');
 const axis=direction(f.axisX,f.axisY,f.axisZ,'support direction'),gapMm=num(f.gapMm,'reviewed support gap mm',0),stiffnessNPerM=condition==='spring'?num(f.stiffnessNPerM,'reviewed spring stiffness N/m',0,true):null;
 if(condition!=='spring'&&f.stiffnessNPerM.trim())fail('DOMAIN_INVALID: stiffness cannot be silently retained for non-spring restraint');
 return {engagement,condition,axis,gapMm,stiffnessNPerM,sourceSegmentId:o.segmentId,sourceStationMm:o.stationMm,provenance:d.provenance};
}
export function canonicalBoundary(d:Declaration<BoundaryFields>){
 if(!d.reviewed)fail('INPUT_MISSING: independently reviewed equipment/nozzle terminal evidence required');validateProvenance(d.provenance);
 const f=d.fields,equipmentState=choice(f.equipmentState,['open','closed','isolated','operating'],'equipment state'),mechanical=choice(f.mechanical,['free6','fixed6','diagonal','matrix-required'],'mechanical boundary'),acoustic=choice(f.acoustic,['open','rigid','impedance'],'acoustic terminal');
 if(mechanical==='matrix-required')fail('REVIEW_REQUIRED: full reviewed nozzle stiffness matrix not available through this diagonal declaration');
 if((equipmentState==='closed'||equipmentState==='isolated')&&acoustic==='open')fail('REVIEW_REQUIRED: closed/isolated physical state conflicts with pressure-release boundary');
 const k=[f.kxNPerM,f.kyNPerM,f.kzNPerM,f.krxNmPerRad,f.kryNmPerRad,f.krzNmPerRad];
 if(mechanical!=='diagonal'&&k.some(s=>s.trim()))fail('DOMAIN_INVALID: no stale stiffness fields for fixed/free boundary');
 const diagonalStiffness=mechanical==='diagonal'?k.map((s,i)=>num(s,'diagonal stiffness '+(i<3?'N/m':'Nm/rad'),0)):null;
 const impedance=acoustic==='impedance'?[num(f.impedanceReal,'acoustic resistance Pa·s/m³',0),num(f.impedanceImag,'acoustic reactance Pa·s/m³')]:null;
 if(acoustic!=='impedance'&&(f.impedanceReal.trim()||f.impedanceImag.trim()))fail('DOMAIN_INVALID: impedance data retained for incompatible terminal');
 if(impedance&&Math.hypot(...impedance)===0)fail('DOMAIN_INVALID: zero impedance must be explicitly declared pressure-release terminal');
 return {equipmentState,mechanical,acoustic,diagonalStiffness,impedance,matrixReference:f.matrixReference.trim()||null,provenance:d.provenance};
}
const units:Record<string,string>={'force':'N','pressure':'Pa','volume-flow':'m³/s','base-displacement':'m','acceleration':'m/s²'};
export function canonicalExcitation(d:Declaration<ExcitationFields>){
 if(!d.reviewed)fail('INPUT_MISSING: independent excitation evidence and review required');validateProvenance(d.provenance);
 const f=d.fields,domain=choice(f.domain,['harmonic','time-history','psd'],'excitation domain'),quantity=choice(f.quantity,['force','pressure','volume-flow','base-displacement','acceleration'],'excitation quantity');
 const unit=required(f.unit,'excitation units and peak/time/PSD basis'),base=units[quantity],expected=domain==='harmonic'?base+' peak':domain==='psd'?'('+base+')²/Hz':base+' time history';
 if(unit!==expected)fail('DOMAIN_INVALID: required explicit unit '+expected);
 const durationS=num(f.durationS,'excitation duration s',0,true),axis=['force','base-displacement','acceleration'].includes(quantity)?direction(f.axisX,f.axisY,f.axisZ,'excitation direction'):null;
 if(!axis&&[f.axisX,f.axisY,f.axisZ].some(s=>s.trim()))fail('DOMAIN_INVALID: scalar pressure/volume-flow does not imply vector load direction');
 if(domain==='harmonic'){
  if(f.historySha256.trim())fail('DOMAIN_INVALID: mixed standalone harmonic and history reference');
  return {domain,quantity,unit,amplitude:num(f.amplitude,'harmonic peak magnitude',0),frequencyHz:num(f.frequencyHz,'harmonic frequency Hz',0,true),phaseDeg:num(f.phaseDeg,'phase angle deg'),axis,durationS,provenance:d.provenance};
 }
 if([f.amplitude,f.frequencyHz,f.phaseDeg].some(s=>s.trim()))fail('DOMAIN_INVALID: no single harmonic amplitude/phase substitution for time history or PSD');
 if(!/^[a-f0-9]{64}$/.test(f.historySha256))fail('INPUT_MISSING: reviewed history/PSD source SHA256 required');
 return {domain,quantity,unit,historySha256:f.historySha256,calibrationBasis:required(f.calibrationBasis,'sampling/calibration/axes/history basis'),axis,durationS,provenance:d.provenance};
}
export function blankCommonCase(id:string,name:string):CaseRecord{if(!/^[A-Za-z0-9_.:-]{1,80}$/.test(id)||!notPlaceholder(name))fail('Explicit unique operating case ID and name required');return {id,name,revision:0,groupId:null,operating:blankCommonOperating(),sections:{},supports:{},boundaries:{},excitations:{}}}
export function newCommonDraft(model:CommonModel,id='CASE-1',name='New operating case'):CommonOperatingDraft{return {schema:'CFDEI-common-operating-evidence/1',identity:structuredClone(model.identity),activeCaseId:id,cases:[blankCommonCase(id,name)],revision:0}}
export function commonDraftCurrent(d:CommonOperatingDraft,m:CommonModel){return canonicalBinding(d.identity)===canonicalBinding(m.identity)}
export function activeCommonCase(d:CommonOperatingDraft){return d.cases.find(x=>x.id===d.activeCaseId)??fail('Active operating case absent')}
export function requireCommonDraft(d:CommonOperatingDraft,m:CommonModel){if(!commonDraftCurrent(d,m))fail('STALE: re-adopt exact current shared source/working topology and review again')}
export function addCommonCase(d:CommonOperatingDraft,m:CommonModel,id:string,name:string){requireCommonDraft(d,m);if(d.cases.some(c=>c.id===id)||d.cases.length>=20)fail('Unique case ID; bounded 20 common cases');return {...d,revision:d.revision+1,cases:[...d.cases,blankCommonCase(id,name)],activeCaseId:id}}
export function switchCommonCase(d:CommonOperatingDraft,m:CommonModel,id:string){requireCommonDraft(d,m);if(!d.cases.some(c=>c.id===id))fail('Unknown operating case');return id===d.activeCaseId?d:{...d,revision:d.revision+1,activeCaseId:id}}
function reviseCase(d:CommonOperatingDraft,m:CommonModel,fn:(c:CaseRecord)=>CaseRecord){requireCommonDraft(d,m);return {...d,revision:d.revision+1,cases:d.cases.map(c=>c.id===d.activeCaseId?{...fn(c),revision:c.revision+1}:c)}}
export function selectCommonGroup(d:CommonOperatingDraft,m:CommonModel,groupId:string|null){commonScope(m,groupId);return reviseCase(d,m,c=>({...c,groupId,operating:{...c.operating,reviewed:false},sections:unreview(c.sections),supports:unreview(c.supports),boundaries:unreview(c.boundaries),excitations:unreview(c.excitations)}))}
const unreview=<T>(rows:Record<string,Declaration<T>>):Record<string,Declaration<T>>=>Object.fromEntries(Object.entries(rows).map(([id,x])=>[id,{...x,reviewed:false}]));
export function updateCommonOperating(d:CommonOperatingDraft,m:CommonModel,v:Declaration<OperatingFields>){if(v.reviewed)canonicalOperating(v);return reviseCase(d,m,c=>({...c,operating:structuredClone(v),sections:unreview(c.sections),supports:unreview(c.supports),boundaries:unreview(c.boundaries),excitations:unreview(c.excitations)}))}
function requireObject(m:CommonModel,c:CaseRecord,id:string,kind:CommonObject['kind']){const row=commonScope(m,c.groupId).objects.find(x=>x.object.id===id);if(!row||row.object.kind!==kind||row.scope!=='INCLUDED')fail('REVIEW_REQUIRED: selected object must be included in exact common source scope');return row!.object}
export function updateCommonSections(d:CommonOperatingDraft,m:CommonModel,ids:string[],v:Declaration<SectionFields>){
 const c=activeCommonCase(d);if(!ids.length||new Set(ids).size!==ids.length||ids.length>2000)fail('Select explicit included components');
 for(const id of ids)requireObject(m,c,id,'component');if(v.reviewed)canonicalSection(v,canonicalOperating(c.operating).temperatureC);
 return reviseCase(d,m,c=>({...c,sections:{...c.sections,...Object.fromEntries(ids.map(id=>[id,structuredClone(v)]))}}));
}
export function updateCommonSupport(d:CommonOperatingDraft,m:CommonModel,id:string,v:Declaration<SupportFields>){const o=requireObject(m,activeCommonCase(d),id,'support');if(v.reviewed)canonicalSupport(v,o);return reviseCase(d,m,c=>({...c,supports:{...c.supports,[id]:structuredClone(v)}}))}
export function updateCommonBoundary(d:CommonOperatingDraft,m:CommonModel,id:string,v:Declaration<BoundaryFields>){requireObject(m,activeCommonCase(d),id,'boundary');if(v.reviewed)canonicalBoundary(v);return reviseCase(d,m,c=>({...c,boundaries:{...c.boundaries,[id]:structuredClone(v)}}))}
const excitationKey=(objectId:string,mechanism:CommonMechanism)=>JSON.stringify([objectId,mechanism]);
export const commonExcitationKey=excitationKey;
export function updateCommonExcitation(d:CommonOperatingDraft,m:CommonModel,id:string,mechanism:CommonMechanism,v:Declaration<ExcitationFields>){
 const c=activeCommonCase(d),row=commonScope(m,c.groupId).objects.find(x=>x.object.id===id);
 if(!row||row.scope!=='INCLUDED'||!COMMON_MECHANISMS.includes(mechanism))fail('Select exact included object and mechanism');if(v.reviewed)canonicalExcitation(v);
 return reviseCase(d,m,c=>({...c,excitations:{...c.excitations,[excitationKey(id,mechanism)]:structuredClone(v)}}));
}
const decision=(e:unknown):{status:EvidenceStatus;reason:string}=>{const reason=e instanceof Error?e.message:String(e),prefix=reason.split(':')[0];return {status:(['INPUT_MISSING','DOMAIN_INVALID','NUMERICAL_INVALID','REVIEW_REQUIRED','STALE'].includes(prefix)?prefix:'REVIEW_REQUIRED') as EvidenceStatus,reason}};
function attempt<T>(f:()=>T):{value:T|null;problem:{status:EvidenceStatus;reason:string}|null}{try{return {value:f(),problem:null}}catch(e){return {value:null,problem:decision(e)}}}
const sectionsRequired=(o:CommonObject)=>o.kind==='component'&&!['SUPPORT','EQUIPMENT'].includes(o.sourceComponentKind??'');
const dynamicMechanisms=new Set<CommonMechanism>(['MECH','REC','RS','SLUG','VIV','HISTORY','FATIGUE']);
const supportMechanisms=new Set<CommonMechanism>(['FIT','FIV','TRANS','CAV_FLASH','TW','SBC','MECH','REC','RS','SLUG','VIV','HISTORY','FATIGUE']);
const boundaryMechanisms=new Set<CommonMechanism>(['FIT','FIV','FIP','AIV','TRANS','CAV_FLASH','SBC','MECH','REC','RS','SLUG','VIV','FATIGUE']);
export function commonCoverage(d:CommonOperatingDraft,m:CommonModel,caseId=d.activeCaseId){
 requireCommonDraft(d,m);
 const c=d.cases.find(x=>x.id===caseId)??fail('Unknown common operating case'),scope=commonScope(m,c.groupId);
 const op=attempt(()=>canonicalOperating(c.operating)),operatingSI=op.value;
 const sec=new Map<string,ReturnType<typeof attempt<ReturnType<typeof canonicalSection>>>>(),supports=new Map<string,ReturnType<typeof attempt<ReturnType<typeof canonicalSupport>>>>(),boundaries=new Map<string,ReturnType<typeof attempt<ReturnType<typeof canonicalBoundary>>>>();
 const objects=new Map(m.objects.map(o=>[o.id,o]));
 for(const {object:o,scope:sc} of scope.objects.filter(x=>x.scope!=='EXCLUDED')){
  if(sectionsRequired(o))sec.set(o.id,attempt(()=>{if(o.nominalBranchSection||['REDUCER','ECCENTRIC_REDUCER'].includes(o.sourceComponentKind??''))fail('REVIEW_REQUIRED: independently reviewed actual multi-port sections not yet represented');return canonicalSection(c.sections[o.id]??blankCommonSection(),operatingSI?.temperatureC??NaN)}));
  if(o.kind==='support')supports.set(o.id,attempt(()=>canonicalSupport(c.supports[o.id]??blankCommonSupport(),o)));
  if(o.kind==='boundary')boundaries.set(o.id,attempt(()=>canonicalBoundary(c.boundaries[o.id]??blankCommonBoundary())));
 }
 const missingSupports=[...supports].filter(([,v])=>!!v.problem).map(([id])=>id),missingBoundaries=[...boundaries].filter(([,v])=>!!v.problem).map(([id])=>id);
 const globalIssue=scope.retainedIssues.find(x=>x.ownership==='GLOBAL_OR_UNRESOLVED');
 const entries:CoverageRow[]=[];const statuses:EvidenceStatus[]=['INPUT_MISSING','DOMAIN_INVALID','NUMERICAL_INVALID','NOT_APPLICABLE_WITH_REASON','NOT_ASSESSED','DIAGNOSTIC_ONLY','SCREENED_WITHIN_SCOPE','REVIEW_REQUIRED','STALE'];
 const counts=Object.fromEntries(statuses.map(x=>[x,0])) as Record<EvidenceStatus,number>,mechanismCounts=Object.fromEntries(COMMON_MECHANISMS.map(x=>[x,{included:0,excluded:0,unresolved:0,notAssessed:0,requiresReview:0}])) as Record<CommonMechanism,{included:number;excluded:number;unresolved:number;notAssessed:number;requiresReview:number}>;
 for(const {object:o,scope:sc} of scope.objects){
  const relevantIssue=scope.retainedIssues.find(x=>x.componentIds.some(id=>o.componentIds.includes(id)));
  const missingSection=o.componentIds.map(id=>'component:'+id).find(id=>sec.get(id)?.problem);
  for(const mechanism of COMMON_MECHANISMS){
   let state:{status:EvidenceStatus;reason:string}={status:'NOT_ASSESSED',reason:'Common input evidence reviewed only; no current method-specific numerical/authority receipt'};
   if(sc==='EXCLUDED')state={status:'NOT_ASSESSED',reason:'Explicitly excluded connected group; not an assessed risk or zero'};
   else if(sc==='UNRESOLVED')state={status:'REVIEW_REQUIRED',reason:'Source object has no complete represented group/host; retain for review'};
   else if(op.problem)state=op.problem;
   else if(operatingSI?.phase==='multiphase')state={status:'REVIEW_REQUIRED',reason:'Declared multiphase case; no automatic transfer to a single-phase solver'};
   else if(operatingSI?.phase==='empty'&&['FIV','FIP','AIV','TRANS','CAV_FLASH','REC','RS','SLUG'].includes(mechanism))state={status:'REVIEW_REQUIRED',reason:'Dry/empty declared case does not establish the mechanism fluid operating domain; no implicit N/A'};
   else if(globalIssue)state={status:'REVIEW_REQUIRED',reason:'Unresolved global source issue: '+globalIssue.message};
   else if(relevantIssue)state={status:'REVIEW_REQUIRED',reason:'Typed source issue: '+relevantIssue.message};
   else if(o.kind==='support'&&supports.get(o.id)?.problem)state=supports.get(o.id)!.problem!;
   else if(o.kind==='boundary'&&boundaries.get(o.id)?.problem)state=boundaries.get(o.id)!.problem!;
   else if(missingSection)state=sec.get(missingSection)!.problem!;
   else if(supportMechanisms.has(mechanism)&&missingSupports.length)state={status:'REVIEW_REQUIRED',reason:missingSupports.length+' source support row(s) lack current engagement/host/stiffness review in scope'};
   else if(boundaryMechanisms.has(mechanism)&&missingBoundaries.length)state={status:'REVIEW_REQUIRED',reason:missingBoundaries.length+' equipment/terminal boundary row(s) require current operating review in scope'};
   else if(dynamicMechanisms.has(mechanism)){const x=attempt(()=>canonicalExcitation(c.excitations[excitationKey(o.id,mechanism)]??blankCommonExcitation()));if(x.problem)state=x.problem;else state={status:'NOT_ASSESSED',reason:'Excitation evidence declaration only; no current qualified forcing/response receipt'}}
   counts[state.status]++;const mc=mechanismCounts[mechanism];if(sc==='INCLUDED')mc.included++;else if(sc==='EXCLUDED')mc.excluded++;else mc.unresolved++;state.status==='NOT_ASSESSED'?mc.notAssessed++:mc.requiresReview++;
   entries.push({caseId:c.id,objectId:o.id,mechanism,scope:sc,...state,engineeringResult:null,engineeringQualified:false});
  }
 }
 const canonicalRows=<T>(map:Map<string,{value:T|null;problem:{status:EvidenceStatus;reason:string}|null}>)=>Object.fromEntries([...map].map(([id,val])=>[id,val]));
 const excitationEvidence=Object.fromEntries(Object.entries(c.excitations).map(([id,v])=>[id,attempt(()=>canonicalExcitation(v))]));
 return {schema:'CFDEI-common-coverage/1' as const,caseId:c.id,caseName:c.name,caseRevision:c.revision,selectedGroupId:c.groupId,objectCount:objects.size,mechanismCount:COMMON_MECHANISMS.length,scopeCounts:{included:scope.objects.filter(x=>x.scope==='INCLUDED').length,excluded:scope.objects.filter(x=>x.scope==='EXCLUDED').length,unresolved:scope.objects.filter(x=>x.scope==='UNRESOLVED').length},counts,mechanismCounts,retainedIssues:scope.retainedIssues,excludedIssues:scope.excludedIssues,operatingSI,operatingProblem:op.problem,actualSections:canonicalRows(sec),supportEvidence:canonicalRows(supports),boundaryEvidence:canonicalRows(boundaries),excitationEvidence,entries,engineeringQualified:false as const,aggregateLof:null};
}
export function makeCommonEvidenceReceipt(d:CommonOperatingDraft,m:CommonModel):CommonEvidenceReceipt{
 const c=activeCommonCase(d),output=commonCoverage(d,m),caseSha256=hash(c),canonicalInput=canonicalBinding({identity:m.identity,case:c,caseSha256,draftRevision:d.revision,method:'COMMON_EVIDENCE',methodVersion:'R07/1'});
 return {schema:'CFDEI-common-evidence-receipt/1',kind:'INPUT_REVIEW_ONLY',sourceSha256:m.identity.sourceSha256,geometrySha256:m.identity.workingGeometrySha256,modelSha256:m.identity.modelSha256,caseId:c.id,caseRevision:c.revision,caseSha256,draftRevision:d.revision,canonicalInput,inputSha256:bindingSha256(canonicalInput),outputSha256:hash(output),output,method:'COMMON_EVIDENCE',methodVersion:'R07/1',domain:'UNASSESSED',numerical:'NOT_RUN',engineeringQualified:false};
}
export function isCommonEvidenceCurrent(d:CommonOperatingDraft,m:CommonModel,r:CommonEvidenceReceipt|null){
 if(!r||!commonDraftCurrent(d,m))return false;
 try{const want=makeCommonEvidenceReceipt(d,m);return canonicalBinding(want)===canonicalBinding(r)}catch{return false}
}
// Actual future method adapters must bind requests and results to the active
// case/model and an independent method-specific scope. This does not import
// or re-label legacy worker receipts, or change any existing solver defaults.
export type CommonMethodBinding={schema:'CFDEI-common-method-request/1';sourceSha256:string;geometrySha256:string;modelSha256:string;caseId:string;caseSha256:string;draftRevision:number;mechanism:CommonMechanism;method:string;methodVersion:string;solverVersion:string;adapterGeometrySha256:string;objectIds:string[];input:unknown;canonicalInput:string;inputSha256:string};
export function prepareCommonMethodBinding(d:CommonOperatingDraft,m:CommonModel,request:{mechanism:CommonMechanism;method:string;methodVersion:string;solverVersion:string;adapterSourceSha256:string;adapterGeometrySha256:string;objectIds:string[];input:unknown}):CommonMethodBinding{
 requireCommonDraft(d,m);
 if(!COMMON_MECHANISMS.includes(request.mechanism)||!notPlaceholder(request.method)||!notPlaceholder(request.methodVersion)||!notPlaceholder(request.solverVersion)||request.adapterSourceSha256!==m.identity.sourceSha256||request.adapterGeometrySha256!==m.identity.workingGeometrySha256||!request.objectIds.length||new Set(request.objectIds).size!==request.objectIds.length||request.input===null||request.input===undefined)fail('INPUT_MISSING: exact reviewed common source, adapter and method request identity required');
 const coverage=commonCoverage(d,m);
 for(const id of request.objectIds){const row=coverage.entries.find(r=>r.objectId===id&&r.mechanism===request.mechanism);if(!row||row.scope!=='INCLUDED'||row.status!=='NOT_ASSESSED')fail('REVIEW_REQUIRED: method request object missing common input evidence or excluded')}
 const c=activeCommonCase(d),base={schema:'CFDEI-common-method-request/1' as const,sourceSha256:m.identity.sourceSha256,geometrySha256:m.identity.workingGeometrySha256,modelSha256:m.identity.modelSha256,caseId:c.id,caseSha256:hash(c),draftRevision:d.revision,mechanism:request.mechanism,method:request.method,methodVersion:request.methodVersion,solverVersion:request.solverVersion,adapterGeometrySha256:request.adapterGeometrySha256,objectIds:[...request.objectIds].sort(),input:structuredClone(request.input)},canonicalInput=canonicalBinding(base);
 return {...base,canonicalInput,inputSha256:bindingSha256(canonicalInput)};
}
export type CommonMethodReceipt={schema:'CFDEI-common-method-receipt/1';binding:CommonMethodBinding;canonicalInput:string;sourceSha256:string;inputSha256:string;outputSha256:string;status:EvidenceStatus;domain:'VALID_WITHIN_DECLARED_SCOPE'|'INVALID'|'UNASSESSED';numerical:'VALID'|'INVALID'|'NOT_RUN';engineeringResult:unknown|null;diagnosticResult:unknown|null;reason:string;engineeringQualified:false};
export function completeCommonMethodReceipt(d:CommonOperatingDraft,m:CommonModel,b:CommonMethodBinding,worker:{inputSha256:string;solverVersion:string;adapterGeometrySha256:string;domain:CommonMethodReceipt['domain'];numerical:CommonMethodReceipt['numerical'];scopeBasis:string;result:unknown}):CommonMethodReceipt{
 const current=prepareCommonMethodBinding(d,m,{mechanism:b.mechanism,method:b.method,methodVersion:b.methodVersion,solverVersion:b.solverVersion,adapterSourceSha256:b.sourceSha256,adapterGeometrySha256:b.adapterGeometrySha256,objectIds:b.objectIds,input:b.input});
 if(canonicalBinding(current)!==canonicalBinding(b)||worker.inputSha256!==b.inputSha256||worker.solverVersion!==b.solverVersion||worker.adapterGeometrySha256!==b.adapterGeometrySha256)fail('STALE: returned worker receipt not bound to current case/source/request');
 if(!['VALID_WITHIN_DECLARED_SCOPE','INVALID','UNASSESSED'].includes(worker.domain)||!['VALID','INVALID','NOT_RUN'].includes(worker.numerical)||!notPlaceholder(worker.scopeBasis))fail('REVIEW_REQUIRED: explicit method-domain/numerical disposition required');
 // The common contract never grants authority to a new method from a boolean.
 // Diagnostic output is separate; only a future independently qualified
 // method-specific adoption may establish SCREENED_WITHIN_SCOPE.
 const status:EvidenceStatus=worker.domain==='INVALID'?'DOMAIN_INVALID':worker.numerical==='INVALID'?'NUMERICAL_INVALID':worker.domain!=='VALID_WITHIN_DECLARED_SCOPE'||worker.numerical!=='VALID'||worker.result==null?'REVIEW_REQUIRED':'DIAGNOSTIC_ONLY';
 const payload={status,domain:worker.domain,numerical:worker.numerical,engineeringResult:null,diagnosticResult:status==='DIAGNOSTIC_ONLY'?structuredClone(worker.result):null,reason:worker.scopeBasis,engineeringQualified:false as const};
 return {schema:'CFDEI-common-method-receipt/1',binding:b,canonicalInput:b.canonicalInput,sourceSha256:b.sourceSha256,inputSha256:b.inputSha256,outputSha256:hash(payload),...payload};
}
// Strict input-only restore. Existing standalone graph or case formats are not
// reinterpreted as reviewed operating evidence. Their exact source association
// is retained as a historical migration cue; all new review fields stay blank.
function readDeclaration<T extends object>(raw:unknown,blank:Declaration<T>):Declaration<T>{
 if(!isRecord(raw)||!isRecord(raw.fields)||!isRecord(raw.provenance)||typeof raw.reviewed!=='boolean'||Object.keys(raw).sort().join('|')!=='fields|provenance|reviewed')fail('Invalid common declaration');
 const r=raw as unknown as Declaration<T>,fields=Object.keys(blank.fields),prov=Object.keys(blank.provenance);
 for(const [obj,keys] of [[r.fields,fields],[r.provenance,prov]] as const){const x=obj as Record<string,unknown>;if(Object.keys(x).sort().join('|')!==[...keys].sort().join('|')||keys.some(k=>typeof x[k]!=='string'||(x[k] as string).length>2000))fail('Invalid common field or provenance schema')}
 return {fields:structuredClone(r.fields),provenance:structuredClone(r.provenance),reviewed:false};
}
const validCommonCaseId=(x:unknown)=>typeof x==='string'&&/^[A-Za-z0-9_.:-]{1,80}$/.test(x);
function sourceHashesIn(raw:unknown){const out=new Set<string>(),stack=[raw];let n=0;while(stack.length){const x=stack.pop();if(++n>500000)fail('Legacy draft exceeds source reference bound');if(!isRecord(x)&&!Array.isArray(x))continue;for(const [k,v] of Object.entries(x)){if(typeof v==='string'&&/^[a-f0-9]{64}$/.test(v)&&(/^(sourceSha256|sourceDigest)$/i.test(k)||k==='sha256'&&'locator'in x))out.add(v);if(v&&typeof v==='object')stack.push(v)}}return [...out].sort()}
export function restoreCommonInput(raw:unknown,m:CommonModel):CommonOperatingDraft{
 if(!isRecord(raw)||typeof raw.schema!=='string')fail('Unsupported common input file');
 const r=raw as Record<string,unknown>;
 if(r.schema!=='CFDEI-common-operating-evidence/1'){
  if(!/^CFDEI-(fip-network|fit-network(?:-modal)?|network-document|flare-network|geometry-draft|local-project)[/-]/i.test(r.schema as string))fail('Unsupported legacy input schema');
  const hashes=sourceHashesIn(r);if(hashes.length!==1||hashes[0]!==m.identity.sourceSha256)fail('Legacy draft not associated with exactly the current authorized source');
  return {...newCommonDraft(m,'MIGRATED-1','Legacy source-linked review'),legacy:{schema:r.schema as string,sha256:hash(r),sourceHashes:hashes,note:'Legacy draft exact source association retained; no historical result, inferred material, support or pressure datum adopted. Review common evidence afresh.'}};
 }
 if(canonicalBinding(r.identity)!==canonicalBinding(m.identity))fail('STALE: imported common input belongs to different source/working geometry');
 if(!Array.isArray(r.cases)||!r.cases.length||r.cases.length>20||!Number.isSafeInteger(r.revision)||Number(r.revision)<0)fail('Invalid bounded common cases/revision');
 const caseRows=r.cases as unknown[],ids=new Set<string>();
 const cases=caseRows.map(value=>{
  if(!isRecord(value)||!validCommonCaseId(value.id)||ids.has(value.id as string)||!notPlaceholder(value.name as string)||!Number.isSafeInteger(value.revision)||Number(value.revision)<0)fail('Invalid common case identity/revision');const x=value as Record<string,unknown>,id=x.id as string;ids.add(id);
  const groupId=x.groupId===null?null:typeof x.groupId==='string'?x.groupId:fail('Invalid group scope');commonScope(m,groupId);
  const checked=<T extends object>(rows:unknown,kind:CommonObject['kind'],blank:Declaration<T>)=>{if(!isRecord(rows)||Object.keys(rows).length>m.objects.length)fail('Invalid common object declarations');const y=rows as Record<string,unknown>;return Object.fromEntries(Object.entries(y).map(([key,v])=>{if(!m.objects.some(o=>o.id===key&&o.kind===kind))fail('Unknown common source object');return [key,readDeclaration(v,blank)]}))};
  // Excluded entries are preserved input-only, not current or included.
  if(!isRecord(x.excitations)||Object.keys(x.excitations).length>m.objects.length*COMMON_MECHANISMS.length)fail('Invalid excitation declarations');
  const excitations=Object.fromEntries(Object.entries(x.excitations as Record<string,unknown>).map(([k,v])=>{let parsed:unknown;try{parsed=JSON.parse(k)}catch{fail('Invalid excitation identity')}if(!Array.isArray(parsed)||parsed.length!==2||!m.objects.some(o=>o.id===parsed[0])||!COMMON_MECHANISMS.includes(parsed[1]))fail('Unknown excitation identity');return [k,readDeclaration(v,blankCommonExcitation())]}));
  return {id,name:x.name as string,revision:Number(x.revision)+1,groupId,operating:readDeclaration(x.operating,blankCommonOperating()),sections:checked(x.sections,'component',blankCommonSection()),supports:checked(x.supports,'support',blankCommonSupport()),boundaries:checked(x.boundaries,'boundary',blankCommonBoundary()),excitations};
 });
 if(typeof r.activeCaseId!=='string'||!ids.has(r.activeCaseId))fail('Active common case absent');
 return {schema:'CFDEI-common-operating-evidence/1',identity:structuredClone(m.identity),activeCaseId:r.activeCaseId as string,cases,revision:Number(r.revision)+1};
}
