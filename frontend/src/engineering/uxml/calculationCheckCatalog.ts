// Shared read-only checklist. Calculation workspace inputs are not assessed here.
export type ReadinessMethod='DIRECT'|'FIT'|'FIP'|'AIV'|'SBC'|'TRANS'|'CAV_FLASH'|'TW';
export type MethodCheck={label:string;location:string;status:'not_assessed'};
// These field groupings name real existing calculation inputs, not values or
// guesses. An individual method may offer additional modes and requirements.
const checks:Record<ReadinessMethod,Array<[string,string]>>={
 DIRECT:[],
 FIT:[
  ['Flow phase, density, and mass flow or velocity','FIT screening case'],
  ['Pipe OD and wall; support span or support class','FIT screening case'],
  ['Viscosity for gas correlation; natural frequency if using the advanced flexible correlation','FIT screening case'],
 ],
 FIP:[
  ['Gas density, velocity, viscosity and sound speed','FIP EI case'],
  ['Main inside diameter, branch inside diameter and branch length','FIP EI case'],
  ['Acoustic boundary conditions and reviewed properties','FIP network review, when used'],
 ],
 AIV:[
  ['Point sound power level and main/branch dimensions','AIV fatigue case'],
  ['Welded connection type and duplex-material declaration','AIV fatigue case'],
  ['Source and route evidence for point-level sound power','AIV source / point review, when used'],
 ],
 SBC:[
  ['Member section and material properties, equipment mass and restraint basis','SBC reviewed frame case'],
  ['Applied loads, motion, frequency and damping','SBC reviewed frame case'],
 ],
 TRANS:[
  ['Reach geometry, fluid density, wave speed and initial flow','Transient MOC case'],
  ['Boundary histories, absolute pressure, vapour pressure and uncertainty','Transient MOC case'],
  ['Time step and duration','Transient MOC case'],
 ],
 CAV_FLASH:[
  ['Pressure datum, upstream and downstream pressures and operating case','Cavitation / flashing device'],
  ['Vapour pressure and its provenance; fluid and temperature','Cavitation / flashing device'],
  ['Valve type, recovery factor FL and source, for a valve','Cavitation / flashing device'],
 ],
 TW:[
  ['Insertion length, root/tip outside diameters, bore and thermowell shape','EI thermowell screening case'],
  ['Thermowell Young modulus and solid density','EI thermowell screening case'],
  ['Fluid density, viscosity and velocity; parent schedule and gussets','EI thermowell screening case'],
  ['Reduced step length when the thermowell is stepped','EI thermowell screening case'],
 ],
};
export function calculationMethodChecks(method:ReadinessMethod):MethodCheck[]{
 return (checks[method]??[]).map(([label,location])=>({label,location,status:'not_assessed'}));
}
