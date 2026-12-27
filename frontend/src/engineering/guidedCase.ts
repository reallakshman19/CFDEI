import type {Method} from "./runner.ts";

export const methodBasis: Record<Method,string> = {
  FIT:"EI 2008 correlation", FIT_SUPPORT:"EI 2008 support boundaries",
  FIP_EI:"EI 2008 correlation", FIP:"1D acoustic network", BRANCH_ACOUSTIC:"Acoustic FEM",
  TW_EI:"EI 2008 T4 thermowell screen (not ASME PTC 19.3)", TW:"Beam FEM response (not a code check)", AIV:"EI 2008 source correlation",
  TRANS:"Pressure transient model", CAV_FLASH:"EI pressure recovery screen",
  SBC:"EI score / beam model", FLOW2D:"2D numerical flow", ACOUSTIC2D:"2D acoustic FEM", DFG2D:"2D lattice Boltzmann",
};
export const primaryResult: Record<Method,string[]> = {
  FIT:["band","governing_lof","rho_v2_pa"], FIT_SUPPORT:["support"],
  FIP_EI:["lof","acoustic_hz"], FIP:["fundamental_hz"], BRANCH_ACOUSTIC:["fundamental_hz"],
  TW_EI:["lof","mounted_frequency_hz"], TW:["tip_deflection_m","fundamental_hz"],
  AIV:["source_pwl_db"], TRANS:["joukowsky_dp_pa"], CAV_FLASH:["physical_regime","disposition","lof"], SBC:["lof","first_rayleigh_hz"],
  FLOW2D:["mean_axial_velocity_m_s"], ACOUSTIC2D:["fundamental_hz"], DFG2D:["time_s","drag_mean"],
};
const geometry=/^(geometry|shape|[^ ]*(length|diameter|bore|radius|span|thickness|location)_m|(?:od|wall|id|[a-z]+_(?:id|od)|l[xy]|center_[xy])_m|od_mm)$/;
const operating=/^(phase|pressure_basis|flow_basis|[^ ]*(?:density|viscosity|velocity|temperature|mass_flow|_pa|_kg_s|sound_m_s|molar_mass|wave_speed)[^ ]*)$/;
export function inputGroup(key:string){
  if(geometry.test(key))return "Geometry";
  if(operating.test(key)&&key!=="young_pa")return "Fluid and operating conditions";
  return "Method options";
}
const names:Record<string,string>={delta_pa:"Historical valve critical pressure drop",down_minus_vapor_pa:"Downstream minus vapor pressure",local_minus_vapor_pa:"Local minimum minus vapor pressure",sbc_review:"Small-bore connection review",pressure_drop_over_delta:"Actual / historical critical pressure drop",first_rayleigh_hz:"Rayleigh first frequency",historical_candidate_lof:"Historical candidate LOF (non-governing)",physical_regime:"Physical pressure regime",disposition:"Physical disposition",support:"Support classification",band:"Screening band",lof:"Likelihood-of-failure score",
  governing_lof:"Governing likelihood-of-failure score",standard_lof:"Standard EI LOF",advanced_lof:"Advanced flexible-pipe LOF (if eligible)",governing_basis:"Governing evaluation basis",rho_v2_pa:"Momentum flux",fundamental_hz:"Fundamental frequency",
  tip_deflection_m:"Tip deflection",source_pwl_db:"Sound power level",joukowsky_dp_pa:"Joukowsky pressure change"};
const units:[string,string][]=[["_kg_m_s","kg/(m·s)"],["_kg_s","kg/s"],["_m_s","m/s"],["_m2","m²"],["_pa","Pa"],["_hz","Hz"],["_db","dB"],["_nm","N·m"],["_m","m"],["_s","s"]];
export function resultLabel(key:string){
  const unit=units.find(([suffix])=>key.endsWith(suffix));
  return (names[key]??(unit?key.slice(0,-unit[0].length):key).replace(/_/g," "))+(unit?" ("+unit[1]+")":"");
}

export const evidenceCategory:Record<Method,string>={
 FIT:"EI correlation",FIT_SUPPORT:"EI correlation",FIP_EI:"EI correlation",FIP:"Browser numerical model",BRANCH_ACOUSTIC:"Browser numerical model",
 TW_EI:"EI correlation",TW:"Browser numerical model",AIV:"EI correlation",TRANS:"Browser numerical model",CAV_FLASH:"EI correlation",SBC:"EI correlation / Browser numerical model",
 FLOW2D:"Browser numerical model",DFG2D:"Browser numerical model",ACOUSTIC2D:"Browser numerical model"
};
export const methodLimit:Record<Method,string>={
 FIT:"Standard LOF and eligible advanced LOF are separate. Enter a measured or otherwise justified frequency; UXML supplies explicitly selected straight-span geometry. The separate local pipe modal solver requires an explicit operating scenario and frequency adoption.",
 FIT_SUPPORT:"Span-based EI support class, not an explicit structural boundary condition.",
 FIP_EI:"EI pulsation screening and quarter-wave estimate; not a pipe structural frequency.",
 FIP:"1D acoustic pressure modes; not a structural modal result.",BRANCH_ACOUSTIC:"Linear branch acoustic modes; not a pipe structural modal result.",
 TW_EI:"Historical EI screening with mounting basis; not ASME PTC 19.3.",TW:"Mounted beam response with declared mass and mounting; not coupled native FSI.",
 AIV:"Source sound power only; pipe response is not assessed.",TRANS:"Signed pressure change or reflected-wave bound; event and reservoir assumptions govern.",
 CAV_FLASH:"Declared absolute pressure regime governs review; historical candidate LOF never establishes safety.",SBC:"EI score and optional dry tubular cantilever response. No fluid added mass, weld stress concentration, hotspot stress or fatigue is assessed; review the actual branch/root geometry, process mass and applicable weld assessment separately.",
 FLOW2D:"Advanced diagnostic; not a plant CFD result.",DFG2D:"Advanced diagnostic; preview is not a benchmark verdict.",ACOUSTIC2D:"Advanced diagnostic; not a structural pipe mode."
};
