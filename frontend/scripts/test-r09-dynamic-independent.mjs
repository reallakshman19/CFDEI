import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';
import {solveDynamic,readDynamicRequest,covarianceTransfer,coherenceSquared,integrateCovariance,coherentPeakSum,dynamicLimits} from '../src/engineering/dynamicResponse.ts';
import {exampleDynamicMatrix,makeDynamicReceipt,currentDynamicReceipt} from '../src/workspace/dynamicMatrixCase.ts';
const folder=new URL('../tests/fixtures/r09-independent/',import.meta.url),source=readFileSync(new URL('frozen_reference_expectations.json',folder)),p=JSON.parse(source),refs=Object.fromEntries(p.benchmarks.map(b=>[b.id,b]));
const frozenHashes=readFileSync(new URL('SHA256SUMS',folder),'utf8').trim().split('\n');assert.equal(frozenHashes.length,6);for(const entry of frozenHashes){const [expected,name]=entry.split(/\s+/);assert.equal(createHash('sha256').update(readFileSync(new URL(name,folder))).digest('hex'),expected,name);}
assert.equal(createHash('sha256').update(source).digest('hex'), 'b24fb928283324903d2296d57bc6e16eb2d3bad363c9312c11138fdabe3b9cec');
const oracle=JSON.parse(readFileSync(new URL('reference_results.json',folder))),o=Object.fromEntries(oracle.results.map(x=>[x.id,x]));const checks=[],test=async(n,f)=>{await f();checks.push(n)},near=(a,b,t=1e-8)=>{if(Array.isArray(b)){assert.ok(Array.isArray(a)&&a.length===b.length);for(let i=0;i<b.length;i++)near(a[i],b[i],t)}else assert.ok(typeof a==='number'&&Math.abs(a-b)<=Math.max(1e-10,t*Math.abs(b)),a+' != '+b)};
const mag=x=>Math.hypot(...x),div=([a,b],[c,d])=>[(a*c+b*d)/(c*c+d*d),(b*c-a*d)/(c*c+d*d)],solve=r=>solveDynamic(r).data;
await test('Frozen SDOF .5/1/2 resonance peak force/base phasors',()=>{
 const b=refs['B-MECH-01'],w0=Math.sqrt(b.stiffness_N_m/b.mass_kg),request=exampleDynamicMatrix(),m={...request.model,dofs:[{id:'X',point:'Synthetic',axis:[1,0,0]}],M:[[b.mass_kg]],K:[[b.stiffness_N_m]],C:[[2*b.zeta*b.mass_kg*w0]],ground:undefined};
 b.freq_ratios.forEach((ratio,i)=>{const w=ratio*w0,x=solve({...request,model:m,request:{kind:'harmonic',omegaRadS:w,forcePeakN:[[b.force_peak_N,0]],pressureLoads:[]}}),y=solve({...request,model:m,request:{kind:'base-motion',omegaRadS:w,forcePeakN:[[0,0]],pressureLoads:[],basePeakM:[b.base_peak_m,0],influence:[1],baseBasis:'Synthetic test'}});
 const q=o[b.id].frequency_cases[i];near(x.absoluteDisplacementPeakM[0],q.force_response_m);near(y.relativeDisplacementPeakM[0],q.relative_base_m);near(y.absoluteDisplacementPeakM[0],q.absolute_base_m);assert.ok(x.balance.normalized<1e-8&&y.balance.normalized<1e-8);
 });
});
await test('Coherent explicit peak phasors in/opposed/quadrature; no missing phase assumption',()=>{
 const b=refs['B-MECH-02'];b.phase_cases_deg.forEach((phase,i)=>near(coherentPeakSum(b.amplitudes,phase),o[b.id].coherent_sums[i]));assert.throws(()=>coherentPeakSum([1,1],null),/phase arrays/);
});
await test('Synthetic one-sided PSD transfer integration (Hz, RMS; no broadband phase assumption)',()=>{
 const b=refs['B-FIT-PSD-01'],f=Array.from({length:101},(_,i)=>10+.05*i),S=f.map(()=>covarianceTransfer([[[b.transfer_m_per_N,0]]],[[[b.force_psd_N2_per_Hz,0]]]));const q=integrateCovariance(f,S);near(q.variance[0],b.analytic.variance_m2);near(q.rms[0],b.analytic.rms_m2??b.analytic.rms_m);
});
await test('Coupled static and harmonic signed 2DOF force/ground balance vs Cramer and independent oracle',()=>{
 const b=refs['R09-2DOF-01'],q=o[b.id],s=solve(exampleDynamicMatrix('static')),r=solve(exampleDynamicMatrix());
 near(s.displacementM,b.analytic.static_displacement_m);near(s.groundActions.map(x=>x.loadOnGroundPeakN[0]),b.analytic.static_ground_load_N);
 near(r.absoluteDisplacementPeakM,b.analytic.dynamic_X_numerators.map(v=>div(v,b.analytic.dynamic_det_complex)));
 near(r.groundActions.map(x=>x.loadOnGroundPeakN),q.ground_load_phasor_N);near(r.groundActions.map(x=>x.reactionOnModelPeakN),q.support_on_structure_phasor_N);assert.ok(r.balance.normalized<1e-8);
});
await test('Uniform signed base motion absolute/relative phasors and reaction signs',()=>{
 const q=o['R09-2DOF-02'],r=solve(exampleDynamicMatrix('base-motion'));near(r.relativeDisplacementPeakM,q.relative_x_peak_m);near(r.absoluteDisplacementPeakM,q.absolute_x_peak_m);near(r.baseAccelerationPeakMS2,q.base_acceleration_m_s2);near(r.groundActions.map(x=>x.loadOnGroundPeakN),q.ground_load_phasor_N);assert.ok(r.balance.normalized<1e-8);
});
await test('Hermitian partial-coherence covariance, phase and rank-one edge cases; actual PSD sample',()=>{
 const b=refs['R09-PSD-02'],q=o[b.id],H=b.H_inverse_numerator_complex.map(r=>r.map(x=>div(x,b.dynamic_det_complex)));const R=covarianceTransfer(H,b.S_F_complex_N2_per_Hz);near(R,q.response_psd_m2_per_Hz);near(coherenceSquared(b.S_F_complex_N2_per_Hz,0,1),.25);near(coherenceSquared(R,0,1),q.output_coherence_squared);
 const a=solve(exampleDynamicMatrix('psd'));near(a.samples[1].responsePsdM2PerHz,R);assert.ok(a.rmsDisplacementM.every(x=>x>0));
 const h=[[[1,0],[1,0]]],cs=[[[[1,0],[1,0]],[[1,0],[1,0]]],[[[1,0],[-1,0]],[[-1,0],[1,0]]],[[[1,0],[0,0]],[[0,0],[1,0]]]];near(cs.map(s=>covarianceTransfer(h,s)[0][0][0]),[4,0,2]);
 for(const bad of [[[[1,0],[0,1]],[[0,1],[1,0]]],[[[1,0],[2,0]],[[2,0],[1,0]]],[[[-1,0],[0,0]],[[0,0],[1,0]]],[[[1,0],[Infinity,0]],[[0,0],[1,0]]],null,[[[1,0]]]])assert.throws(()=>covarianceTransfer(h,bad));
 assert.throws(()=>integrateCovariance([1,1],[[[[1,0]]],[[[1,0]]]]),/increasing/);
});
await test('Three-period time harmonic exact peak phasor, force balance and grid refinement; reviewed aligned history',()=>{
 const base=exampleDynamicMatrix('time-harmonic'),X0=refs['R09-2DOF-01'].analytic.dynamic_X_numerators.map(v=>div(v,refs['R09-2DOF-01'].analytic.dynamic_det_complex));let prior=Infinity;
 for(const n of [40,80,160]){const R=solve({...base,request:{...base.request,steps:3*n,start:{...base.request.start,dtS:2*Math.PI/4/n}}});let error=0;for(const q of R.samples){const exact=X0.map(x=>x[0]*Math.cos(4*q.tS)-x[1]*Math.sin(4*q.tS));error=Math.max(error,...q.xM.map((x,i)=>Math.abs(x-exact[i])))}error/=Math.max(...X0.map(mag));assert.ok(error<prior&&R.refinementRelativeDifference<=dynamicLimits.relativeRefinement&&R.maxNormalizedBalance<1e-8);prior=error}
 assert.ok(prior<.001);
 const R=solve(exampleDynamicMatrix('time-history'));assert.equal(R.samples.length,161);assert.ok(R.refinementRelativeDifference<=.01);let historyError=0;for(const q of R.samples){const exact=X0.map(x=>x[0]*Math.cos(4*q.tS)-x[1]*Math.sin(4*q.tS));historyError=Math.max(historyError,...q.xM.map((x,i)=>Math.abs(x-exact[i])))}assert.ok(historyError/Math.max(...X0.map(mag))<.005,'explicit linearly interpolated force history vs analytically sampled harmonic');assert.throws(()=>solve({...base,request:{...base.request,start:{...base.request.start,dtS:1}}}),/time step/);
});
await test('Signed pressure effective-area projection, invalid axes/ground/matrices, source/refusal/current receipt',async()=>{
 const d=exampleDynamicMatrix(),r=solve({...d,request:{...d.request,forcePeakN:[[0,0],[0,0]],pressureLoads:[{id:'SRC-A',dofId:'X1',pressurePa:[1000,500],areaM2:.01,forceDirection:[-1,0,0],basis:'Declared synthetic net pressure and force direction'}]}});
 near(r.appliedForcePeakN,[[-10,-5],[0,0]]);near(r.pressureForceContributions[0].projection,-1);
 for(const bad of [{...d,reviewed:false},{...d,model:{...d.model,dampingBasis:''}},{...d,model:{...d.model,M:[[0,0],[0,3]]}},{...d,model:{...d.model,C:[[-4,0],[0,2]]}},{...d,model:{...d.model,ground:{...d.model.ground,K:[99,50]}}},{...d,model:{...d.model,dofs:[{...d.model.dofs[0],axis:[2,0,0]},d.model.dofs[1]]}}])assert.throws(()=>readDynamicRequest(bad));
 assert.throws(()=>solveDynamic({...d,model:{...d.model,ground:undefined,M:[[1,0],[0,1]],K:[[1,0],[0,1]],C:[[0,0],[0,0]]},request:{...d.request,omegaRadS:1}}),/singular/);
 const res=solveDynamic(d),receipt=await makeDynamicReceipt(d,res);assert.ok(await currentDynamicReceipt(d,receipt));assert.ok(!await currentDynamicReceipt({...d,loadBasis:'New review basis'},receipt));assert.ok(!await currentDynamicReceipt(d,{...receipt,result:{...res,data:{...res.data,absoluteDisplacementPeakM:[99]}}}));assert.equal(res.engineeringLoadAdoption,'NOT_AUTHORIZED');assert.equal(res.engineeringQualified,false);
});
console.log(JSON.stringify({passed:checks.length,checks,referenceSeedCount:p.benchmarks.length,engineeringQualified:false,data:{harmonic:solve(exampleDynamicMatrix()),base:solve(exampleDynamicMatrix('base-motion')),psd:solve(exampleDynamicMatrix('psd'))}},null,2));
