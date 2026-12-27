// Read-only preflight for the active scalar calculation. Existing solver rules
// remain authoritative; a clear list is not an engineering qualification.
import {fieldRequirement} from './workbenchPresentation.ts';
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
 if(method==='FIT'){
  const phase=['gas_mass_kg_s','gas_density_kg_m3','liquid_mass_kg_s','liquid_density_kg_m3'];
  const phaseInput=values.phase==='multiphase'&&phase.some(has);
  if(!phaseInput&&!has('mass_flow_kg_s')&&!has('velocity_m_s'))add('FIT_FLOW_ALTERNATIVE','velocity_m_s','Enter a mass flow or velocity, or the complete multiphase flow inputs.');
  if(!has('span_m')&&!has('support'))add('FIT_SUPPORT_BASIS','support','Enter the support span or choose a support class to assess FIT LOF.');
  if(values.phase==='gas'&&!has('viscosity_pa_s'))add('FIT_GAS_VISCOSITY','viscosity_pa_s','Gas viscosity is needed for FIT LOF; other screening may still be available.');
  const od=effective.od_m,wall=effective.wall_m;
  if(numeric(od)&&numeric(wall)&&Number(od)>0&&Number(wall)>0&&Number(od)<=2*Number(wall))add('FIT_FLOW_AREA','wall_m','Wall thickness leaves no internal flow area.');
 }
 if(method==='AIV'){
  if(values.pressure_basis==='gauge'&&!has('reference_pa'))add('AIV_PRESSURE_DATUM','reference_pa','Gauge pressures need an explicit absolute reference for comparison.');
  const source=['mass_kg_s','temperature_k','molar_mass_kg_kmol','sonic_factor'];
  if(source.some(k=>!has(k)))add('AIV_SOURCE_INPUTS',source.find(k=>!has(k))!,'Source power requires gas mass flow, temperature, molar mass and sonic selection; pressure review is separate.');
 }
 if(method==='TW_EI'&&values.shape==='stepped'&&!has('reduced_length_m'))add('TW_STEPPED_LENGTH','reduced_length_m','Enter the reduced length to assess the stepped profile.');
 if(method==='CAV_FLASH'&&!has('valve_fl')&&known.has('valve_fl'))add('CAV_RECOVERY_FACTOR','valve_fl','Valve recovery factor and source are needed for the historical empirical LOF; physical review remains separate.');
 // Only direct field targets that are currently rendered; no hidden selector or invented navigation.
 return issues.filter(issue=>known.has(issue.key));
}
