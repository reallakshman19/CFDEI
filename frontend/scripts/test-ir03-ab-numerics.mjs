import assert from 'node:assert/strict';
import {run} from '../src/engineering/runner.ts';
import {profiles} from '../src/engineering/profiles.ts';
import {assessmentPresentation} from '../src/engineering/casePresentation.ts';
import {transReference,runTransSourceReference,transReferenceValidation} from '../src/workspace/processGraphReferences.ts';
const evidence=[],near=(a,b,t=1e-6)=>assert.ok(typeof a==='number'&&Math.abs(a-b)<=t*Math.max(1e-10,Math.abs(b)),a+' != '+b);
for(const init of [0,1,1e6])assert.throws(()=>run('TRANS',{...profiles.TRANS.reference,delta_velocity_m_s:1,initial_p_abs_pa:init}),/numerical domain|nonphysical absolute pressure/);
assert.throws(()=>run('TRANS',{event:'fast_bound',density_kg_m3:1000,wave_speed_m_s:1000,delta_velocity_m_s:.8,initial_p_abs_pa:1e6,p_vapor_pa:3e5}),/crosses declared vapour/);
const valid=run('TRANS',{...profiles.TRANS.reference,delta_velocity_m_s:1,initial_p_abs_pa:2.5e6});near(valid.values.min_abs_pa,1.5e6);
const b=transReference('CV07-EI_D42_FCV1002_CLOSURE','IR03-D42'),d={...b.draft,settings:{...b.draft.settings,confirmed:true}},s=await runTransSourceReference(d),v=transReferenceValidation(d,'candidate',null,s,null);
assert.equal(v.status,'SOURCE_PUBLISHED_CONFLICT_NOT_COMPARED');assert.equal(v.engineeringLof,null);
const a=assessmentPresentation('CAV_FLASH',run('CAV_FLASH',profiles.CAV_FLASH.reference));assert.equal(a.engineering_lof,null);assert.equal(a.lof_authority,'UNQUALIFIED_SOURCE_ARITHMETIC');evidence.push({family:'TRANS/CAV authority',validMin:valid.values.min_abs_pa,invalidRefusals:3,sourceStatus:v.status,engineeringLof:a.engineering_lof});
for(const amp of [-12,12,0]){
 const input={excitation:'force',mass_kg:2,stiffness_n_m:1500,damping_ratio:.04,excitation_hz:3,force_n:amp},y=run('MECH',input).values,w=2*Math.PI*input.excitation_hz,c=2*input.damping_ratio*Math.sqrt(input.mass_kg*input.stiffness_n_m),A=input.stiffness_n_m-input.mass_kg*w*w,B=c*w,den=A*A+B*B;
 near(y.absolute_real_m,amp*A/den);near(y.absolute_imag_m,-amp*B/den);near(y.absolute_displacement_m,Math.hypot(amp*A/den,-amp*B/den));evidence.push({family:'MECH signed phasor',input,actual:y});
}
const base={excitation:'base',mass_kg:10,stiffness_n_m:1000,damping_ratio:.1,excitation_hz:5/(2*Math.PI),base_displacement_m:-.001},y=run('MECH',base).values,w=2*Math.PI*base.excitation_hz,c=2*base.damping_ratio*Math.sqrt(base.mass_kg*base.stiffness_n_m),A=base.stiffness_n_m-base.mass_kg*w*w,B=c*w,den=A*A+B*B;
near(y.absolute_real_m,base.base_displacement_m*(base.stiffness_n_m*A+B*B)/den);near(y.absolute_imag_m,base.base_displacement_m*(B*A-base.stiffness_n_m*B)/den);evidence.push({family:'MECH base phasor',input:base,actual:y});
const sample=Array.from({length:8},(_,i)=>Math.sin(2*Math.PI*6*i/8)).join(','),rec={waveform_basis:'pressure_deviation',pressure_samples_pa:sample,period_s:1,shaft_rpm:60,acoustic_boundary:'open-rigid',sound_m_s:320,length_m:40},r=run('REC',rec).values;
near(r.dominant_frequency_hz,2);assert.equal(r.source_frequency_hz,null);assert.equal(r.nearest_acoustic_hz,null);assert.equal(r.sampling_authority,'SAMPLED_DFT_ONLY_ALIAS_UNRESOLVED');
assert.throws(()=>run('REC',{...rec,sampling_basis:'bandlimited_declared',source_bandwidth_hz:6}),/Nyquist/);assert.throws(()=>run('REC',{...rec,sample_times_s:'0,.125,.25,.375,.5,.62,.75,.875'}),/Irregular/);
const good=run('REC',{...rec,pressure_samples_pa:'0,1,0,-1,0,1,0,-1',sampling_basis:'bandlimited_declared',source_bandwidth_hz:2.5,sample_times_s:'0,.125,.25,.375,.5,.625,.75,.875'}).values;near(good.source_frequency_hz,2);near(good.nearest_acoustic_hz,2);evidence.push({family:'REC source ambiguity',sampled:r,declared:good});
const s0=profiles.SBC.reference;assert.equal(run('SBC',{...s0,root_constraint:undefined}).values.fundamental_hz,null);assert.equal(run('SBC',{...s0,distributed_added_mass_kg_m:-1}).values.nominal_stress_pa,null);
for(const mass of [0,.1,1]) for(const added of [0,2]) {
 const q={...s0,tip_mass_kg:mass,distributed_added_mass_kg_m:added,tip_force_n:-10},a=run('SBC',q).values;
 // Separate existing consistent-mass EB finite-element formulation. No Rayleigh expectation reused.
 const fe=run('TW',{geometry:'tapered',mounting:'fixed',length_m:q.length_m,root_od_m:q.od_m,tip_od_m:q.od_m,bore_m:q.id_m,young_pa:q.young_pa,solid_density:q.density_kg_m3,sensor_mass_kg_m:0,added_mass_kg_m:added,sensor_point_mass_kg:mass,sensor_point_location_m:q.length_m,elements:32,tolerance:1e-8,iterations:150,tip_force_n:q.tip_force_n}).values;
 near(a.fundamental_hz,fe.fundamental_hz,.01);near(a.tip_displacement_m,fe.tip_deflection_m,1e-6);near(a.nominal_stress_pa,fe.nominal_root_bending_pa);evidence.push({family:'SBC fixed uniform EB',input:q,actual:a.fundamental_hz,comparisonFE:fe.fundamental_hz,signedRelativeError:(a.fundamental_hz-fe.fundamental_hz)/fe.fundamental_hz,historicalRayleigh:a.first_rayleigh_hz});
}
console.log(JSON.stringify({scope:'Development replay; not new independent holdouts or engineering qualification',evidence},null,2));
