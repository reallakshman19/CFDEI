import type {Method} from "./runner.ts";

export const methodBasis: Record<Method,string> = {
  MECH:"Linear SDOF harmonic response", REC:"Direct DFT / ideal tube acoustics", RS:"Measured-order frequency proximity",
  FIT:"EI 2008 correlation", FIT_SUPPORT:"EI 2008 support boundaries",
  FIP_EI:"EI 2008 correlation", FIP:"1D acoustic network", BRANCH_ACOUSTIC:"Acoustic FEM",
  TW_EI:"EI 2008 T4 thermowell screen (not ASME PTC 19.3)", TW:"Beam FEM response (not a code check)", AIV:"EI 2008 source correlation",
  TRANS:"Pressure transient model", CAV_FLASH:"EI pressure recovery screen",
  SBC:"EI score / beam model", FLOW2D:"2D numerical flow", ACOUSTIC2D:"2D acoustic FEM", DFG2D:"2D lattice Boltzmann",
};
export const primaryResult: Record<Method,string[]> = {
  MECH:["natural_hz","absolute_displacement_m","relative_displacement_m"],REC:["dominant_frequency_hz","dominant_order","dominant_peak_pa"],RS:["measured_stall_hz","nearest_mode_hz","coincidence_status"],
  FIT:["band","governing_lof","rho_v2_pa"], FIT_SUPPORT:["support"],
  FIP_EI:["lof","acoustic_hz"], FIP:["fundamental_hz"], BRANCH_ACOUSTIC:["fundamental_hz"],
  TW_EI:["lof","mounted_frequency_hz"], TW:["tip_deflection_m","fundamental_hz"],
  AIV:["source_pwl_db"], TRANS:["joukowsky_dp_pa"], CAV_FLASH:["state","lof"], SBC:["lof","fundamental_hz"],
  FLOW2D:["mean_axial_velocity_m_s"], ACOUSTIC2D:["fundamental_hz"], DFG2D:["time_s","drag_mean"],
};
const geometry=/^(geometry|shape|[^ ]*(length|diameter|bore|radius|span|thickness|location)_m|(?:od|wall|id|[a-z]+_(?:id|od)|l[xy]|center_[xy])_m|od_mm)$/;
const operating=/^(phase|pressure_basis|flow_basis|[^ ]*(?:density|viscosity|velocity|temperature|mass_flow|_pa|_kg_s|sound_m_s|molar_mass|wave_speed)[^ ]*)$/;
export function inputGroup(key:string){
  if(geometry.test(key))return "Geometry";
  if(operating.test(key)&&key!=="young_pa")return "Fluid and operating conditions";
  return "Method options";
}
const names:Record<string,string>={support:"Support classification",band:"Screening band",lof:"Likelihood-of-failure score",
  governing_lof:"Governing likelihood-of-failure score",standard_lof:"Standard EI LOF",advanced_lof:"Advanced flexible-pipe LOF (if eligible)",governing_basis:"Governing evaluation basis",rho_v2_pa:"Momentum flux",fundamental_hz:"Fundamental frequency",
  tip_deflection_m:"Tip deflection",source_pwl_db:"Sound power level",joukowsky_dp_pa:"Joukowsky pressure change"};
const units:[string,string][]=[["_kg_m_s","kg/(m·s)"],["_kg_s","kg/s"],["_m_s","m/s"],["_m2","m²"],["_pa","Pa"],["_hz","Hz"],["_db","dB"],["_nm","N·m"],["_m","m"],["_s","s"]];
export function resultLabel(key:string){
  const unit=units.find(([suffix])=>key.endsWith(suffix));
  return (names[key]??(unit?key.slice(0,-unit[0].length):key).replace(/_/g," "))+(unit?" ("+unit[1]+")":"");
}

// Classification follows the implemented kernel, not the mechanism name.
export const evidenceCategory:Record<Method,string>={
 MECH:"Analytical · linear harmonic SDOF", REC:"Numerical DFT / analytical acoustic mode", RS:"Analytical · measured frequency/order proximity",
 FIT:"Empirical correlation", FIT_SUPPORT:"Empirical classification", FIP_EI:"Empirical correlation + analytical estimate",
 FIP:"Analytical transfer matrix / numerical root search", BRANCH_ACOUSTIC:"FEA · 1D acoustic FEM",
 TW_EI:"Empirical / analytical screening", TW:"FEA · Euler–Bernoulli beam FEM",
 AIV:"Empirical acoustic source correlation", TRANS:"Analytical · Joukowsky / lossless reflected wave",
 CAV_FLASH:"Empirical / analytical pressure screening", SBC:"Empirical supplied scores + analytical uniform cantilever eigenvalue",
 FLOW2D:"FVM · 2D staggered MAC projection", DFG2D:"LBM · 2D lattice Boltzmann", ACOUSTIC2D:"FEA · 2D acoustic FEM"
};
export const methodLimit:Record<Method,string>={
 MECH:"Bounded force/base response; no pipe modal extraction, stress or EI T2.3 LOF.",REC:"Declared samples; no compressor/network forcing generation or EI T2.4 LOF.",RS:"Measured order only; no stall onset or EI T2.5 LOF.",
 FIT:"Standard LOF and eligible advanced LOF are separate. Enter a measured or otherwise justified frequency; UXML supplies explicitly selected straight-span geometry. The separate local pipe modal solver requires an explicit operating scenario and frequency adoption.",
 FIT_SUPPORT:"Span-based EI support class, not an explicit structural boundary condition.",
 FIP_EI:"EI pulsation screening and quarter-wave estimate; not a pipe structural frequency.",
 FIP:"1D acoustic pressure modes; not a structural modal result.",BRANCH_ACOUSTIC:"Linear branch acoustic modes; not a pipe structural modal result.",
 TW_EI:"Historical EI screening with mounting basis; not ASME PTC 19.3.",TW:"Mounted beam response with declared mass and mounting; not coupled native FSI.",
 AIV:"Source sound power only; pipe response is not assessed.",TRANS:"Signed pressure change or reflected-wave bound; event and reservoir assumptions govern.",
 CAV_FLASH:"Absolute pressure datum and entered valve-recovery evidence govern.",SBC:"Unqualified EI score and explicitly fixed uniform cantilever; exact eigenvalue and separate historical Rayleigh; not hotspot stress.",
 FLOW2D:"Advanced diagnostic; not a plant CFD result.",DFG2D:"Advanced diagnostic; preview is not a benchmark verdict.",ACOUSTIC2D:"Advanced diagnostic; not a structural pipe mode."
};
