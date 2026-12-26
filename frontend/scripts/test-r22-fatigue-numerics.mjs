import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {rainflow,stressDiagnostic,fatigueBenchmark,cycleBenchmark,stressDiagnosticReceipt} from "../src/engineering/fatigue/stressDiagnostic.ts";
const bytes=readFileSync(new URL("../tests/fixtures/r22/fatigue-reference.json",import.meta.url));assert.equal(createHash("sha256").update(bytes).digest("hex"),"2e13e8c36f1393847e4a70c7c5254ecc17f3f06ffc067296e94b43219d726f79");const f=JSON.parse(bytes),x=fatigueBenchmark(),r=stressDiagnostic(x),checks=[];
assert.equal(r.syntheticOrDeclaredDamage,f.source.expected.synthetic_damage);assert.deepEqual(r.rows.map(b=>b.damage),[.1,.025]);assert.equal(stressDiagnostic({...x,blockRepetitions:2}).syntheticOrDeclaredDamage,.25);checks.push("B-FAT-01 exact independent Miner sum, duty multiplier");
for(const c of f.cycleControls)assert.deepEqual(rainflow(c.history).map(r=>({range:r.rangeMPa,count:r.count})),c.expected);assert.deepEqual(rainflow([2,2,2]),[]);assert.deepEqual(rainflow([-100,100]).map(r=>[r.fromMPa,r.toMPa,r.meanMPa,r.rangeMPa,r.count]),[[-100,100,0,200,.5]]);checks.push("Exact nested ranges, signed reversals, plateaus, open endpoints and constant trace controls");
const h=stressDiagnostic(cycleBenchmark());assert.equal(h.cycles.length,3);assert.equal(h.syntheticOrDeclaredDamage,1.5e-6);checks.push("Signed history rainflow aggregation to declared curve and Miner arithmetic");
const interp=stressDiagnostic({...x,bins:[{rangeMPa:Math.sqrt(5000),cycles:1000}]});assert.ok(Math.abs(interp.rows[0].allowableCycles-Math.sqrt(2e12))<1e-8);checks.push("Log-log interpolation only inside declared curve domain");
for(const patch of [{stressBasis:""},{stressUnit:"Pa"},{site:""},{signConvention:""},{dutyBasis:""},{blockRepetitions:0},{curve:{...x.curve,stressBasis:"notch"}},{curve:{...x.curve,reviewed:false}},{curve:{...x.curve,meanStressBasis:""}},{curve:{...x.curve,kind:"reviewed-supplied"}},{bins:[{rangeMPa:110,cycles:10}]},{bins:[{rangeMPa:10,cycles:10}]},{bins:[{rangeMPa:100,cycles:-1}]},{history:[{timeS:0,stressMPa:0},{timeS:1,stressMPa:3}]}])assert.throws(()=>stressDiagnostic({...x,...patch}));assert.throws(()=>stressDiagnostic({...cycleBenchmark(),history:[{timeS:0,stressMPa:0},{timeS:0,stressMPa:3}]}));checks.push("Missing/mismatched basis, calibration units, unreviewed curve/duty, range extrapolation, incompatible input and timestamp refusals");
// Independent logarithmic midpoint: ranges 10^-200 and 10^200, N=10^8
// and 10^4, hence N(1)=10^6, D=1000/10^6=0.001.
const huge=stressDiagnostic({...x,curve:{...x.curve,points:[{rangeMPa:1e-200,allowableCycles:1e8},{rangeMPa:1e200,allowableCycles:1e4}]},bins:[{rangeMPa:1,cycles:1000}]});
assert.ok(Math.abs(huge.rows[0].allowableCycles/1e6-1)<1e-12);
assert.ok(Math.abs(huge.syntheticOrDeclaredDamage-.001)<1e-15);
assert.throws(()=>stressDiagnostic({...x,blockRepetitions:1e-200,bins:[{rangeMPa:100,cycles:1e-200}]}),/outside numerical domain/);
assert.throws(()=>stressDiagnostic({...x,curve:{...x.curve,points:[{rangeMPa:50,allowableCycles:1e300},{rangeMPa:100,allowableCycles:1e300}]},bins:[{rangeMPa:100,cycles:1e-200}]}),/outside numerical domain/);
checks.push("Independent logarithmic midpoint over 400 decades; reject positive duty or damage underflow");
const rec=await stressDiagnosticReceipt(JSON.stringify(x));assert.equal(rec.inputSha256,createHash("sha256").update(rec.canonicalInput).digest("hex"));assert.equal(rec.result.engineeringQualified,false);checks.push("Exact current input receipt, no engineering life verdict");
console.log(JSON.stringify({passed:checks.length,checks,damage:r.syntheticOrDeclaredDamage,cycles:h.cycles,historyDamage:h.syntheticOrDeclaredDamage},null,2));
