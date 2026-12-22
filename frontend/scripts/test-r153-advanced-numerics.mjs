import assert from 'node:assert/strict';
import {diagnosticPlan,diagnosticNumericInvalid,meshProbe,rasterIndex,fieldRange} from '../src/workspace/diagnosticVisual.ts';
import {profiles} from '../src/engineering/profiles.ts';
import {run} from '../src/engineering/runner.ts';
import {meshCsv,project,withDigest} from '../src/engineering/project.ts';
const checks=[];const check=async(n,f)=>{await f();checks.push(n);};
await check('FIT criterion preview delegates to existing classifier and preserves bounds',()=>{
 for(const od of [60,100,219.1,273,762]){for(const span of [.01,4,7,15,40]){const p=diagnosticPlan('FIT_SUPPORT',{od_mm:od,span_m:span});assert.equal(p.classification,run('FIT_SUPPORT',{od_mm:od,span_m:span}).values.support);assert.ok(p.limits.every((v,i)=>i===0||v>p.limits[i-1]));for(const [i,L] of p.limits.entries()){assert.equal(run('FIT_SUPPORT',{od_mm:od,span_m:L-1e-7}).values.support,['stiff','medium_stiff','medium'][i]);assert.equal(run('FIT_SUPPORT',{od_mm:od,span_m:L+1e-7}).values.support,['medium_stiff','medium','flexible'][i]);}}}
 assert.equal(diagnosticPlan('FIT_SUPPORT',{od_mm:59,span_m:4}).kind,'invalid');assert.ok(diagnosticNumericInvalid('FIT_SUPPORT','od_mm','763'));assert.equal(diagnosticPlan('FIT_SUPPORT',{}).kind,'invalid');
});
const flow={...profiles.FLOW2D.reference,steps:20};
await check('FLOW signed/zero gradient and validated cylinder plan match actual mesh',()=>{
 for(const gradient of [-100,0,100]){const v={...flow,pressure_gradient_pa_m:gradient},p=diagnosticPlan('FLOW2D',v),r=run('FLOW2D',v);assert.equal(p.kind,'domain');assert.equal(p.metrics[0][1],r.values.active_cells);assert.equal(Math.sign(r.values.mean_axial_velocity_m_s),Math.sign(gradient));assert.equal(diagnosticNumericInvalid('FLOW2D','pressure_gradient_pa_m',String(gradient)),false);}
 const v={...flow,lx_m:.2,nx:24,geometry:'cylinder',radius_m:.02,center_x_m:.1,center_y_m:.05},p=diagnosticPlan('FLOW2D',v),r=run('FLOW2D',v);assert.equal(p.metrics[1][1],r.values.solid_cells);assert.ok(r.values.solid_cells>0);assert.equal(diagnosticPlan('FLOW2D',{...v,radius_m:.001}).kind,'invalid');assert.equal(diagnosticPlan('FLOW2D',{...v,center_x_m:undefined}).kind,'invalid');
});
await check('FLOW initial stability/work preview does not bypass worker gate',()=>{
 for(const v of [{...flow,dt_s:1},{...flow,nx:160,ny:160,dt_s:.000001,steps:20000}]){const p=diagnosticPlan('FLOW2D',v);assert.equal(p.kind,'domain');assert.ok(p.error);assert.throws(()=>run('FLOW2D',v),e=>e.message===p.error);}
 assert.ok(diagnosticNumericInvalid('FLOW2D','nx','4.5'));assert.ok(diagnosticNumericInvalid('FLOW2D','steps','20001'));
});
await check('ACOUSTIC fixed boundaries and node cap match existing solver',()=>{
 const v=profiles.ACOUSTIC2D.reference,p=diagnosticPlan('ACOUSTIC2D',v),r=run('ACOUSTIC2D',v);assert.equal(p.metrics[0][1],r.values.triangles);assert.equal(p.metrics[1][1],r.values.free_nodes);assert.ok(Math.abs(r.values.fundamental_hz-85)<.3);assert.ok(r.mesh.field.every(q=>Math.abs(q)<=1));const big={...v,nx:32,ny:20};assert.match(diagnosticPlan('ACOUSTIC2D',big).error,/480/);assert.throws(()=>run('ACOUSTIC2D',big),/480/);
});
const dfg={...profiles.DFG2D.reference,duration_s:.025,sample_start_s:0,sample_interval_s:.01};
await check('DFG fixed geometry plan, sampling and signed zero burn-in support',()=>{
 const p=diagnosticPlan('DFG2D',dfg),r=run('DFG2D',dfg);assert.equal(p.kind,'domain');assert.equal(p.nx,r.mesh.nx);assert.equal(p.ny,r.mesh.ny);assert.equal(p.lx,r.values.channel_length_m);assert.equal(p.obstacle.x,2*dfg.diameter_m);assert.equal(p.obstacle.r,dfg.diameter_m/2);assert.equal(p.metrics[3][1],r.values.steps);assert.equal(diagnosticNumericInvalid('DFG2D','sample_start_s','0'),false);assert.equal(diagnosticPlan('DFG2D',{...dfg,lattice_mean_velocity:.121}).kind,'invalid');assert.equal(diagnosticPlan('DFG2D',{...dfg,sample_start_s:.025}).kind,'invalid');
});
await check('Exact computed probe and CSV coordinate/field parity incl DFG node origin and solids',()=>{
 for(const [m,v] of [['FLOW2D',{...flow,lx_m:.2,nx:24,geometry:'cylinder',radius_m:.02,center_x_m:.1,center_y_m:.05}],['DFG2D',dfg],['ACOUSTIC2D',profiles.ACOUSTIC2D.reference]]){
  const r=run(m,v),a=r.mesh,csv=meshCsv(r).trim().split('\n').slice(1);for(const k of [0,a.nx-1,a.nx*a.ny-1,Math.max(0,a.active.indexOf(0))]){const q=meshProbe(a,k%a.nx,Math.floor(k/a.nx));assert.deepEqual(Object.values(q),csv[k].split(',').map(Number));}
  assert.throws(()=>meshProbe(a,a.nx,0),/inside/);assert.deepEqual(rasterIndex(a,0,0,512,192),{i:0,j:a.ny-1});assert.deepEqual(rasterIndex(a,512,192,512,192),{i:a.nx-1,j:0});assert.equal(fieldRange(a).active,a.active.reduce((s,x)=>s+x,0));
 }
});
await check('Large valid DFG grid exact probe avoids DOM-per-cell, active signed range',()=>{
 const nx=1761,ny=328,n=nx*ny,field=new Array(n).fill(0),active=new Array(n).fill(1);field[n-1]=-2;field[1]=3;field[2]=100;active[2]=0;const a={nx,ny,lx:1,ly:1,active,field,origin_x_m:0,origin_y_m:.002,dx_m:.004,dy_m:.004};assert.deepEqual(fieldRange(a),{min:-2,max:3,active:n-1});assert.equal(meshProbe(a,nx-1,ny-1).field,-2);assert.equal(meshProbe(a,2,0).active,0);
});
await check('Preview/probe are read-only; canonical digest unchanged for every method',async()=>{
 for(const [m,v] of [['FIT_SUPPORT',profiles.FIT_SUPPORT.reference],['FLOW2D',flow],['DFG2D',dfg],['ACOUSTIC2D',profiles.ACOUSTIC2D.reference]]){
  const saved=JSON.stringify(v),r=run(m,v),before=await withDigest(project(m,v,r,'Calculated'));diagnosticPlan(m,v);if(r.mesh)meshProbe(r.mesh,0,0);assert.equal(JSON.stringify(v),saved);const after=await withDigest(project(m,v,r,'Calculated'));assert.deepEqual(after,before);
 }
});
console.log(JSON.stringify({passed:checks.length,checks,engineering_qualified:false},null,2));
