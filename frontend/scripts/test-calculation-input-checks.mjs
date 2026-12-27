import assert from 'node:assert/strict';
import {checkCalculationInputs} from '../src/engineering/calculationInputChecks.ts';
import {profiles} from '../src/engineering/profiles.ts';
import {fit} from '../src/engineering/fit.ts';
import {aiv,cavFlash,sbc,transient} from '../src/engineering/localEiScreening.ts';
import {eiFip} from '../src/engineering/eiFip.ts';
import {eiTw} from '../src/engineering/eiTw.ts';
import {acoustic} from '../src/engineering/acoustic.ts';
import {beam} from '../src/engineering/beam.ts';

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
run('invalid dimensions and material domains are warned across nine scalar methods',()=>{
 const witnesses=[['FIT','od_m'],['FIP','length_m'],['FIP_EI','density_kg_m3'],['AIV','temperature_k'],['TW','root_od_m'],['TW_EI','length_m'],['SBC','young_pa'],['TRANS','density_kg_m3'],['CAV_FLASH','p_up_abs_pa']];
 for(const [method,key] of witnesses){const v={...profiles[method].reference,[key]:-5};assert.ok(scan(method,v).some(i=>i.key===key&&/DOMAIN_|FIP_POSITIVE_INPUT/.test(i.code)),`${method}/${key}`)}
});
run('strictly positive and nonnegative domains distinguish entered zero',()=>{
 for(const [method,key] of [['FIT','wall_m'],['FIP','sound_m_s'],['TW','young_pa'],['TW_EI','viscosity_pa_s'],['TRANS','wave_speed_m_s'],['CAV_FLASH','p_vapor_pa']])assert.ok(has(scan(method,{...profiles[method].reference,[key]:0}),'DOMAIN_POSITIVE',key),`${method}/${key}`);
 for(const [method,key] of [['FIT','velocity_m_s'],['TW','bore_m'],['TW','sensor_mass_kg_m'],['SBC','tip_mass_kg'],['CAV_FLASH','p_down_abs_pa']])assert.ok(!has(scan(method,{...profiles[method].reference,[key]:0}),'DOMAIN_NONNEGATIVE',key),`${method}/${key}`);
});
run('signed fields and legitimate negative gauge pressures remain valid',()=>{
 assert.ok(!scan('TRANS',{...profiles.TRANS.reference,delta_velocity_m_s:-2}).some(i=>i.key==='delta_velocity_m_s'&&i.code.startsWith('DOMAIN_')));
 assert.ok(!scan('SBC',{...profiles.SBC.reference,tip_force_n:-100}).some(i=>i.key==='tip_force_n'&&i.code.startsWith('DOMAIN_')));
 const gauge={...profiles.AIV.reference,pressure_basis:'gauge',reference_pa:101325,up_pa:-1000,down_pa:-2000};
 assert.ok(!scan('AIV',gauge).some(i=>i.code==='DOMAIN_ABSOLUTE_PRESSURE'));gauge.down_pa=-102000;assert.ok(has(scan('AIV',gauge),'DOMAIN_ABSOLUTE_PRESSURE','down_pa'));
});
run('thermowell cross-field boundaries match physical section constraints',()=>{
 for(const method of ['TW','TW_EI']){const v={...profiles[method].reference,bore_m:.03};assert.ok(has(scan(method,v),'DOMAIN_SHANK_BORE'));v.bore_m=0;v.tip_od_m=v.root_od_m*2;assert.ok(has(scan(method,v),'DOMAIN_SHANK_TAPER'));v.tip_od_m=v.root_od_m;v.reduced_length_m=v.length_m;v[method==='TW'?'geometry':'shape']='stepped';assert.ok(has(scan(method,v),'DOMAIN_STEP_LENGTH'))}
});
run('FIP and TW iteration bounds, cavitation FL and SBC bore are checked',()=>{
 assert.ok(has(scan('FIP',{...profiles.FIP.reference,modes:13}),'DOMAIN_INTEGER','modes'));assert.ok(has(scan('TW',{...profiles.TW.reference,elements:1}),'DOMAIN_INTEGER','elements'));
 assert.ok(has(scan('CAV_FLASH',{...profiles.CAV_FLASH.reference,valve_fl:1.01}),'DOMAIN_VALVE_FL','valve_fl'));assert.ok(has(scan('SBC',{...profiles.SBC.reference,id_m:.02}),'DOMAIN_BORE','id_m'));
});
run('missing and nonfinite inputs do not receive a misleading numeric-domain warning',()=>{const v={...profiles.FIT.reference,od_m:'NaN',wall_m:''};const x=scan('FIT',v);assert.ok(has(x,'NONFINITE_NUMBER','od_m'));assert.ok(!x.some(i=>['od_m','wall_m'].includes(i.key)&&i.code.startsWith('DOMAIN_')))});
run('adopted domain values are checked without changing the source values',()=>{const values={...profiles.FIP.reference},effective={...values,density_kg_m3:-1},before=JSON.stringify([values,effective]);assert.ok(has(scan('FIP',values,effective),'DOMAIN_POSITIVE','density_kg_m3'));assert.equal(JSON.stringify([values,effective]),before)});
run('new warnings agree with existing solver rejection on sampled fields',()=>{
 for(const [method,key,solver] of [['FIP','density_kg_m3',acoustic],['TW','root_od_m',beam],['TW_EI','length_m',eiTw],['TRANS','density_kg_m3',transient],['CAV_FLASH','p_up_abs_pa',cavFlash]]){
  const v={...profiles[method].reference,[key]:-1};assert.throws(()=>solver(v),undefined,method);assert.ok(has(scan(method,v),'DOMAIN_POSITIVE',key),method);
 }
 const a={...profiles.AIV.reference,pressure_basis:'gauge',reference_pa:101325,up_pa:-102000,down_pa:-103000};assert.throws(()=>aiv(a));assert.ok(has(scan('AIV',a),'DOMAIN_ABSOLUTE_PRESSURE','up_pa'));
 const v={...profiles.SBC.reference,tip_mass_kg:-1};assert.match(sbc(v).warnings.join(' '),/tip_mass_kg/);assert.ok(has(scan('SBC',v),'DOMAIN_NONNEGATIVE','tip_mass_kg'));
});
run('cavitation pressure order and vapor boundaries match the physical solver',()=>{
 const base=profiles.CAV_FLASH.reference;
 for(const [patch,code] of [[{p_up_abs_pa:100000},'DOMAIN_UPSTREAM_VAPOR'],[{p_down_abs_pa:400000},'DOMAIN_PRESSURE_ORDER'],[{p_local_abs_pa:250000},'DOMAIN_LOCAL_PRESSURE']]){
  const v={...base,...patch};assert.throws(()=>cavFlash(v));assert.ok(has(scan('CAV_FLASH',v),code));
 }
});
run('conversion-aware labels do not claim a different input unit',()=>{const issue=scan('TW',{...profiles.TW.reference,root_od_m:0}).find(i=>i.code==='DOMAIN_POSITIVE'&&i.key==='root_od_m');assert.ok(issue);assert.ok(!issue.message.includes('(m)'))});
console.log(`PASS ${count} active calculation input checks`);
