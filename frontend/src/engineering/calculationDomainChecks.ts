// Warnings only: these checks mirror declared domains of the existing scalar
// solvers. They do not supply data or assert that a calculation is qualified.
import type {Method} from './runner.ts';
import type {FieldValues} from './values.ts';

type Add=(code:string,key:string,message:string)=>void;
const numberAt=(v:FieldValues,key:string):number|undefined=>{
 const raw=v[key];
 if(raw===undefined||raw===null||String(raw).trim()==='')return;
 const n=Number(raw);return Number.isFinite(n)?n:undefined;
};

export function checkScalarDomains(method:Method,v:FieldValues,labels:Map<string,string>,add:Add):void{
 const n=(key:string)=>numberAt(v,key);
 // Input controls may show a converted display unit; domain checks use
 // canonical values. Avoid printing a different unit in the warning label.
 const label=(key:string)=>(labels.get(key)??key).replace(/\s*\([^)]*\)/g,'');
 const positive=(...keys:string[])=>{for(const key of keys){const x=n(key);if(x!==undefined&&x<=0)add('DOMAIN_POSITIVE',key,`${label(key)} must be greater than zero.`)}};
 const nonnegative=(...keys:string[])=>{for(const key of keys){const x=n(key);if(x!==undefined&&x<0)add('DOMAIN_NONNEGATIVE',key,`${label(key)} must be nonnegative.`)}};
 const integer=(key:string,min:number,max:number)=>{const x=n(key);if(x!==undefined&&(!Number.isInteger(x)||x<min||x>max))add('DOMAIN_INTEGER',key,`${label(key)} must be an integer from ${min} to ${max}.`)};
 if(method==='FIT'){
  positive('od_m','wall_m','id_m','density_kg_m3','gas_density_kg_m3','liquid_density_kg_m3','viscosity_pa_s','span_m','fn_hz','fn_rpm');
  nonnegative('gas_mass_kg_s','liquid_mass_kg_s','mass_flow_kg_s','velocity_m_s');
 }
 if(method==='FIP'){
  positive('length_m','diameter_m','sound_m_s','density_kg_m3','strouhal','throat_m','forcing_hz');
  nonnegative('end_correction_m','velocity_m_s','source_pressure_pa','attenuation_np_m','termination_r');
  integer('modes',1,12);
 }
 if(method==='AIV'){
  positive('reference_pa','mass_kg_s','temperature_k','molar_mass_kg_kmol');
  const gamma=n('gamma');if(gamma!==undefined&&gamma<=1)add('DOMAIN_GAMMA','gamma','Heat capacity ratio must be greater than 1.');
  const offset=v.pressure_basis==='absolute'?0:v.pressure_basis==='gauge'?n('reference_pa'):undefined;
  const up=n('up_pa'),down=n('down_pa');
  if(offset!==undefined){
   for(const key of ['up_pa','down_pa']){const x=n(key);if(x!==undefined&&x+offset<=0)add('DOMAIN_ABSOLUTE_PRESSURE',key,`${label(key)} plus its reference must be positive in absolute pressure.`)}
   if(up!==undefined&&down!==undefined&&down>up)add('DOMAIN_PRESSURE_ORDER','down_pa','Downstream absolute pressure must not exceed upstream absolute pressure.');
  }
 }
 if(method==='TW'||method==='TW_EI'){
  positive('length_m','root_od_m','tip_od_m','young_pa','solid_density','reduced_length_m');
  nonnegative('bore_m','velocity_m_s');
  if(method==='TW_EI')positive('density_kg_m3','viscosity_pa_s');
  else {
   positive('root_translation_n_m','root_rotation_nm_rad','tolerance','strouhal');
   nonnegative('sensor_point_mass_kg','sensor_point_location_m','reviewed_tip_mass_kg','reviewed_tip_rotary_kg_m2','sensor_mass_kg_m','added_mass_kg_m');
   integer('elements',2,80);integer('iterations',2,500);
   const loc=n('sensor_point_location_m'),length=n('length_m');if(loc!==undefined&&length!==undefined&&loc>length)add('DOMAIN_SENSOR_LOCATION','sensor_point_location_m','Point sensor position exceeds the insertion length.');
  }
  const root=n('root_od_m'),tip=n('tip_od_m'),bore=n('bore_m'),length=n('length_m'),step=n('reduced_length_m');
  if(root!==undefined&&tip!==undefined&&tip>root)add('DOMAIN_SHANK_TAPER','tip_od_m','Tip OD must not exceed root OD.');
  if(root!==undefined&&tip!==undefined&&bore!==undefined&&bore>=Math.min(root,tip))add('DOMAIN_SHANK_BORE','bore_m','Bore diameter must be smaller than both outside diameters.');
  if((v.geometry==='stepped'||v.shape==='stepped')&&step!==undefined&&length!==undefined&&step>=length)add('DOMAIN_STEP_LENGTH','reduced_length_m','Reduced step length must be less than insertion length.');
 }
 if(method==='SBC'){
  positive('od_m','length_m','young_pa','density_kg_m3');
  nonnegative('geometry_score','location_score','main_lof','id_m','tip_mass_kg');
  const od=n('od_m'),id=n('id_m');if(od!==undefined&&id!==undefined&&id>=od)add('DOMAIN_BORE','id_m','Branch bore must be smaller than outside diameter.');
 }
 if(method==='TRANS'){
  positive('density_kg_m3','wave_speed_m_s','pipe_id_m','reference_pa','initial_p_abs_pa','temperature_k','p_vapor_pa');
  if(v.event==='reservoir_ramp')positive('reach_m','ramp_s','duration_s');
  nonnegative('pressure_uncertainty_pa');
  const gauge=n('initial_p_gauge_pa'),ref=n('reference_pa');if(v.pressure_basis==='gauge'&&gauge!==undefined&&ref!==undefined&&gauge+ref<=0)add('DOMAIN_ABSOLUTE_PRESSURE','initial_p_gauge_pa','Initial gauge pressure plus reference must be positive in absolute pressure.');
 }
 if(method==='CAV_FLASH'){
  positive('p_up_abs_pa','p_vapor_pa','valve_fl');
  nonnegative('p_down_abs_pa','p_local_abs_pa','pressure_uncertainty_pa');
  const fl=n('valve_fl');if(fl!==undefined&&fl>1)add('DOMAIN_VALVE_FL','valve_fl','Valve pressure recovery factor must not exceed 1.');
  const up=n('p_up_abs_pa'),down=n('p_down_abs_pa'),vapor=n('p_vapor_pa'),local=n('p_local_abs_pa');
  if(up!==undefined&&vapor!==undefined&&up<=vapor)add('DOMAIN_UPSTREAM_VAPOR','p_up_abs_pa','Upstream absolute pressure must exceed the stated vapor pressure for the liquid screen.');
  if(up!==undefined&&down!==undefined&&down>up)add('DOMAIN_PRESSURE_ORDER','p_down_abs_pa','Downstream absolute pressure must not exceed upstream pressure.');
  if(down!==undefined&&local!==undefined&&local>down)add('DOMAIN_LOCAL_PRESSURE','p_local_abs_pa','Declared local minimum pressure must not exceed downstream pressure.');
 }
}
