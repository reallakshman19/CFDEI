import assert from 'node:assert/strict';
import {checkCalculationInputs} from '../src/engineering/calculationInputChecks.ts';
import {profiles} from '../src/engineering/profiles.ts';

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
run('both inputs are immutable',()=>{const a={phase:'gas',density_kg_m3:2},b={...a,od_m:1},old=JSON.stringify([a,b]);scan('FIT',a,b);assert.equal(JSON.stringify([a,b]),old)});
run('method and revision changes recompute',()=>{assert.ok(has(scan('FIT',{}),'FIT_FLOW_ALTERNATIVE'));assert.ok(!has(scan('AIV',{}),'FIT_FLOW_ALTERNATIVE'));assert.ok(!has(scan('FIT',{velocity_m_s:1}),'FIT_FLOW_ALTERNATIVE'))});
console.log(`PASS ${count} active calculation input checks`);
