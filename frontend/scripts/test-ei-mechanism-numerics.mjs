import assert from "node:assert/strict";
import {run} from "../src/engineering/runner.ts";
import {supportSpan} from "../src/engineering/fit.ts";
import {comparison,benchmarkComparisons,benchmarkInputs} from "../src/engineering/benchmarks.ts";
import {mechanisms,mechanismCases} from "../src/engineering/mechanisms.ts";

const limits=[3.93284,5.76744,7.62762],restraints=["stiff","medium_stiff","medium","flexible"];
for(const [i,limit] of limits.entries()){
  for(const offset of [-.001,0,.001])
    assert.equal(supportSpan(100,limit+offset),restraints[i+(offset>0?1:0)]);
}
const partial=run("FIT",{od_m:.1,wall_m:.005,density_kg_m3:18,velocity_m_s:2,phase:"gas"});
assert.equal(partial.values.rho_v2_pa,72);
assert.equal(partial.values.standard_lof,null);
assert.equal(comparison(0,.001,{absolute:.002}).relativeError,null);
assert.equal(comparison(null,null).verdict,"Pass");
assert.equal(comparison([0,2],3).verdict,"Outside range");
const absolute={up_pa:300000,down_pa:165000,pressure_basis:"absolute",gamma:1.4};
const gauge={...absolute,up_pa:198675,down_pa:63675,pressure_basis:"gauge",reference_pa:101325};
assert.deepEqual(run("AIV",absolute).values,run("AIV",gauge).values);
assert.equal(run("AIV",{...gauge,reference_pa:undefined}).values.pressure_ratio,null);
const referenceOnly=[],runnable=[];
let fixtures=0;
for(const m of mechanisms){
  const cases=mechanismCases(m);
  if(!m.methods.length){assert.equal(cases.length,0);referenceOnly.push(m.id);continue;}
  if(m.prototype){assert.ok(cases.length>=3);assert.ok(cases.every(b=>run(b.method,b.inputs).values.lof===null));}else assert.ok(cases.some(c=>c.edition?.includes("2008")),m.id+" EI cases");
  runnable.push(m.id);
  for(const b of cases){
    const rows=benchmarkComparisons(b,run(b.method,benchmarkInputs(b)).values);
    const failures=rows.filter(r=>!["Pass","Diagnostic"].includes(r.verdict));
    assert.deepEqual(failures,[],b.id);
    fixtures++;
  }
}
assert.deepEqual(referenceOnly,[]);
console.log(JSON.stringify({runnable,referenceOnly,fixtures,boundaryChecks:9}));
