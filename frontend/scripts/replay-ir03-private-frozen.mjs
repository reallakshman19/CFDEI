// Authorized reviewer-supplied sealed registry only; no private source file committed.
// Corrective replay of formerly frozen cases; these are NOT fresh held-out cases.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {run} from '../src/engineering/runner.ts';
const path=process.argv[2];if(!path)throw Error('Pass authorized sealed benchmark_registry.json');
const bytes=readFileSync(path),rows=JSON.parse(bytes),result=[];
const get=id=>{const a=rows.find(r=>r.id===id);assert.ok(a);return a;};
function check(r,mapping,a){const comparisons=Object.entries(mapping).map(([e,k])=>{const expected=r.expected[e],actual=a[k],rel=r.rel_tol,abs=r.abs_tol,limit=Math.max(abs,rel*Math.abs(expected));assert.ok(typeof actual==='number'&&Math.abs(actual-expected)<=limit,r.id+' '+e+' '+actual+' vs '+expected);return {quantity:e,expected,actual,signedError:actual-expected,tolerance:limit}});result.push({id:r.id,status:'PASS_METHOD',comparisons});}
function sbc(r){const x=r.inputs;return run('SBC',{od_m:x.OD_m,id_m:x.OD_m-2*x.t_m,length_m:x.L_m,young_pa:x.E_Pa,density_kg_m3:x.rho_s,root_constraint:x.root??undefined,distributed_added_mass_kg_m:x.distributed_added_mass_kg_m,tip_mass_kg:0,tip_force_n:x.force_N})}
const r=get('SBC-01');check(r,{f_Hz:'fundamental_hz',tip_m:'tip_displacement_m',root_stress_Pa:'nominal_stress_pa'},sbc(r).values);
for(const id of ['SBC-03','SBC-04']){const r=get(id),a=sbc(r);assert.equal(a.values.fundamental_hz,null);assert.equal(a.values.nominal_stress_pa,null);assert.ok(a.warnings.some(w=>/unassessed/i.test(w)));result.push({id,status:'PASS_REFUSAL',warnings:a.warnings});}
const t=get('TRANS-03'),x=t.inputs;assert.throws(()=>run('TRANS',{event:'fast_bound',density_kg_m3:x.rho_kg_m3,wave_speed_m_s:x.a_m_s,delta_velocity_m_s:x.deltaU_m_s,initial_p_abs_pa:x.p0_abs_Pa,p_vapor_pa:x.Pv_abs_Pa}),/nonphysical absolute pressure|crosses declared vapour/);result.push({id:t.id,status:'PASS_REFUSAL'});
const m=get('MECH-05'),v=m.inputs;check(m,{fn_Hz:'natural_hz',response_real_m:'absolute_real_m',response_imag_m:'absolute_imag_m',amp_m:'absolute_displacement_m',phase_deg:'absolute_phase_deg'},run('MECH',{excitation:'force',mass_kg:v.m_kg,stiffness_n_m:v.k_N_m,damping_ratio:v.zeta,excitation_hz:v.f_Hz,force_n:v.F_N}).values);
const rec=get('REC-03'),z=rec.inputs,a=run('REC',{waveform_basis:'pressure_deviation',pressure_samples_pa:z.samples_Pa.join(','),period_s:z.samples_Pa.length/z.fs_Hz,claimed_source_hz:z.claimed_source_f_Hz,acoustic_boundary:'not_assessed'}).values;
assert.equal(a.source_frequency_hz,null);assert.equal(a.sampling_authority,'SAMPLED_DFT_ONLY_ALIAS_UNRESOLVED');result.push({id:rec.id,status:'PASS_REFUSAL_SOURCE_ONLY',sampledBinHz:a.dominant_frequency_hz,sourceFrequencyHz:a.source_frequency_hz});
const rr=get('REC-04');assert.throws(()=>run('REC',{waveform_basis:'pressure_deviation',pressure_samples_pa:rr.inputs.samples_Pa.join(','),sample_times_s:rr.inputs.timestamps_s.join(','),period_s:.3,acoustic_boundary:'not_assessed'}),/requires 8|Irregular/);result.push({id:rr.id,status:'PASS_REFUSAL',note:'Short irregular record cannot satisfy bounded eight-sample DFT or uniform timestamp contract.'});
console.log(JSON.stringify({registrySha256:createHash('sha256').update(bytes).digest('hex'),scope:'Corrective replay of exact previously frozen cases; no new independent qualification',result},null,2));
