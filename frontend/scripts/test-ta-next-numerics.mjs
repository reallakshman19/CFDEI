import assert from 'node:assert/strict';
import {methaneIdealGamma,reviewGamma,reviewMaterial,materialData,reviewValve,reviewMainLof} from '../src/engineering/sourcePropertyReview.ts';
import {checkCalculationInputs} from '../src/engineering/calculationInputChecks.ts';
import {profiles} from '../src/engineering/profiles.ts';
import {readProject,project,resultCsv} from '../src/engineering/project.ts';
import {cavFlash,sbc} from '../src/engineering/localEiScreening.ts';
const near=(x,y,t=1e-6)=>assert.ok(Math.abs(x-y)<=t*Math.max(1,Math.abs(y)),x+' vs '+y);
let n=0;function mark(x){n++;console.log('PASS '+x)}
// Independent tabulated Cp at 300/400/600 K, Gurvich et al 1989 values carried
// on NIST methane WebBook. Compare the Shomate fit, not its own coefficients.
for(const [T,Cp] of [[300,35.76],[400,40.63],[600,52.74]]){const g=methaneIdealGamma(T);near(g.cp,Cp,.01);near(g.gamma,Cp/(Cp-8.31446261815324),.003);}
assert.throws(()=>methaneIdealGamma(297));assert.throws(()=>methaneIdealGamma(1301));assert.throws(()=>reviewGamma({temperature_k:300,molar_mass_kg_kmol:28}));mark('NIST independent tabulation, ideal-gas ratio and domain falsifiers');
const gamma=reviewGamma({temperature_k:300,molar_mass_kg_kmol:16.04,gamma:1.2});near(gamma.applied.gamma,35.76/(35.76-8.31446261815324),.001);assert.equal(gamma.manual.gamma,1.2);
for(const method of ['TW','TW_EI','SBC']){const m=reviewMaterial(method,{},20);assert.equal(m.applied.young_pa,200e9);assert.equal(m.applied[method==='SBC'?'density_kg_m3':'solid_density'],8000);assert.throws(()=>reviewMaterial(method,{},100));}
assert.notEqual(materialData('FIT',20).source.id,materialData('TW',20).source.id);mark('product-specific physical material facts, no hot-temperature extrapolation');
const cav={p_up_abs_pa:5e5,p_down_abs_pa:150000,p_vapor_pa:12350,p_local_abs_pa:10000,pressure_uncertainty_pa:15000,valve_fl:.75};
const val=reviewValve(cav,'Owner-declared test trim, sheet 1 revision A');assert.equal(val.applied.valve_fl,.75);assert.throws(()=>reviewValve({...cav,valve_fl:1.1},'Owner source witness'));assert.throws(()=>reviewValve(cav,''));
const rr=cavFlash(cav);near(rr.values.delta_pa,.75**2*(5e5-.96*12350));assert.equal(rr.values.down_minus_vapor_pa,137650);assert.equal(rr.values.local_minus_vapor_pa,-2350);assert.equal(rr.values.lof,null);
const stress={geometry_score:.5,location_score:.8,main_lof:.42,od_m:.06033,id_m:.04925,length_m:.45,young_pa:2e11,density_kg_m3:7850,tip_mass_kg:2.5,tip_force_n:50};
const out=sbc(stress),I=Math.PI*(stress.od_m**4-stress.id_m**4)/64,A=Math.PI*(stress.od_m**2-stress.id_m**2)/4;near(out.values.first_rayleigh_hz,Math.sqrt(3*stress.young_pa*I/stress.length_m**3/(stress.tip_mass_kg+33/140*stress.density_kg_m3*A*stress.length_m))/(2*Math.PI),1e-12);near(out.values.tip_displacement_m,stress.tip_force_n*stress.length_m**3/(3*stress.young_pa*I),1e-12);assert.equal(out.values.lof,.5);
const chk=(method,v)=>checkCalculationInputs(method,profiles[method].fields,v,v);
assert.ok(chk('CAV_FLASH',{...cav,p_up_abs_pa:5,p_down_abs_pa:1.5,p_vapor_pa:.1235}).some(i=>i.code==='UNIT_SCALE_REVIEW'));
assert.ok(chk('SBC',{}).some(i=>i.code==='SBC_SELECT_SCOPE'));assert.ok(chk('SBC',{...stress,tip_force_n:''}).some(i=>i.code==='SBC_PARTIAL_GROUP'));assert.ok(chk('SBC',{...stress,od_m:60.33,length_m:450}).some(i=>i.code==='UNIT_SCALE_REVIEW'));assert.equal(chk('SBC',{geometry_score:.5,location_score:.8,main_lof:.42}).filter(x=>x.code==='SBC_PARTIAL_GROUP').length,0);mark('CAV/SBC independent numerics, warning-only scale, blank and partial checks');
const fit=reviewMainLof({}, {caseId:'CASE-independent',lof:.425,inputs:{od_m:.27305},basis:'Declared reviewed same main line'});assert.equal(fit.applied.main_lof,.425);assert.throws(()=>reviewMainLof({}, {caseId:'',lof:.425,inputs:{},basis:'missing'}));
const p={...project('AIV',{gamma:1.2},null,'manual retained'),source_property_evidence:[gamma],effective_inputs:{gamma:gamma.applied.gamma}};const reopened=readProject(JSON.stringify(p));assert.equal(reopened.inputs.gamma,1.2);assert.ok(reopened.inputOrigin.includes('historical'));assert.ok(resultCsv(p).includes('source_property_evidence'));mark('source receipt export, prior manual restoration and explicit FIT score witness');
console.log(JSON.stringify({checks:n,engineeringQualified:false}));
