import assert from "node:assert/strict";
import {physicalCavitation} from "../src/engineering/cavitationDisposition.ts";
import {canonicalValue,displayValue,inputDisplayUnit,fieldRequirement,frequencyBasis,namedErrorField,engineeringResultValue} from "../src/engineering/workbenchPresentation.ts";
import {profiles} from "../src/engineering/profiles.ts";
import {run} from "../src/engineering/runner.ts";
const cases=[
 ["TW","young_pa","200.5",200.5e9],["FIT","od_m","168.3",.1683],["FIT","wall_m","7.11",.00711],
 ["TW","length_m","200",.2],["AIV","up_pa","1.25",1.25e6],["TRANS","initial_p_abs_pa","2.6",2.6e6],
 ["SBC","length_m","2e2",.2],["SBC","young_pa","2.05e2",205e9]
];
for(const [m,k,text,expected] of cases){
 const u=inputDisplayUnit(m,k,{units:"SI"});
 assert.ok(u);const raw=canonicalValue(text,u);assert.equal(Number(raw),expected);
 assert.equal(Number(displayValue(raw,u)),Number(text));
}
assert.equal(inputDisplayUnit("FIT","od_m",{units:"US"}),undefined);
const giga=inputDisplayUnit("TW","young_pa",{});
for(const t of ["0x10","Infinity","NaN","1e308","1e","--1"])assert.ok(!Number.isFinite(Number(canonicalValue(t,giga))),t);
assert.equal(canonicalValue("",giga),"");
let v={...profiles.TW.reference,tip_force_n:-15},r=run("TW",v);
let converted={...v,young_pa:canonicalValue("200",giga),length_m:canonicalValue("200",inputDisplayUnit("TW","length_m",v))};
assert.deepEqual(run("TW",converted),r);
assert.equal(frequencyBasis("TW","fundamental_hz"),"Structural bending frequency");
assert.equal(frequencyBasis("FIP","fundamental_hz"),"Acoustic eigenfrequency");
assert.match(engineeringResultValue("tip_deflection_m",r.values.tip_deflection_m),/^-0\.02567274.* mm$/);
const field=(m,k)=>profiles[m].fields.find(f=>f.key===k);
assert.equal(fieldRequirement("FIT",field("FIT","density_kg_m3"),{phase:"liquid"}).kind,"Required");
assert.equal(fieldRequirement("FIT",field("FIT","density_kg_m3"),{phase:"multiphase",gas_mass_kg_s:1}).kind,"Optional");
assert.equal(fieldRequirement("FIT",field("FIT","gas_density_kg_m3"),{phase:"multiphase",gas_mass_kg_s:1}).kind,"Required");
assert.equal(fieldRequirement("FIT",field("FIT","viscosity_pa_s"),{phase:"gas"}).kind,"Conditional");
assert.equal(namedErrorField("Supply mass flow or velocity",profiles.FIT.fields),"velocity_m_s");
assert.equal(namedErrorField("Wall leaves no internal flow area",profiles.FIT.fields),"wall_m");
// Preserve the R02 validator and route its cross-field error to the first
// appropriate pressure input, without misidentifying another mechanism.
let cavError;try{physicalCavitation(50000,40000,100000,undefined,undefined,null);}catch(e){cavError=e.message;}
assert.match(cavError,/^Require consistent absolute pressures: liquid upstream above Pv/);
assert.equal(namedErrorField(cavError,profiles.CAV_FLASH.fields),"p_up_abs_pa");
assert.equal(namedErrorField(cavError,profiles.FIT.fields),undefined);
assert.equal(namedErrorField("Require liquid upstream",profiles.CAV_FLASH.fields),"p_up_abs_pa");
console.log(JSON.stringify({conversionCases:cases.length,invalidConversions:6,blankPreserved:true,fitUsUnchanged:true,numericParity:true,quantityTypes:true,conditionalRules:true}));
