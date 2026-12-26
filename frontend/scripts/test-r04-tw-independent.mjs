import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {beam,TW_BEAM_QUALITY} from '../src/engineering/beam.ts';
import {eiTw,TW_WAKE_CONTAINMENT} from '../src/engineering/eiTw.ts';
import {profiles} from '../src/engineering/profiles.ts';
import {benchmarks,benchmarkInputs} from '../src/engineering/benchmarks.ts';
import {project,withDigest,readProject,resultCsv} from '../src/engineering/project.ts';
import {receipt,batchReceipt,batchCsv} from '../src/engineering/plantBatch.ts';
const checks=[],out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r04-tw');
const seedsRaw=await readFile(new URL('../tests/fixtures/g0/independent_reference_seeds.json',import.meta.url));
const seeds=JSON.parse(seedsRaw);
const seed=seeds.benchmarks.find(r=>r.id==='B-TW-01');
const taperRaw=await readFile(new URL('../tests/fixtures/r04/taper-reference.json',import.meta.url)),taper=JSON.parse(taperRaw);
const compare=(a,b,t=.005)=>{const e=Math.abs(a/b-1);assert.ok(e<=t,JSON.stringify({actual:a,expected:b,error:e,tolerance:t}));return e};
function quality(v,wet){
 assert.equal(v.numerical_quality,TW_BEAM_QUALITY.version);
 assert.ok(v.effective_tolerance<=TW_BEAM_QUALITY.maximumTolerance&&v.effective_tolerance<=v.requested_tolerance);
 assert.ok(v.dry_eigen_residual<=v.effective_tolerance);
 assert.ok(v.dry_scaled_eigen_residual<=1e-6&&v.dry_refined_scaled_eigen_residual<=1e-6);
 assert.ok(v.dry_mass_normalization_error<=1e-8&&v.dry_relative_mesh_change<=.01);
 assert.ok(v.dry_frequency_hz>0&&v.dry_refined_frequency_hz>0);
 if(wet){
  assert.ok(v.eigen_residual<=v.effective_tolerance&&v.wet_scaled_eigen_residual<=1e-6&&v.wet_refined_scaled_eigen_residual<=1e-6);
  assert.ok(v.wet_mass_normalization_error<=1e-8&&v.wet_relative_mesh_change<=.01);
  assert.ok(v.wet_reduced_frequency_hz>0&&v.wet_reduced_frequency_hz<v.dry_frequency_hz);
  assert.equal(v.fundamental_hz,v.wet_reduced_frequency_hz);
 }else{
  assert.equal(v.wet_reduced_frequency_hz,null);assert.equal(v.wet_refined_frequency_hz,null);
  assert.equal(v.wet_scaled_eigen_residual,null);assert.equal(v.wet_relative_mesh_change,null);
 }
 assert.equal(v.lof,undefined);
}
const uniform={geometry:'tapered',mounting:'fixed',length_m:seed.inputs.length_m,root_od_m:seed.inputs.OD_m,tip_od_m:seed.inputs.OD_m,bore_m:seed.inputs.ID_m,young_pa:seed.inputs.E_pa,solid_density:seed.inputs.solid_density_kg_m3,sensor_mass_kg_m:0,added_mass_kg_m:0,elements:16,tolerance:1e-7,iterations:100,tip_force_n:10};
const results=[];
for(const n of [8,16,32]){
 const dry=beam({...uniform,elements:n}).values,wet=beam({...uniform,elements:n,added_mass_kg_m:seed.inputs.illustrative_uniform_added_mass_kg_m}).values;
 quality(dry,false);quality(wet,true);assert.equal(dry.verification_mesh_elements,2*n);assert.equal(wet.verification_mesh_elements,2*n);
 const dryError=compare(dry.fundamental_hz,seed.expected.dry_hz),wetError=compare(wet.fundamental_hz,seed.expected.added_mass_hz),ratioError=compare(wet.fundamental_hz/dry.fundamental_hz,seed.expected.frequency_ratio);
 assert.equal(wet.dry_frequency_hz,dry.fundamental_hz);assert.equal(wet.tip_deflection_m,dry.tip_deflection_m);
 results.push({elements:n,dryError,wetError,ratioError,dry,wet});
}
checks.push({id:'B-TW-01',status:'PASS',expected:seed.expected,results});
const audit={...taper.parameters,elements:10,tolerance:1e-12,iterations:2,geometry:'tapered',mounting:'fixed',velocity_m_s:10,strouhal:.2};
function refusal(id,fn,expected){let reason='';assert.throws(fn,e=>{reason=String(e.message);return expected.test(reason)});checks.push({id,status:'PASS',disposition:'REFUSED_NO_RESULT',reason});}
refusal('TW-02-original-two-iterations',()=>beam(audit),/^NUMERICAL_INVALID.*dry eigen convergence/);
refusal('TW-02-loose-tolerance-never-permits-iteration-failure',()=>beam({...audit,tolerance:.1}),/^NUMERICAL_INVALID/);
refusal('TW-02-invalid-wet-does-not-fallback-to-valid-dry',()=>beam({...uniform,added_mass_kg_m:1e308}),/^NUMERICAL_INVALID.*wet/);
refusal('TW-02-invalid-dry-mass',()=>beam({...uniform,solid_density:1e308}),/^NUMERICAL_INVALID.*dry/);
refusal('TW-02-underflow-section',()=>beam({...uniform,root_od_m:1e-150,tip_od_m:1e-150,bore_m:0}),/^NUMERICAL_INVALID/);
const converged=beam({...audit,iterations:100,tolerance:.01}).values,ritz=taper.levels.at(-1);
quality(converged,true);assert.equal(converged.requested_tolerance,.01);assert.equal(converged.effective_tolerance,1e-7);
assert.ok(taper.relative_oracle_refinement<=1e-6);
checks.push({id:'TW-02-independent-continuum-taper-Ritz',status:'PASS',expected:ritz,dryRelativeError:compare(converged.dry_frequency_hz,ritz.dry_hz),wetRelativeError:compare(converged.wet_reduced_frequency_hz,ritz.wet_hz),actual:converged});
const tw={length_m:.15,root_od_m:.02,tip_od_m:.02,bore_m:.008,young_pa:200e9,solid_density:7850,density_kg_m3:1,viscosity_pa_s:1e-5,velocity_m_s:1e-20,shape:'straight',parent_schedule:'80–159',gussets:'no'};
refusal('TW-01-original-near-zero-flow',()=>eiTw(tw),/^OUT_OF_DOMAIN/);
refusal('TW-01-positive-flow-underflow',()=>eiTw({...tw,velocity_m_s:Number.MIN_VALUE}),/^OUT_OF_DOMAIN/);
const velocity=re=>re*tw.viscosity_pa_s/(tw.density_kg_m3*tw.tip_od_m);
for(const [id,re] of [['lower-out',TW_WAKE_CONTAINMENT.minimumReynolds*(1-1e-6)],['upper-out',TW_WAKE_CONTAINMENT.maximumReynolds*(1+1e-6)]]){
 refusal('TW-01-'+id,()=>eiTw({...tw,velocity_m_s:velocity(re)}),/^OUT_OF_DOMAIN/);
}
for(const [id,re] of [['lower-in',TW_WAKE_CONTAINMENT.minimumReynolds*(1+1e-6)],['upper-in',TW_WAKE_CONTAINMENT.maximumReynolds*(1-1e-6)]]){
 const r=eiTw({...tw,velocity_m_s:velocity(re)});assert.equal(r.values.wake_status,'CANDIDATE_SCREEN_ONLY');assert.ok(r.values.strouhal>0&&r.values.excitation_hz>0&&r.values.frequency_ratio>0);assert.ok([.29,1].includes(r.values.lof));
 checks.push({id:'TW-01-'+id,status:'PASS',actual:r.values});
}
refusal('TW-01-overflow',()=>eiTw({...tw,density_kg_m3:1e308,velocity_m_s:1e308}),/^OUT_OF_DOMAIN/);
refusal('TW-01-invalid-geometry',()=>eiTw({...tw,bore_m:.021}),/Invalid thermowell profile/);
const zero=eiTw({...tw,velocity_m_s:0});assert.equal(zero.values.lof,null);assert.equal(zero.values.strouhal,null);assert.equal(zero.values.frequency_ratio,null);assert.equal(zero.values.excitation_hz,0);assert.equal(zero.values.wake_status,'NO_DECLARED_FLOW');
const p=await withDigest(project('TW_EI',{...tw,velocity_m_s:0},zero,'Calculated'));assert.equal(p.assessment.lof_status,'NOT_ASSESSED');assert.equal(p.assessment.engineering_qualified,false);
const c={id:'ZERO',row:1,lineId:'L',method:'TW_EI',inputs:{...tw,velocity_m_s:0},propertySource:'Synthetic reference',notes:[]},batch={source:{sha256:'s',filename:'synthetic.csv'},schema:'method-rows',rows:1,cases:[c],notes:[]};
const r=receipt(c,zero);assert.equal(r.status,'PARTIAL');assert.equal(batchReceipt(batch,[r]).results[0].result.values.lof,null);assert.match(batchCsv(batch,[r]),/NO_DECLARED_FLOW/);assert.match(resultCsv(p),/NOT_ASSESSED/);assert.equal(readProject(JSON.stringify(p)).result,undefined);
checks.push({id:'TW-01-zero-flow-distinct-status-and-no-LOF-export',status:'PASS',actual:zero.values,assessment:p.assessment,batchStatus:r.status});
const h=benchmarks.find(b=>b.id==='TW-TT-001'),positive=eiTw(benchmarkInputs(h));assert.equal(positive.values.lof,.29);compare(positive.values.mounted_frequency_hz,209.12903932615677,1e-8);
assert.match(positive.warnings.join(' '),/not ASME PTC/);assert.match(positive.warnings.join(' '),/not independently qualified/);
checks.push({id:'Historical-TW-TT-001-control',status:'PASS',actual:positive.values});
const failed=await withDigest(project('TW',audit,null,'Review input','NUMERICAL_INVALID: synthetic rejected trace'));assert.equal(failed.result,null);assert.equal(failed.assessment.current_result,false);assert(!resultCsv(failed).includes('"result","fundamental_hz"'));
checks.push({id:'Invalid-legacy-draft-export-has-no-active-frequency',status:'PASS',assessment:failed.assessment});
const report={schema:'CFDEI-R04-independent/1',engineeringQualified:false,scope:'Frozen analytical uniform beam and independent global continuum Ritz comparison; containment only, historical EI and ASME authority held',quality:TW_BEAM_QUALITY,wakeContainment:TW_WAKE_CONTAINMENT,seedSha256:createHash('sha256').update(seedsRaw).digest('hex'),ritzSha256:createHash('sha256').update(taperRaw).digest('hex'),checks,passed:checks.length};
await mkdir(out,{recursive:true});await writeFile(join(out,'independent.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
