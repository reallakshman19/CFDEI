import assert from 'node:assert/strict';
import {dfgSolve,dfgPlan} from '../src/engineering/dfgFlow.ts';
import {lastLiftPeakPhase} from '../src/engineering/dfgObservations.ts';
const i={re:20,resolution:10,uLattice:.04,duration_s:.5,sample_start_s:.3,sample_interval_s:.01,rho:1,nu:.001,diameter:.1,trt_magic:3/16};
const baseline=dfgSolve(i),audit=dfgSolve(i,undefined,{wall:'BFL'});
assert.deepEqual(Object.fromEntries(Object.entries(audit.values).filter(([k])=>!k.startsWith('audit_'))),baseline.values);
assert.deepEqual(audit.series.filter(s=>!s.label.startsWith('Audit ')),baseline.series);
assert.deepEqual(audit.mesh,baseline.mesh);
const result={baseline:baseline.values,audit:audit.values};
for(const method of ['BFL','HALFWAY','BFL_REST_CORRECTION']){
 const r=method==='BFL'?audit:dfgSolve(i,undefined,{wall:method});let v=r.values;
 assert.ok(v.audit_mean_abs_closure_relative<1e-8,`${method}: ${v.audit_mean_abs_closure_relative}`);
 if(method==='BFL')assert.ok(v.audit_mean_abs_wall_leak_relative>1e-4);
 else {assert.equal(v.audit_wall_leak_lattice_mass,0);assert.ok(v.audit_mean_abs_storage_corrected_residual<1e-8);}
 if(method==='BFL_REST_CORRECTION')assert.ok(Math.abs(v.audit_uncorrected_wall_leak_lattice_mass+v.audit_rest_correction_lattice_mass)<1e-12);
 result[method]=v;
}
const t=Array.from({length:31},(_,i)=>i/10),l=t.map(v=>Math.cos(2*Math.PI*(v-.2))),p=t.map(v=>3+v);
const phase=lastLiftPeakPhase(t,l,p);assert.ok(phase);assert.ok(Math.abs(phase.target-1.7)<1e-12);assert.ok(Math.abs(phase.pressure-4.7)<1e-12);
assert.equal(lastLiftPeakPhase([0,1,2],[0,1,0],[1,2,3]),null);
const plan=dfgPlan(i);console.log(JSON.stringify({scope:'startup diagnosis, not settled benchmark; unchanged baseline fields, sampled series and mesh; experimental counterfactuals not default',plan,phase,result},null,2));
