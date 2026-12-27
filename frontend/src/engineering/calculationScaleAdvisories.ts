// Unit-scale review cues only, based on the supplied five-tab UI audit.
// These are deliberately not normative EI limits, material properties or
// solver eligibility checks. Unusual but valid engineering cases may proceed.
import {convertFitUnits} from './fit.ts';
import {close,type FieldValues} from './values.ts';
import type {Method} from './runner.ts';
type Add=(code:string,key:string,message:string)=>void;
const num=(v:FieldValues,k:string)=>v[k]===undefined||String(v[k]).trim()===''?undefined:Number.isFinite(Number(v[k]))?Number(v[k]):undefined;
export function checkScaleAdvisories(method:Method,values:FieldValues,add:Add){
 let v=values;
 if(method==='FIT'&&values.units==='US'){
  try{v=convertFitUnits(values,'SI')}catch{return} // invalid raw inputs already have their own checks
 }
 const n=(k:string)=>num(v,k);
 const above=(k:string,limit:number,label:string,unit:string,hint:string)=>{const x=n(k);if(x!==undefined&&x>limit)add('UNIT_SCALE_REVIEW',k,`${label}: ${Number(x.toPrecision(8))} ${unit} looks unusually large for this screening workflow. ${hint} Review the declared units; this is an advisory, not an applicability limit.`)};
 const below=(k:string,limit:number,label:string,unit:string,hint:string)=>{const x=n(k);if(x!==undefined&&x>0&&x<limit)add('UNIT_SCALE_REVIEW',k,`${label}: ${Number(x.toPrecision(8))} ${unit} looks unusually small for this screening workflow. ${hint} Review the declared units; unusual valid cases may proceed.`)};
 if(method==='FIT'){
  above('od_m',2,'Pipe OD','m','Check m versus mm or enable engineering display units.');
  above('wall_m',.2,'Pipe wall','m','Check m versus mm.');
  const od=n('od_m'),wall=n('wall_m'),id=n('id_m');
  if(od!==undefined&&wall!==undefined&&id!==undefined&&od>2*wall&&wall>0&&id>0&&!close(od-2*wall,id,.001))
   add('FIT_REPORTED_ID_CONFLICT','id_m','Reported ID differs from OD − 2 × wall by more than the existing FIT solver rounding tolerance (0.1%). Review section dimensions before calculating.');
 }
 if(method==='FIT_SUPPORT')above('od_mm',2000,'Pipe OD','mm','This field is already millimetres; verify the actual section.');
 if(method==='FIP_EI'||method==='FIP'){
  above('diameter_m',2.5,'Branch ID','m','Check m versus mm or enable engineering display units.');
  if(method==='FIP_EI')above('main_id_m',2.5,'Main ID','m','Check m versus mm or enable engineering display units.');
  above('length_m',100,'Branch length','m','Check m versus mm; an unusually long branch may be legitimate.');
  above('sound_m_s',2500,'Acoustic sound speed','m/s','Check speed scale and property source.');
 }
 if(method==='TW'||method==='TW_EI'){
  above('length_m',2.5,'Insertion length','m','Check m versus mm or enable engineering display units.');
  above('root_od_m',.25,'Root OD','m','Check m versus mm.');
  above('tip_od_m',.25,'Tip OD','m','Check m versus mm.');
 }
 if(method==='AIV'){
  const up=n('up_pa'),off=values.pressure_basis==='absolute'?0:values.pressure_basis==='gauge'?n('reference_pa'):undefined;
  if(up!==undefined&&off!==undefined&&up+off>0&&up+off<1000)add('UNIT_SCALE_REVIEW','up_pa',`Upstream absolute pressure ${Number((up+off).toPrecision(8))} Pa is unusually low. Check Pa versus MPa/bar and the declared pressure datum; a genuine vacuum case is not automatically invalid.`);
 }
 if(method==='CAV_FLASH'){
  below('p_up_abs_pa',1000,'Upstream absolute pressure','Pa','Check pressure units Pa versus MPa/bar and the common absolute datum.');
 }
 if(method==='SBC'){
  above('od_m',.25,'Small-bore outside diameter','m','Check m versus mm; verify branch dimensions.');
  above('id_m',.25,'Small-bore inside diameter','m','Check m versus mm.');
  above('length_m',10,'Cantilever length','m','Check m versus mm.');
 }
 if(method==='TRANS'){
  above('wave_speed_m_s',2500,'Declared wave speed','m/s','Check m/s versus mm/s. No wave speed is inferred or modified.');
  if(v.phase==='liquid'||v.event==='fast_bound')below('density_kg_m3',5,'Density','kg/m³','Check kg/m³ versus specific gravity (SG).');
  // A reservoir trace may need an initial pressure alone without requesting a
  // liquid-phase qualification. Only warn about an explicitly started guard.
  const requested=['phase','temperature_k','p_vapor_pa','pressure_uncertainty_pa','phase_property_basis'].some(k=>String(v[k]??'').trim()!=='');
  if(requested&&v.phase!=='gas'&&v.phase!=='multiphase'){
   const needed=['phase','pressure_basis','temperature_k','p_vapor_pa','pressure_uncertainty_pa','phase_property_basis',...(v.pressure_basis==='gauge'?['initial_p_gauge_pa','reference_pa']:['initial_p_abs_pa'])];
   for(const key of needed)if(String(v[key]??'').trim()==='')add('TRANS_PHASE_REVIEW_INCOMPLETE',key,'Optional liquid phase-domain check is incomplete. Supply the missing explicit pressure datum, temperature, vapor pressure, uncertainty and property basis, or retain diagnostic-only scope.');
  }
 }
}
