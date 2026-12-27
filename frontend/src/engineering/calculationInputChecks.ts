// Read-only preflight for the active scalar calculation. Existing solver rules
// remain authoritative; a clear list is not an engineering qualification.
import {fieldRequirement} from './workbenchPresentation.ts';
import {fit} from './fit.ts';
import {checkScaleAdvisories} from './calculationScaleAdvisories.ts';
import {checkScalarDomains} from './calculationDomainChecks.ts';
import type {Field} from './profiles.ts';
import type {Method} from './runner.ts';
import type {FieldValues} from './values.ts';

export type CalculationInputIssue = {code:string;key:string;message:string};
const present=(v:unknown)=>v!==undefined&&v!==null&&String(v).trim()!=='';
const numeric=(v:unknown)=>present(v)&&Number.isFinite(Number(v));
const textField=(f:Field)=>Boolean(f.wide)||f.key==='source'||f.key.endsWith('_basis');

/** Checks actual visible fields and adopted effective values without mutating either. */
export function checkCalculationInputs(method:Method,fields:readonly Field[],values:FieldValues,effective:FieldValues):CalculationInputIssue[]{
 const issues:CalculationInputIssue[]=[],known=new Map(fields.map(f=>[f.key,f]));
 const add=(code:string,key:string,message:string)=>{if(!issues.some(i=>i.code===code&&i.key===key))issues.push({code,key,message})};
 for(const f of fields){
  const req=fieldRequirement(method,f,values),v=effective[f.key];
  if(!present(v)){if(req.kind==='Required')add('MISSING_REQUIRED',f.key,`${f.label} is not entered.`);continue}
  if(f.options&&!f.options.includes(String(v)))add('INVALID_CHOICE',f.key,`${f.label} is not a supported selection.`);
  else if(!f.options&&!textField(f)&&!numeric(v))add('NONFINITE_NUMBER',f.key,`${f.label} must be a finite number.`);
 }
 const has=(k:string)=>present(effective[k]);
 checkScalarDomains(method,effective,new Map(fields.map(f=>[f.key,f.label])),add);
 checkScaleAdvisories(method,effective,add);
 if(method==='FIT'){
  const phase=['gas_mass_kg_s','gas_density_kg_m3','liquid_mass_kg_s','liquid_density_kg_m3'];
  const phaseInput=values.phase==='multiphase'&&phase.some(has);
  if(!phaseInput&&!has('mass_flow_kg_s')&&!has('velocity_m_s'))add('FIT_FLOW_ALTERNATIVE','velocity_m_s','Enter a mass flow or velocity, or the complete multiphase flow inputs.');
  if(!has('span_m')&&!has('support'))add('FIT_SUPPORT_BASIS','support','Enter the support span or choose a support class to assess FIT LOF.');
  if(values.phase==='gas'&&!has('viscosity_pa_s'))add('FIT_GAS_VISCOSITY','viscosity_pa_s','Gas viscosity is needed for FIT LOF; other screening may still be available.');
  const od=effective.od_m,wall=effective.wall_m;
  if(numeric(od)&&numeric(wall)&&Number(od)>0&&Number(wall)>0&&Number(od)<=2*Number(wall))add('FIT_FLOW_AREA','wall_m','Wall thickness leaves no internal flow area.');
  // Reuse the exact scalar FIT rule: it handles SI/US conversion, explicit
  // phase-flow balance and the solver's rounding tolerance without guessing.
  if(has('mass_flow_kg_s')&&has('velocity_m_s')&&!has('flow_basis')){
   try{fit(effective)}catch(e){if(e instanceof Error&&e.message==='Select flow_basis')add('FIT_FLOW_CONFLICT','flow_basis','Mass flow and velocity conflict. Choose which explicit flow basis governs.')}
  }
 }
 if(method==='AIV'){
  if(values.pressure_basis==='gauge'&&!has('reference_pa'))add('AIV_PRESSURE_DATUM','reference_pa','Gauge pressures need an explicit absolute reference for comparison.');
  const source=['mass_kg_s','temperature_k','molar_mass_kg_kmol','sonic_factor'];
  if(source.some(k=>!has(k)))add('AIV_SOURCE_INPUTS',source.find(k=>!has(k))!,'Source power requires gas mass flow, temperature, molar mass and sonic selection; pressure review is separate.');
 }
 if(method==='TW_EI'&&values.shape==='stepped'&&!has('reduced_length_m'))add('TW_STEPPED_LENGTH','reduced_length_m','Enter the reduced length to assess the stepped profile.');
 if(method==='TW_EI'&&values.shape==='straight'&&numeric(effective.root_od_m)&&numeric(effective.tip_od_m)&&Number(effective.root_od_m)!==Number(effective.tip_od_m))add('TW_STRAIGHT_DIAMETERS','tip_od_m','A straight thermowell requires equal root and tip outside diameters.');
 if(method==='FIP_EI'){
  for(const key of ['density_kg_m3','viscosity_pa_s','sound_m_s','main_id_m','diameter_m','length_m'])if(numeric(effective[key])&&Number(effective[key])<=0)add('FIP_POSITIVE_INPUT',key,`${known.get(key)?.label??key} must be greater than zero for EI FIP.`);
  if(numeric(effective.velocity_m_s)&&Number(effective.velocity_m_s)<0)add('FIP_NEGATIVE_VELOCITY','velocity_m_s','EI FIP velocity must be nonnegative.');
  if(numeric(effective.diameter_m)&&numeric(effective.main_id_m)&&Number(effective.diameter_m)>Number(effective.main_id_m))add('FIP_BRANCH_DIAMETER','diameter_m','EI FIP branch inside diameter exceeds the main-line inside diameter.');
  if(numeric(effective.velocity_m_s)&&numeric(effective.sound_m_s)&&Number(effective.velocity_m_s)>=Number(effective.sound_m_s))add('FIP_FLOW_REGIME','velocity_m_s','EI FIP velocity at or above sound speed is outside the screened domain.');
 }
 if(method==='TRANS'&&values.event==='reservoir_ramp'){
  if(values.pressure_basis==='gauge'){
   if(!has('initial_p_gauge_pa'))add('TRANS_INITIAL_PRESSURE','initial_p_gauge_pa','Enter the initial gauge pressure for the reflected trace.');
   if(!has('reference_pa'))add('TRANS_PRESSURE_REFERENCE','reference_pa','Enter the absolute reference pressure for the declared gauge datum.');
  }else if(!has('initial_p_abs_pa'))add('TRANS_INITIAL_PRESSURE','initial_p_abs_pa','Enter the initial absolute pressure for the reflected trace, or explicitly select gauge datum and provide its reference.');
 }
 if(method==='SBC'){
  const groups=[['geometry_score','location_score','main_lof'],['od_m','id_m','length_m','young_pa','density_kg_m3','tip_mass_kg','tip_force_n']];
  if(!groups.flat().some(has))add('SBC_SELECT_SCOPE','geometry_score','Enter a complete EI score group or a complete cantilever group; both may be evaluated independently.');
  for(const [i,keys] of groups.entries())if(keys.some(has)&&keys.some(k=>!has(k)))add('SBC_PARTIAL_GROUP',keys.find(k=>!has(k))!, (i===0?'EI score':'Cantilever')+' group incomplete: '+keys.filter(k=>!has(k)).map(k=>known.get(k)?.label??k).join(', ')+'. Other completed group may proceed.');
 }
 if(method==='CAV_FLASH'&&!has('valve_fl')&&known.has('valve_fl'))add('CAV_RECOVERY_FACTOR','valve_fl','Enter the valve-specific recovery factor for the historical non-governing candidate score; review the actual datasheet using Reviewed source-property proposals. Physical review remains separate.');
 // Only direct field targets that are currently rendered; no hidden selector or invented navigation.
 return issues.filter(issue=>known.has(issue.key));
}
