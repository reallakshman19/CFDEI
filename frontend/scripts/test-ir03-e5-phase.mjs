import assert from 'node:assert/strict';import {lastLiftCycle,lastLiftPeakPhase,refinedLiftPeakCycles} from '../src/engineering/dfgObservations.ts';
const receipts=[];for(const offset of [.004,.007]){const t=Array.from({length:501},(_,i)=>25+i*.01),theta=t.map(v=>6*Math.PI*(v-offset)),lift=theta.map(x=>Math.cos(x)),drag=theta.map(x=>3.23-.13*(1-Math.cos(2*x))),p=theta.map(x=>2.48+Math.sin(x));const raw=lastLiftCycle(t,lift,drag,p),rawP=lastLiftPeakPhase(t,lift,p),c=refinedLiftPeakCycles(t,lift,drag,p);assert.ok(c&&raw&&rawP);const result={offset,legacySt:.1/raw.period,legacyPressure:rawP.pressure,refinedSt:.1/c[1].period_s,refinedPressure:c[1].pressure_half_pa,cycles:c};assert.ok(Math.abs(result.refinedSt-.3)<3e-5&&Math.abs(result.refinedPressure-2.48)<.001);receipts.push(result);}
assert.ok(receipts[0].legacySt<.295);assert.ok(receipts[1].legacyPressure>2.50);console.log(JSON.stringify(receipts,null,2));
import {benchmarks} from '../src/engineering/benchmarks.ts';import series from '../qualification/ir03-e/series.json' with {type:'json'};
assert.equal(series.schema,'CFDEI-convergence-registry/1');assert.equal(benchmarks.length,114);assert.equal(series.groups.length,9);
for(const g of series.groups)for(const row of g.rows){const b=benchmarks.find(b=>b.id===row.id);assert.ok(b&&b.method===g.method,`${row.id}: missing exact method benchmark`);if(!row.receipt_sha256){assert.deepEqual(row.actual,{});assert.equal(row.status,'NOT_RUN_OR_PENDING');}else assert.match(row.receipt_sha256,/^[a-f0-9]{64}$/);}

// Complete actual archived matrix; all cases must remain truthful about source bounds.
for(const g of series.groups.filter(g=>g.method==='DFG2D')){
 assert.equal(g.rows.length,9);for(const row of g.rows){assert.ok(row.receipt_sha256&&row.history.actual_end_s>=row.history.requested_end_s-1e-8);assert.equal(row.status,'REFERENCE_DISCREPANCY');assert.ok(Object.entries(g.metrics).some(([k,m])=>m.range&&typeof row.actual[k]==='number'&&(row.actual[k]<m.range[0]||row.actual[k]>m.range[1])));assert.ok(row.actual.mass_residual<=.005);}
}

// Archived Re100 raw legacy and raw same-peak clocks are not interchangeable.
const re100=series.groups.find(g=>g.id==='DFG-100');for(const r of re100.rows){const c=r.refined_cycles[1],b=r.clockBasis;assert.ok(!('rawClock' in r));assert.equal(b.samePeakRawStrouhal,.1/c.raw_period_s);assert.equal(b.samePeakRawPressurePa,c.raw_pressure_half_pa);assert.equal(b.refinedPeakStrouhal,r.actual.strouhal);assert.equal(b.refinedPeakPressurePa,r.actual.pressure);}
const inRange=v=>v>=.295&&v<=.305;const first=re100.rows[0].clockBasis,third=re100.rows[2].clockBasis;assert.ok(inRange(first.legacyMinToMinStrouhal)&&!inRange(first.samePeakRawStrouhal)&&!inRange(first.refinedPeakStrouhal));assert.ok(!inRange(third.legacyMinToMinStrouhal)&&inRange(third.samePeakRawStrouhal)&&!inRange(third.refinedPeakStrouhal));
