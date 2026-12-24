import assert from 'node:assert/strict';
import {gaugeDatum,pressureStations,prescribedRamp,currentPressureTrace,plotCoordinates,processNumericInvalid} from '../src/workspace/processVisual.ts';
import {profiles} from '../src/engineering/profiles.ts';
import {run} from '../src/engineering/runner.ts';
import {project,withDigest} from '../src/engineering/project.ts';
const checks=[];const check=async(name,fn)=>{await fn();checks.push(name);};
await check('AIV missing reference is not guessed; gauge negative values use worker datum',()=>{
 assert.equal(gaugeDatum({}).basis,null);assert.equal(gaugeDatum({pressure_basis:'gauge'}).available,false);
 const v={pressure_basis:'gauge',up_pa:-10000,down_pa:-20000};const incomplete=run('AIV',v);assert.equal(incomplete.values.p_up_abs_pa,null);assert.equal(incomplete.values.source_pwl_db,null);
 const complete={...v,reference_pa:101325};assert.equal(gaugeDatum(complete).available,true);const actual=run('AIV',complete);assert.equal(actual.values.p_up_abs_pa,91325);assert.equal(actual.values.p_down_abs_pa,81325);
 assert.equal(processNumericInvalid('AIV','up_pa','-10000',complete),false);assert.equal(processNumericInvalid('AIV','up_pa','-10000',{pressure_basis:'absolute'}),true);assert.equal(processNumericInvalid('AIV','gamma','1',{}),true);assert.equal(processNumericInvalid('AIV','reference_pa','0',{}),true);
});
await check('AIV source power separate from ideal nozzle and LOF; explicit sonic correction',()=>{
 const base={...profiles.AIV.reference,mass_kg_s:5,temperature_k:300,molar_mass_kg_kmol:28.97};
 const a=run('AIV',{...base,sonic_factor:'nonsonic'}),b=run('AIV',{...base,sonic_factor:'upper_estimate'});
 assert.equal(a.values.ideal_nozzle,b.values.ideal_nozzle);assert.equal(b.values.source_pwl_db-a.values.source_pwl_db,6);assert.equal(b.values.lof,null);assert.equal(run('AIV',profiles.AIV.reference).values.source_pwl_db,null);
});
await check('TRANS signed fast bound and zero change, no ramp or trace inference',()=>{
 const v={...profiles.TRANS.reference,event:'fast_bound',delta_velocity_m_s:1};const r=run('TRANS',v);
 assert.equal(r.values.joukowsky_dp_pa,-1000000);assert.equal(r.values.adjusted_lof,null);assert.equal(prescribedRamp(v),null);assert.equal(currentPressureTrace(r),null);
 assert.equal(run('TRANS',{...v,delta_velocity_m_s:-1}).values.joukowsky_dp_pa,1000000);
 assert.ok(run('TRANS',{...v,delta_velocity_m_s:0}).values.joukowsky_dp_pa===0);
 assert.equal(processNumericInvalid('TRANS','delta_velocity_m_s','-1',v),false);assert.equal(processNumericInvalid('TRANS','wave_speed_m_s','0',v),true);
});
await check('TRANS prescribed input-only ramp and bounded observation',()=>{
 assert.deepEqual(prescribedRamp(profiles.TRANS.reference),{x:[0,.05,1.6],y:[0,-1,-1]});
 assert.deepEqual(prescribedRamp({...profiles.TRANS.reference,duration_s:.025}),{x:[0,.025],y:[0,-.5]});assert.equal(prescribedRamp({...profiles.TRANS.reference,ramp_s:0}),null);
 assert.equal(prescribedRamp({...profiles.TRANS.reference,delta_velocity_m_s:undefined}),null);
});
await check('TRANS existing signed worker pressure trace and nonphysical limit retained',()=>{
 assert.throws(()=>run('TRANS',{...profiles.TRANS.reference,delta_velocity_m_s:1,initial_p_abs_pa:100000}),/nonphysical absolute pressure/);
 const r=run('TRANS',{...profiles.TRANS.reference,delta_velocity_m_s:1,initial_p_abs_pa:2500000});
 const s=currentPressureTrace(r);assert.deepEqual(s,{x:r.series[0].x,y:r.series[0].y});assert.ok(r.values.min_abs_pa>0);assert.equal(currentPressureTrace(null),null);
 assert.equal(currentPressureTrace({series:[{label:'different trace',x:[0,1],y:[0,1]}]}),null);assert.equal(currentPressureTrace({series:[{label:'Valve pressure change (Pa) vs time (s)',x:[0,1,0],y:[0,1,2]}]}),null);
 const coords=plotCoordinates({x:[0,1,2],y:[-Number.MAX_VALUE,0,Number.MAX_VALUE]});assert.ok(!/Infinity|NaN/.test(coords.points));assert.equal(coords.zeroY,76);assert.equal(plotCoordinates({x:[0,1],y:[0,0]}).zeroY,76);
});
await check('CAV pressure stations never substitute missing optional values, absolute common scale',()=>{
 const v={...profiles.CAV_FLASH.reference,p_local_abs_pa:'',valve_fl:''},s=pressureStations(v);
 assert.equal(s.rows.find(x=>x.key==='p_local_abs_pa').fraction,null);assert.equal(s.max,300000);assert.equal(s.rows[1].fraction,1/3);
 assert.equal(pressureStations({...v,p_down_abs_pa:-2}).rows[3].fraction,null);
 const r=run('CAV_FLASH',v);assert.equal(r.values.state,null);assert.equal(r.values.lof,null);assert.equal(r.values.fatigue_life,null);assert.equal(processNumericInvalid('CAV_FLASH','valve_fl','1.01',v),true);
});
await check('CAV distinguishes recovery, flash, at/above saturation using existing worker',()=>{
 const v=profiles.CAV_FLASH.reference;
 assert.equal(run('CAV_FLASH',v).values.state,'RECOVERY_CAVITATION_POSSIBLE');
 assert.equal(run('CAV_FLASH',{...v,p_local_abs_pa:100000}).values.state,'AT_SATURATION');
 assert.equal(run('CAV_FLASH',{...v,p_local_abs_pa:120000}).values.state,'ABOVE_SATURATION');
 const r=run('CAV_FLASH',{...v,p_down_abs_pa:90000,p_local_abs_pa:'',valve_fl:''});assert.equal(r.values.state,'FLASHING_POSSIBLE');assert.equal(r.values.lof,null);
});
await check('All three unchanged solver reference and canonical result contracts',async()=>{
 for(const m of ['AIV','TRANS','CAV_FLASH']){const v=structuredClone(profiles[m].reference),result=run(m,v),p=await withDigest(project(m,v,result,'Calculated'));assert.equal(p.input_sha256.length,64);assert.deepEqual(p.result,result);}
});
console.log(JSON.stringify({checks,passed:checks.length,engineering_qualified:false},null,2));
