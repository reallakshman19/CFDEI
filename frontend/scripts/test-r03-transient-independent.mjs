import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {run} from '../src/engineering/runner.ts';
import {exampleTransient,prepareReach,makeReachReceipt,currentReceipt,transCsv,readTransient} from '../src/workspace/transientReach.ts';
import {transRows} from '../src/workspace/graphResultAdapters.ts';
import {receipt} from '../src/engineering/plantBatch.ts';
import {validTransientResult} from '../src/engineering/localEiScreening.ts';
const seed=JSON.parse(readFileSync(new URL('../tests/fixtures/g0/independent_reference_seeds.json',import.meta.url),'utf8'));
const refs=seed.benchmarks, get=id=>refs.find(x=>x.id===id);
const f=get('B-TRANS-01'),v=get('B-TRANS-02'),i=v.inputs;
const basis={phase:'liquid',pressure_basis:'absolute',temperature_k:300,phase_property_basis:'SYNTHETIC sealed pressure-domain control only',pressure_uncertainty_pa:0,p_vapor_pa:i.illustrative_Pv_abs_pa};
const values={...basis,event:'reservoir_ramp',density_kg_m3:i.rho_kg_m3,wave_speed_m_s:i.a_m_s,reach_m:i.L_m,delta_velocity_m_s:i.delta_velocity_m_s,ramp_s:i.ramp_s,duration_s:.3,initial_p_abs_pa:i.initial_abs_pa,pipe_id_m:.1};
const check=[],test=async(n,cb)=>{await cb();check.push(n)},near=(a,b,t=1e-9)=>assert.ok(typeof a==='number'&&Math.abs(a-b)<=t*Math.max(1,Math.abs(b)),a+' != '+b);
const calculate=(p={})=>run('TRANS',{...values,...p}), disposition=(p={})=>calculate(p).values.phase_disposition;
await test('Frozen B-TRANS-01 arithmetic and travel; no inferred load/LOF',()=>{const r=calculate({delta_velocity_m_s:f.inputs.delta_velocity_m_s,initial_p_abs_pa:2e6});near(r.values.joukowsky_dp_pa,f.expected.delta_pressure_pa);near(r.values.round_trip_s,f.expected.round_trip_s);assert.equal(r.values.phase_disposition,'WITHIN_DECLARED_LIQUID_PHASE_BOUND');assert.equal(r.values.dynamic_load_adoption,'NOT_AUTHORIZED');assert.equal(r.values.adjusted_lof,null);});
await test('B-TRANS-02 below vapor despite positive absolute pressure; exact un-clipped min and first crossing',()=>{
 const r=calculate();near(r.values.min_abs_pa,v.expected.linear_reflected_min_pa);near(r.values.joukowsky_dp_pa,v.expected.linear_amplitude_pa);assert.equal(r.values.phase_disposition,'DOMAIN_INVALID');near(r.values.first_vapor_crossing_s,.2+(.09e6+.08e6)/(.18e6)*.01);assert.equal(r.values.fast_force_n,null);assert.equal(r.values.adjusted_lof,null);assert.equal(r.values.dynamic_load_adoption,'NOT_AUTHORIZED');near(r.values.diagnostic_fast_force_n,v.expected.linear_amplitude_pa*Math.PI*.1**2/4);
});
await test('Equality and uncertainty below/at/above boundary; no false acceptance',()=>{
 const p={delta_velocity_m_s:-.08,initial_p_abs_pa:100000};assert.equal(disposition(p),'REVIEW_REQUIRED');assert.equal(calculate(p).values.fast_force_n,null);
 assert.equal(disposition({...p,delta_velocity_m_s:-.079,pressure_uncertainty_pa:1000}),'REVIEW_REQUIRED');
 assert.equal(disposition({...p,delta_velocity_m_s:-.079,pressure_uncertainty_pa:999}),'WITHIN_DECLARED_LIQUID_PHASE_BOUND');
 assert.equal(disposition({...p,delta_velocity_m_s:-.080001,pressure_uncertainty_pa:1000}),'DOMAIN_INVALID');
});
await test('Absent vapor, uncertainty, datum or property evidence remains diagnostic only',()=>{
 const p={initial_p_abs_pa:1e6};
 for(const k of ['p_vapor_pa','pressure_uncertainty_pa','pressure_basis','phase','temperature_k','phase_property_basis']){
  const r=calculate({...p,[k]:undefined});assert.equal(r.values.phase_disposition,'DIAGNOSTIC_ONLY',k);assert.equal(r.values.fast_force_n,null,k);assert.equal(r.values.adjusted_lof,null,k);}
});
await test('Explicit gauge pressure equivalence, mixed datum refusal and missing reference',()=>{
 const g=calculate({pressure_basis:'gauge',initial_p_abs_pa:undefined,initial_p_gauge_pa:0,reference_pa:100000});assert.equal(g.values.phase_disposition,'DOMAIN_INVALID');near(g.values.min_abs_pa,10000);near(g.values.first_vapor_crossing_s,calculate().values.first_vapor_crossing_s);
 assert.throws(()=>calculate({pressure_basis:'gauge',initial_p_gauge_pa:0,reference_pa:100000}),/Mixed/);
 assert.throws(()=>calculate({pressure_basis:'gauge',initial_p_abs_pa:undefined,initial_p_gauge_pa:0}),/reference required/);
 assert.throws(()=>calculate({pressure_basis:'absolute',reference_pa:100000}),/explicit gauge datum/);
});
await test('Initial saturation before event, opening sign, quarter-ramp end, fast bound and incompatible phases',()=>{
 const r=calculate({initial_p_abs_pa:19999,duration_s:.005});assert.equal(r.values.phase_disposition,'DOMAIN_INVALID');near(r.values.first_vapor_crossing_s,0);
 const o=calculate({delta_velocity_m_s:.09});assert.equal(o.values.phase_disposition,'DOMAIN_INVALID');near(o.values.first_vapor_crossing_s,.01*8/9);
 const f=calculate({event:'fast_bound',delta_velocity_m_s:.09});assert.equal(f.values.phase_disposition,'DOMAIN_INVALID');assert.equal(f.values.series,undefined);assert.equal(f.values.first_vapor_crossing_s,null);
 assert.equal(disposition({phase:'multiphase',initial_p_abs_pa:1e6}),'DOMAIN_INVALID');assert.equal(disposition({phase:'gas',initial_p_abs_pa:1e6}),'DIAGNOSTIC_ONLY');
 const short=calculate({duration_s:.205});near(short.values.min_abs_pa,100000);assert.equal(short.values.first_vapor_crossing_s,null); // reaching zero pressure change, no premature crossing
});
await test('Graph reach, receipt integrity, CSV and result register share domain disposition and reject stale tampering',async()=>{
 const d=exampleTransient('R03-test');d.graph.edges.find(e=>e.id==='U1').lengthM=70;d.settings={...d.settings,confirmed:true,delta:'-.09',ramp:'.01',duration:'.3',initialP:'100000',vaporP:'20000',pressureUncertainty:'0'};
 const r=prepareReach(d,'reservoir_ramp');assert.equal(r.lengthM,100);const worker=run('TRANS',r.values);const got=await makeReachReceipt(d,r,worker);assert.ok(currentReceipt(d,got));assert.equal(got.result.values.phase_disposition,'DOMAIN_INVALID');assert.match(transCsv(got),/"phase_disposition","DOMAIN_INVALID"/);assert.equal(transRows(d,'reservoir_ramp',got,true,false,true,'').rows[0].status,'INVALID');
 const altered={...got,result:{...got.result,values:{...got.result.values,fast_force_n:1}}};assert.ok(!currentReceipt(d,altered));await assert.rejects(()=>makeReachReceipt(d,r,altered.result),/current\/bounded/);
 assert.equal(receipt({method:'TRANS'},worker).status,'INVALID');assert.equal(receipt({method:'TRANS'},calculate({p_vapor_pa:undefined})).status,'PARTIAL');
 assert.equal(validTransientResult(r.values,{values:{...worker.values,phase_disposition:undefined},warnings:worker.warnings}),false);
 const old=structuredClone(d);for(const k of ['pressureDatum','gaugeReference','vaporP','pressureUncertainty','phaseTemperature','temperatureBasis'])delete old.settings[k];assert.equal(readTransient(old).settings.vaporP,'');assert.equal(run('TRANS',prepareReach(readTransient(old),'reservoir_ramp').values).values.phase_disposition,'DIAGNOSTIC_ONLY');
});
console.log(JSON.stringify({checks:check,passed:check.length,seedIds:[f.id,v.id],expected:{fastPa:f.expected.delta_pressure_pa,minAbsPa:v.expected.linear_reflected_min_pa,crossingS:.2+.01*17/18},adverse:calculate().values,engineeringQualified:false},null,2));
