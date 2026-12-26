import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {beam} from '../src/engineering/beam.ts';
const reference=JSON.parse(await readFile(new URL('../tests/fixtures/r19-r20/expected.json',import.meta.url)));
const inputs=JSON.parse(await readFile(new URL('../tests/fixtures/r19-r20/inputs.json',import.meta.url)));
const results=[],rel=(a,b,t=.005)=>{assert.ok(Math.abs(a/b-1)<=t,JSON.stringify({actual:a,expected:b}));return Math.abs(a/b-1)};
const toValues=x=>({geometry:x.profile==='stepped'?'stepped':'tapered',mounting:x.mount==='clamp'?'fixed':'springs',length_m:x.L,root_od_m:x.root_od,tip_od_m:x.tip_od,bore_m:x.bore,young_pa:x.E,solid_density:x.rho,reduced_length_m:x.reduced_length,root_translation_n_m:x.k_translation,root_rotation_nm_rad:x.k_rotation,sensor_mass_kg_m:x.distributed_sensor,added_mass_kg_m:x.distributed_added,reviewed_tip_mass_kg:x.tip_mass,reviewed_tip_rotary_kg_m2:x.tip_rotary,reviewed_uniform_load_n_m:x.uniform_load_n_m,reviewed_beam_basis:'Frozen independent synthetic review',tip_force_n:x.force_n,elements:16,tolerance:1e-7,iterations:200});
for(const [i,x] of inputs.r19.cases.entries()){
 const ref=reference.r19.cases[i],r=beam(toValues(x)).values,r0=ref.reference_levels.at(-1),s=ref.exact_compliance;
 const errs={frequency:rel(r.fundamental_hz,r0.frequency_hz[0]),static:rel(r.tip_deflection_m,s.tip_deflection_m),stress:rel(r.nominal_root_bending_pa,s.nominal_root_bending_pa),force:rel(r.root_reaction_force_n,-s.root_force_n),moment:rel(r.root_reaction_moment_nm,-s.root_moment_nm)};
 for(const k of ['root_translation_m','root_rotation_rad']){if(s[k]===0)assert.equal(r[k],0);else errs[k]=rel(r[k],s[k]);}
 if(x.distributed_added>0){const dryRef=ref.paired_dry_same_geometry.dry_reference.reference_levels.at(-1);errs.dry=rel(r.dry_frequency_hz,dryRef.frequency_hz[0]);assert.ok(r.wet_relative_mesh_change<=.01&&r.wet_scaled_eigen_residual<=1e-6);assert.ok(r.wet_reduced_frequency_hz<r.dry_frequency_hz)}else assert.equal(r.wet_reduced_frequency_hz,null);
 assert.ok(r.dry_relative_mesh_change<=.01&&r.dry_scaled_eigen_residual<=1e-6);assert.equal(r.lof,undefined);results.push({id:x.id,actual:r,errors:errs});
}
const valid=toValues(inputs.r19.cases[3]);
for(const [key,value] of Object.entries({reviewed_tip_mass_kg:-1,reviewed_tip_rotary_kg_m2:-1,reviewed_uniform_load_n_m:'',reviewed_beam_basis:'',root_rotation_nm_rad:0,root_translation_n_m:0,sensor_point_mass_kg:.1,bore_m:.03,tip_force_n:undefined,iterations:2})){
 assert.throws(()=>beam({...valid,[key]:value}),undefined,key);results.push({negative:key});
}
const zero=beam({...valid,added_mass_kg_m:0,tip_force_n:0,reviewed_uniform_load_n_m:0}).values;assert.equal(zero.wet_reduced_frequency_hz,null);assert.equal(zero.tip_deflection_m,0);assert.equal(zero.nominal_root_bending_pa,0);results.push({zero:true});
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r19-tw');await mkdir(out,{recursive:true});await writeFile(join(out,'independent.json'),JSON.stringify({passed:results.length,results},null,2));console.log(JSON.stringify({passed:results.length,results:results.map(r=>({id:r.id,negative:r.negative,zero:r.zero,frequency:r.actual?.fundamental_hz,errors:r.errors}))}));
