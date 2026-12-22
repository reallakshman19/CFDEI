// A qualification-only adapter around the pinned official CoolProp WASM release.
// No connection to any CFDEI screening inputs, workers, storage or server.
const finitePositive=(x,label)=>{if(!Number.isFinite(x)||x<=0||x>1e100)throw Error(`Invalid/unavailable ${label}`);return x;};
const strictNumber=(x,label)=>{if(typeof x!=='number'||!Number.isFinite(x))throw Error(`Enter finite ${label}`);return x;};
const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
export function createEngine(cp,domain,reference,pin){
 const version=cp.get_global_param_string('version'),gitRevision=cp.get_global_param_string('gitrevision');if(version!==pin.version||gitRevision!==pin.gitRevision)throw Error('Upstream binary version/revision mismatch');
 const phases=cp.phases;const gas=phases.iphase_gas.value,gasLike=phases.iphase_supercritical_gas.value,liquid=phases.iphase_liquid.value;
 const provenance={engine:'CoolProp HEOS (pure fluids)',version,gitRevision,domainRevision:domain.revision,referenceSource:reference.source,referenceUrl:reference.sourceUrl,wasmSha256:pin.files.find(f=>f.name==='coolprop.wasm').sha256,jsSha256:pin.files.find(f=>f.name==='coolprop.js').sha256};
 function calculate(input){
  if(!input||typeof input.fluid!=='string'||!own(domain.fluids,input.fluid))throw Error('Unsupported fluid or mixture. Only listed pure fluids are admitted.');
  const f=domain.fluids[input.fluid];if(input.phase!==f.phase)throw Error(`Declared phase must be ${f.phase} within this trial envelope.`);
  const T=strictNumber(input.T_K,'temperature in K'),pMPa=strictNumber(input.P_MPa_abs,'absolute pressure in MPa');if(T<f.TminK||T>f.TmaxK||pMPa<f.PminMPa||pMPa>f.PmaxMPa)throw Error('Outside the predeclared T/P qualification envelope. No extrapolation.');
  const P=pMPa*1e6,fluid='HEOS::'+input.fluid;
  const constant=k=>finitePositive(cp.PropsSI(k,'',0,'',0,fluid),k);
  const tcrit=constant('Tcrit'),pcrit=constant('Pcrit');if(T>=tcrit&&P>=pcrit)throw Error('Supercritical fluid state is outside R5.');
  let psat=null;if(T<tcrit){psat=finitePositive(cp.PropsSI('P','T',T,'Q',0,fluid),'saturation pressure');if(input.phase==='liquid'&&P<1.1*psat||input.phase==='gas'&&P>0.9*psat)throw Error('State is too close to saturation or disagrees with the declared phase (10% pressure margin).');}
  const phaseIndex=cp.PropsSI('Phase','T',T,'P',P,fluid);if(input.phase==='gas'&&phaseIndex!==gas&&phaseIndex!==gasLike||input.phase==='liquid'&&phaseIndex!==liquid)throw Error('EOS phase disagrees with declared single-phase domain.');
  const get=k=>finitePositive(cp.PropsSI(k,'T',T,'P',P,fluid),k);
  const rho=get('Dmass'),mu=get('VISCOSITY'),sound=get('A'),M=get('M')*1000;
  if(rho>2000||mu>1||sound>5000||M>300)throw Error('Result outside broad physical sanity bounds; unassessed.');
  return {schema:'CFDEI-R5-fluid-property/1',provenance,input:{fluid:input.fluid,phase:input.phase,T_K:T,P_MPa_abs:pMPa,P_abs_pa:P},eosPhase:phaseIndex===gas?'gas':phaseIndex===gasLike?'gas-like (T above critical, P below critical)':'liquid',phaseIndex,criticalTemperatureK:tcrit,criticalPressurePa:pcrit,saturationPressureMargin:psat===null?null:input.phase==='liquid'?P/psat:psat/P,properties:{density_kg_m3:rho,viscosity_pa_s:mu,sound_speed_m_s:sound,molar_mass_kg_kmol:M,vapor_pressure_pa:input.phase==='liquid'?psat:null},limitations:['Qualification-only pure-fluid state; not validated for mixtures, multiphase, dense supercritical, brines, petroleum assays, or extrapolation.','Vapor pressure is pure-liquid equilibrium saturation pressure, not a valve local pressure or cavitation verdict.','No automatic transfer to CFDEI calculations. Explicit entered properties remain the screening default.']};
 }
 const compare=(property,actual,expected)=>{const error=Math.abs(actual-expected)/Math.abs(expected);return {property,actual,reference:expected,relativeError:error,tolerance:domain.relativeTolerance[property],pass:Number.isFinite(error)&&error<=domain.relativeTolerance[property]};};
 function suite(onProgress=()=>{}){
  if(reference.states.length!==25||reference.saturation.length!==6||reference.molarMassSources.length!==5)throw Error('Reference matrix incomplete');
  const start=performance.now(),states=[],sat=[],mass=[],byFluid=Object.fromEntries(Object.keys(domain.fluids).map(k=>[k,{statePoints:0,comparisons:0,passed:0,maxRelativeError:{},pass:true}]));
  function record(fluid,c){const f=byFluid[fluid];f.comparisons++;if(c.pass)f.passed++;else f.pass=false;f.maxRelativeError[c.property]=Math.max(f.maxRelativeError[c.property]??0,c.relativeError);}
  for(const r of reference.states){const f=byFluid[r.fluid];f.statePoints++;try{const out=calculate({fluid:r.fluid,phase:r.phase,T_K:r.T_K,P_MPa_abs:r.P_MPa_abs});const comparisons=['density_kg_m3','viscosity_pa_s','sound_speed_m_s'].map(k=>compare(k,out.properties[k],r[k]));for(const c of comparisons)record(r.fluid,c);states.push({id:r.id,referenceQuery:r.query,output:out,comparisons,pass:comparisons.every(c=>c.pass)});}catch(e){f.pass=false;states.push({id:r.id,fluid:r.fluid,pass:false,error:String(e)});}onProgress(states.length,reference.states.length);}
  for(const r of reference.saturation){const matches=states.filter(s=>s.output?.input.fluid===r.fluid&&s.output.input.T_K===r.T_K);const v=matches[0]?.output?.properties.vapor_pressure_pa;if(!Number.isFinite(v)||matches.some(s=>s.output.properties.vapor_pressure_pa!==v)){byFluid[r.fluid].pass=false;sat.push({fluid:r.fluid,T_K:r.T_K,pass:false,error:'Unavailable or pressure-dependent saturation result'});continue;}
   const c=compare('vapor_pressure_pa',v,r.vapor_pressure_pa);record(r.fluid,c);sat.push({fluid:r.fluid,T_K:r.T_K,referenceQuery:r.query,...c});}
  for(const r of reference.molarMassSources){const matches=states.filter(s=>s.output?.input.fluid===r.fluid);const v=matches[0]?.output?.properties.molar_mass_kg_kmol;if(!Number.isFinite(v)||matches.some(s=>s.output.properties.molar_mass_kg_kmol!==v)){byFluid[r.fluid].pass=false;mass.push({fluid:r.fluid,pass:false,error:'Unavailable or state-dependent molar mass'});continue;}const c=compare('molar_mass_kg_kmol',v,r.value_kg_kmol);record(r.fluid,c);mass.push({fluid:r.fluid,referenceUrl:r.url,...c});}
  const comparisons=Object.values(byFluid).reduce((s,f)=>s+f.comparisons,0),passed=Object.values(byFluid).reduce((s,f)=>s+f.passed,0);
  const pass=comparisons===86&&passed===86&&Object.values(byFluid).every(f=>f.pass&&f.statePoints===5);
  return {schema:'CFDEI-R5-fluid-qualification/1',provenance,referenceQueries:reference.queries,tolerance:domain.relativeTolerance,scope:domain.matrix,status:pass?'PASSED_SAMPLE_MATRIX':'FAILED_SAMPLE_MATRIX',pass,statePoints:states.length,saturationPoints:sat.length,molarMassPoints:mass.length,comparisons,passed,byFluid,states,saturation:sat,molarMass:mass,elapsedMs:performance.now()-start,limitations:['NIST WebBook and CoolProp may share underlying reference correlations. Agreement is a cross-implementation tabulation check, not independent experiments.','Five sample points per fluid, not exhaustive validation throughout the rectangle. No plant qualification or code compliance.','This lab is isolated. No screening integration or solver-default changes.']};
 }
 return {provenance,calculate,suite};
}
