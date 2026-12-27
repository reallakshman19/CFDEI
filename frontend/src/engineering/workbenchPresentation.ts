// Presentation-only rules. Existing validators/solvers remain authoritative.
import type {Field} from "./profiles.ts";
import type {Method} from "./runner.ts";
import type {FieldValues} from "./values.ts";
const entered=(v:unknown)=>v!==undefined&&String(v).trim()!=="";
export type Requirement={kind:"Required"|"Conditional"|"Optional";hint?:string};
const required=(hint?:string):Requirement=>({kind:"Required",hint});
const conditional=(hint:string):Requirement=>({kind:"Conditional",hint});
const optional=(hint?:string):Requirement=>({kind:"Optional",hint});
export function fieldRequirement(method:Method,f:Field,v:FieldValues):Requirement{
 const k=f.key;
 if(method==="FIT"){
  const phases=["gas_mass_kg_s","gas_density_kg_m3","liquid_mass_kg_s","liquid_density_kg_m3"];
  const phaseFlow=v.phase==="multiphase"&&phases.some(x=>entered(v[x]));
  if(phases.includes(k))return phaseFlow?required("All four phase-flow quantities are needed together."):conditional("Supply all four for explicit phase-flow balance, or use bulk inputs.");
  if(k==="density_kg_m3")return phaseFlow?optional("Bulk density is not governing when explicit phase-flow balance is used."):required("Bulk density for the selected flow basis.");
  if(["mass_flow_kg_s","velocity_m_s"].includes(k))return phaseFlow?optional("Explicit phase-flow balance governs."):conditional("Supply at least one of mass flow or velocity.");
  if(k==="flow_basis")return conditional("Required if both entered flow quantities conflict.");
  if(k==="viscosity_pa_s")return v.phase==="gas"?conditional("Required for gas FIT LOF; momentum flux can still be assessed."):optional("For Reynolds number.");
  if(k==="span_m"||k==="support")return conditional("Supply span or explicit support class for EI LOF; span governs when both are supplied.");
  if(k==="fn_hz"||k==="fn_rpm")return optional("Measured/manual frequency for eligible advanced FIT; do not enter conflicting Hz and rpm.");
  if(k==="units")return optional("Choose SI or US; blank uses SI as in the existing calculation.");
 }
 if(method==="AIV"){
  if(k==="reference_pa")return conditional("Needed for comparing gauge pressures on an absolute datum.");
  if(["mass_kg_s","temperature_k","molar_mass_kg_kmol","sonic_factor"].includes(k))return conditional("Needed together for gas-device source power; pressure comparison is separate.");
 }
 if(method==="TRANS"&&["phase","pressure_basis","initial_p_abs_pa","initial_p_gauge_pa","reference_pa","temperature_k","p_vapor_pa","pressure_uncertainty_pa","phase_property_basis"].includes(k))return conditional("Explicit pressure datum, liquid phase, property evidence and uncertainty required for the phase-domain bound; otherwise diagnostic only.");
 if(method==="CAV_FLASH"&&k==="valve_fl")return conditional("Needed for historical empirical LOF only; physical review can still be reported.");
 if(method==="SBC"){
  if(["geometry_score","location_score","main_lof"].includes(k))return conditional("All three EI inputs are needed for the LOF score.");
  if(["od_m","id_m","length_m","young_pa","density_kg_m3","tip_mass_kg","tip_force_n"].includes(k))return conditional("All seven cantilever inputs are needed if this optional model is requested.");
 }
 if(method==="TW"&&["reviewed_tip_mass_kg","reviewed_tip_rotary_kg_m2","reviewed_uniform_load_n_m","reviewed_beam_basis"].includes(k))return conditional("All four explicitly reviewed inputs and a signed tip force (zero allowed) are required together; leave all blank for the legacy beam.");
 if(method==="TW"&&["root_translation_n_m","root_rotation_nm_rad","sensor_point_location_m","reduced_length_m"].includes(k))return required("Required for the selected beam configuration.");
 if(method==="TW_EI"&&k==="reduced_length_m")return conditional("Needed for assessing the stepped profile.");
 if(method==="FIP"&&["source_pressure_pa","attenuation_np_m","forced_termination","termination_r","termination_x"].includes(k))return required("Required for the selected forced-response configuration.");
 if(method==="FIP"&&["strouhal","velocity_m_s","throat_m"].includes(k))return conditional("Together for excitation-frequency estimate.");
 if(method==="FLOW2D"&&["radius_m","center_x_m","center_y_m"].includes(k))return required("Required for the selected cylinder geometry.");
 return f.optional?optional():required();
}
export function namedErrorField(error:string,fields:Field[]){
 const direct=fields.find(f=>error===("Select "+f.key)||error.startsWith(f.key+" ")||error.startsWith("Select "+f.key+" "));
 if(direct)return direct.key;
 // Cross-field errors have a clear starting field, not a new validation rule.
 const known:[string,string][]=[["Wall leaves no internal flow area","wall_m"],["ID contradicts OD and wall","id_m"],["Supply mass flow or velocity","velocity_m_s"],["Require positive absolute pressures","up_pa"],["Require liquid upstream","p_up_abs_pa"],["Require consistent absolute pressures: liquid upstream above Pv","p_up_abs_pa"],["Local pressure exceeds upstream","p_local_abs_pa"],["declared local minimum","p_local_abs_pa"],["Valve recovery factor must","valve_fl"],["Bore must be smaller","id_m"],["Select a supported input unit","units"]];
 const match=known.find(([prefix,key])=>error.startsWith(prefix)&&fields.some(f=>f.key===key));return match?.[1];
}
export type DisplayUnit={symbol:string;canonical:string;factor:number;offset?:number};
export function inputDisplayUnit(method:Method,k:string,v:FieldValues):DisplayUnit|undefined{
 if(method==="FIT"&&v.units==="US")return undefined;
 if(method==="TRANS"&&k==="temperature_k")return {symbol:"°C",canonical:"K",factor:1,offset:273.15};
 if(k==="young_pa")return {symbol:"GPa",canonical:"Pa",factor:1e9};
 if(["up_pa","down_pa","reference_pa","p_up_abs_pa","p_down_abs_pa","p_vapor_pa","p_local_abs_pa","initial_p_abs_pa","initial_p_gauge_pa","pressure_uncertainty_pa"].includes(k))return {symbol:"MPa",canonical:"Pa",factor:1e6};
 if((method==="FIT"&&["od_m","wall_m","id_m"].includes(k))||(["FIP_EI","FIP"].includes(method)&&["diameter_m","main_id_m","throat_m","length_m","end_correction_m"].includes(k))||(method==="TRANS"&&k==="pipe_id_m")||(["TW","TW_EI","SBC"].includes(method)&&["length_m","root_od_m","tip_od_m","bore_m","reduced_length_m","od_m","id_m","sensor_point_location_m"].includes(k)))return {symbol:"mm",canonical:"m",factor:.001};
}
export function displayUnitLabel(label:string,u:DisplayUnit){return label.replace("("+u.canonical+")","("+u.symbol+")").replace("("+u.canonical+" absolute)","("+u.symbol+" absolute)");}
export function displayValue(v:string|number|undefined,u:DisplayUnit):string{
 if(v===undefined||String(v).trim()==="")return "";
 const n=Number(v),converted=(n-(u.offset??0))/u.factor;return Number.isFinite(n)&&Number.isFinite(converted)?String(Number(converted.toPrecision(15))):String(v);
}
export function canonicalValue(text:string,u:DisplayUnit):string{
 if(!text.trim())return "";
 const n=Number(text),converted=n*u.factor+(u.offset??0);if(!Number.isFinite(n)||!Number.isFinite(converted)||u.offset===undefined&&n!==0&&converted===0)return "Invalid engineering input: "+text;
 // Decimal exponent shifting preserves entered digits; toggling display never
 // rewrites canonical values. Existing solver converts strings as before.
 const m=text.trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:[eE]([+-]?\d+))?$/);
 if(!m)return "Invalid engineering input: "+text;
 if(u.offset!==undefined)return String(Number(converted.toPrecision(15)));
 return m[1]+"e"+((m[2]?Number(m[2]):0)+Math.round(Math.log10(u.factor)));
}
export function engineeringResultValue(key:string,value:unknown):string|undefined{
 if(typeof value!=="number"||!Number.isFinite(value))return;
 const u=key==="tip_deflection_m"||key==="tip_displacement_m"?{factor:.001,symbol:"mm"}:
   key.endsWith("_pa")&&/(stress|pressure|dp_|abs_pa)/.test(key)?{factor:1e6,symbol:"MPa"}:
   key.endsWith("_n")&&/(force)/.test(key)?{factor:1000,symbol:"kN"}:undefined;
 if(u)return Number((value/u.factor).toPrecision(7))+" "+u.symbol;
}
export function frequencyBasis(method:Method,key:string):string|undefined {
 if(key==="fundamental_hz"){
  if(["FIP","BRANCH_ACOUSTIC","ACOUSTIC2D"].includes(method))return "Acoustic eigenfrequency";
  if(method==="TW")return "Structural bending frequency";
 }
 if(key==="acoustic_hz")return "Acoustic quarter-wave frequency";
 if(key==="mounted_frequency_hz")return "Historical EI mounted structural frequency";
 if(key==="dry_structural_hz"||key==="dry_frequency_hz")return "Dry structural frequency";
 if(key==="wet_reduced_frequency_hz")return "Mass-adjusted structural frequency";
 if(key==="first_rayleigh_hz")return "Cantilever Rayleigh frequency";
 if(key==="excitation_hz"||key==="shedding_hz")return "Excitation / shedding frequency";
 if(/^mode_\d+_hz$/.test(key)&&["FIP","BRANCH_ACOUSTIC","ACOUSTIC2D"].includes(method))return "Acoustic "+key.replace(/_hz$/,"").replace(/_/g," ");
}
