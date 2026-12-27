import assert from 'node:assert/strict';
import {checkCalculationInputs} from '../src/engineering/calculationInputChecks.ts';
import {profiles} from '../src/engineering/profiles.ts';
import {fit} from '../src/engineering/fit.ts';
import {transient} from '../src/engineering/localEiScreening.ts';
import {eiFip} from '../src/engineering/eiFip.ts';
import {eiTw} from '../src/engineering/eiTw.ts';

let count=0;
function run(name,fn){fn();count++;console.log('PASS',name)}
function scan(method,values,effective=values){return checkCalculationInputs(method,profiles[method].fields,values,effective)}
const has=(xs,code,key)=>xs.some(x=>x.code===code&&(!key||x.key===key));
run('FIT blank required and flow alternative',()=>{const x=scan('FIT',{});assert.ok(has(x,'MISSING_REQUIRED','od_m'));assert.ok(has(x,'FIT_FLOW_ALTERNATIVE'));assert.ok(has(x,'FIT_SUPPORT_BASIS'))});
run('FIT entered zero is not missing',()=>{const x=scan('FIT',{phase:'liquid',density_kg_m3:1000,od_m:.1,wall_m:.005,velocity_m_s:0,support:'stiff'});assert.ok(!has(x,'FIT_FLOW_ALTERNATIVE'));assert.ok(!has(x,'MISSING_REQUIRED','velocity_m_s'))});
run('FIT incomplete phase inputs reported',()=>{const x=scan('FIT',{phase:'multiphase',gas_mass_kg_s:1});assert.ok(has(x,'MISSING_REQUIRED','gas_density_kg_m3'));assert.ok(has(x,'MISSING_REQUIRED','liquid_mass_kg_s'));assert.ok(has(x,'MISSING_REQUIRED','liquid_density_kg_m3'))});
run('FIT complete phase inputs do not require bulk flow',()=>{const v={phase:'multiphase',gas_mass_kg_s:1,gas_density_kg_m3:2,liquid_mass_kg_s:3,liquid_density_kg_m3:4};assert.ok(!has(scan('FIT',v),'FIT_FLOW_ALTERNATIVE'))});
run('FIT gas viscosity remains conditional warning',()=>assert.ok(has(scan('FIT',{phase:'gas'}),'FIT_GAS_VISCOSITY')));
run('FIT impossible pipe area reported',()=>assert.ok(has(scan('FIT',{od_m:.1,wall_m:.06}),'FIT_FLOW_AREA')));
run('adopted effective value satisfies required field',()=>{const v={phase:'liquid'};assert.ok(!has(scan('FIT',v,{...v,density_kg_m3:1000}),'MISSING_REQUIRED','density_kg_m3'))});
run('invalid number and selection reported',()=>{const x=scan('FIT',{od_m:'NaN',phase:'lava'});assert.ok(has(x,'NONFINITE_NUMBER','od_m'));assert.ok(has(x,'INVALID_CHOICE','phase'))});
run('gauge pressure requires explicit AIV reference',()=>assert.ok(has(scan('AIV',{pressure_basis:'gauge'}),'AIV_PRESSURE_DATUM')));
run('AIV source power records optional input gap',()=>assert.ok(has(scan('AIV',{pressure_basis:'absolute',up_pa:3,down_pa:1}),'AIV_SOURCE_INPUTS')));
run('stepped EI thermowell requires step length',()=>assert.ok(has(scan('TW_EI',{shape:'stepped'}),'TW_STEPPED_LENGTH')));
run('cavitation recovery is explicitly unassessed',()=>assert.ok(has(scan('CAV_FLASH',{}),'CAV_RECOVERY_FACTOR')));
run('FIT inconsistent flow requires basis by exact solver rule',()=>{const v={...profiles.FIT.reference,mass_flow_kg_s:999};assert.throws(()=>fit(v),/Select flow_basis/);assert.ok(has(scan('FIT',v),'FIT_FLOW_CONFLICT','flow_basis'))});
run('FIT matching SI flow does not claim a conflict',()=>{const v={...profiles.FIT.reference,od_m:.1,wall_m:.005,density_kg_m3:1000,velocity_m_s:2,mass_flow_kg_s:1000*Math.PI*.09**2/4*2};assert.doesNotThrow(()=>fit(v));assert.ok(!has(scan('FIT',v),'FIT_FLOW_CONFLICT'))});
run('FIT conflicting US quantities are assessed with actual unit conversion',()=>{const v={...profiles.FIT.reference,units:'US',od_m:4,wall_m:.25,density_kg_m3:62.4,velocity_m_s:3,mass_flow_kg_s:999};assert.throws(()=>fit(v),/Select flow_basis/);assert.ok(has(scan('FIT',v),'FIT_FLOW_CONFLICT'))});
run('FIT explicit multiphase balance is not misreported as a basis conflict',()=>{const v={...profiles.FIT.reference,phase:'multiphase',gas_mass_kg_s:1,gas_density_kg_m3:2,liquid_mass_kg_s:3,liquid_density_kg_m3:4,mass_flow_kg_s:999};assert.doesNotThrow(()=>fit(v));assert.ok(!has(scan('FIT',v),'FIT_FLOW_CONFLICT'))});
run('transient reflected trace needs explicitly stated initial absolute pressure',()=>{const v={...profiles.TRANS.reference};delete v.initial_p_abs_pa;assert.throws(()=>transient(v),/Initial absolute pressure/);assert.ok(has(scan('TRANS',v),'TRANS_INITIAL_PRESSURE','initial_p_abs_pa'))});
run('transient gauge datum requires reference and accepts explicit zero gauge pressure',()=>{const v={...profiles.TRANS.reference,pressure_basis:'gauge',initial_p_gauge_pa:0};delete v.initial_p_abs_pa;assert.ok(has(scan('TRANS',v),'TRANS_PRESSURE_REFERENCE','reference_pa'));v.reference_pa=101325;assert.ok(!has(scan('TRANS',v),'TRANS_INITIAL_PRESSURE'));assert.ok(!has(scan('TRANS',v),'TRANS_PRESSURE_REFERENCE'))});
run('EI FIP positive density follows the solver domain',()=>{const v={...profiles.FIP_EI.reference,density_kg_m3:-1};assert.throws(()=>eiFip(v),/density_kg_m3/);assert.ok(has(scan('FIP_EI',v),'FIP_POSITIVE_INPUT','density_kg_m3'));v.density_kg_m3=1;v.velocity_m_s=0;assert.doesNotThrow(()=>eiFip(v));assert.ok(!has(scan('FIP_EI',v),'FIP_NEGATIVE_VELOCITY'))});
run('EI thermowell straight profile requires equal explicitly declared diameters',()=>{const v={...profiles.TW_EI.reference,shape:'straight'};assert.throws(()=>eiTw(v),/Straight shape requires equal OD/);assert.ok(has(scan('TW_EI',v),'TW_STRAIGHT_DIAMETERS','tip_od_m'));v.tip_od_m=v.root_od_m;assert.ok(!has(scan('TW_EI',v),'TW_STRAIGHT_DIAMETERS'))});
run('both inputs are immutable',()=>{const a={phase:'gas',density_kg_m3:2},b={...a,od_m:1},old=JSON.stringify([a,b]);scan('FIT',a,b);assert.equal(JSON.stringify([a,b]),old)});
run('method and revision changes recompute',()=>{assert.ok(has(scan('FIT',{}),'FIT_FLOW_ALTERNATIVE'));assert.ok(!has(scan('AIV',{}),'FIT_FLOW_ALTERNATIVE'));assert.ok(!has(scan('FIT',{velocity_m_s:1}),'FIT_FLOW_ALTERNATIVE'))});
console.log(`PASS ${count} active calculation input checks`);
