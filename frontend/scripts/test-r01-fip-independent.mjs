import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {graphModes,GRAPH_QUALITY} from '../src/engineering/branchedAcoustic.ts';
import {eiFip} from '../src/engineering/eiFip.ts';
import {exampleFip,prepareFip,makeFipReceipt,currentFip} from '../src/workspace/fipNetwork.ts';
import {run} from '../src/engineering/runner.ts';
const seeds=JSON.parse(await readFile(new URL('../tests/fixtures/g0/independent_reference_seeds.json',import.meta.url),'utf8')),out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r01-fip'),checks=[];
const s1=seeds.benchmarks.find(x=>x.id==='B-FIP-01'),s2=seeds.benchmarks.find(x=>x.id==='B-FIP-02');
const line=(left='open',right='rigid',n=64)=>({nodes:[{id:'L',condition:left},{id:'R',condition:right}],edges:[{from:'L',to:'R',length_m:s1.inputs.length_m,area_m2:s1.inputs.area_m2,density_kg_m3:s1.inputs.density_kg_m3,sound_m_s:s1.inputs.sound_speed_m_s,elements:n}]});
const values=(r,count)=>Array.from({length:count},(_,i)=>r.values['mode_'+(i+1)+'_hz']);
function checkQuality(r,expected,zero,n){const v=r.values,actual=values(r,expected.length),errors=actual.map((f,i)=>Math.abs(f/expected[i]-1));
 assert.ok(errors.every(e=>e<=.005));assert.equal(v.zero_modes,zero);assert.equal(v.positive_modes,expected.length);assert.equal(v.pressure_dofs,n);assert.ok(v.maximum_scaled_eigen_residual<=1e-6);assert.ok(v.maximum_eigen_residual<=1e-6);assert.ok(v.maximum_orthogonality_error<=1e-8);assert.ok(v.maximum_relative_mesh_change<=.01);assert.ok(v.maximum_null_residual<=1e-10);assert.equal(v.lof,undefined);return {actualHz:actual,expectedHz:expected,errors,...v};
}
for(const [name,left,right,expected,zero] of [['B-FIP-01','open','rigid',s1.expected.frequencies_hz,0],['B-FIP-02-open','open','open',s2.expected.positive_frequencies_hz,0],['B-FIP-02-rigid','rigid','rigid',s2.expected.positive_frequencies_hz,1]]){
 const a=graphModes(line(left,right,64),3,.01,100),b=graphModes(line(left,right,128),3,1e-12,100),offset=zero?1:left===right?-1:0;
 const q1=checkQuality(a,expected,zero,64+offset),q2=checkQuality(b,expected,zero,128+offset);
 assert.equal(a.values.requested_tolerance,.01);assert.ok(a.values.effective_tolerance<=1e-12);
 assert.ok(q2.errors.every((e,i)=>e<q1.errors[i]));checks.push({id:name,status:'PASS',mesh64:q1,mesh128:q2});
}
const original=graphModes(line('open','rigid',32),1,.01,50);assert.ok(Math.abs(original.values.fundamental_hz/90-1)<=.005);checks.push({id:'FIP-01-original-audit',status:'PASS',oldHz:250.215022,new:original.values});
const edge=(to)=>({...line().edges[0],from:'J',to,elements:24});
const star={nodes:[{id:'J',condition:'junction'},...['L','R','T'].map(id=>({id,condition:'open'}))],edges:['L','R','T'].map(edge)};
const expected=[90,180,180,270],r=graphModes(star,4,1e-12,100),qr=checkQuality(r,expected,0,70);
const perm=graphModes({nodes:star.nodes.slice().reverse(),edges:star.edges.slice().reverse()},4,1e-12,100);
assert.ok(values(perm,4).every((v,i)=>Math.abs(v/qr.actualHz[i]-1)<1e-9));
const long=structuredClone(star);long.edges.forEach(e=>e.length_m*=2);assert.ok(values(graphModes(long,4,1e-12,100),4).every((v,i)=>Math.abs(v/(qr.actualHz[i]/2)-1)<1e-9));checks.push({id:'star-analytic-multiplicity-permutation-length',status:'PASS',...qr});
// Independent continuum stepped open-rigid tube: equal lengths L/2, rho,c equal.
// Pressure continuity and volume flow continuity give A1*cot(kL/2)=A2*tan(kL/2).
const step={nodes:[{id:'L',condition:'open'},{id:'J',condition:'junction'},{id:'R',condition:'rigid'}],edges:[{...line().edges[0],to:'J',length_m:.5,elements:32},{...line().edges[0],from:'J',area_m2:.02,length_m:.5,elements:32}]};
const angle=Math.atan(Math.sqrt(.5)),stepExpected=[angle,Math.PI-angle,Math.PI+angle].map(x=>x*360/Math.PI);
checks.push({id:'stepped-tube-transfer-continuity',status:'PASS',...checkQuality(graphModes(step,3,1e-12,100),stepExpected,0,64)});
const refusals=[
 ['zero tolerance',()=>graphModes(line(),1,0,100)],['nonfinite tolerance',()=>graphModes(line(),1,Infinity,100)],['invalid count',()=>graphModes(line(),0,1e-12,100)],['truncated count',()=>graphModes(line('open','rigid',2),3,1e-12,100)],['nonconvergence',()=>graphModes(line(),3,.01,1)],['underresolved',()=>graphModes(line('open','rigid',4),3,1e-12,100)],['refinement cap',()=>graphModes(line('open','rigid',181),1,1e-12,100)],['huge allocation',()=>graphModes(line('open','rigid',1e12),1,1e-12,100)],['nonfinite coefficient',()=>{const g=line();g.edges[0].area_m2=1e308;g.edges[0].density_kg_m3=1e-308;return graphModes(g,1,1e-12,100);}],['mass underflow',()=>{const g=line();g.edges[0].sound_m_s=1e308;return graphModes(g,1,1e-12,100);}]];
for(const [id,fn] of refusals){assert.throws(fn,/NUMERICAL_INVALID/);checks.push({id,status:'PASS',disposition:'NUMERICAL_INVALID; no result'});}
const fp={density_kg_m3:10,velocity_m_s:30,viscosity_pa_s:1e-5,sound_m_s:350,main_id_m:.1,diameter_m:.3,length_m:1};
for(const [id,p] of [['FIP-02-original',fp],['FIP-02-zero-flow', {...fp,velocity_m_s:0}],['sonic',{...fp,diameter_m:.05,velocity_m_s:350}],['supersonic',{...fp,diameter_m:.05,velocity_m_s:351}],['overflow',{...fp,diameter_m:.05,density_kg_m3:1e308}]]){
 assert.throws(()=>eiFip(p),/OUT_OF_DOMAIN/);checks.push({id,status:'PASS',disposition:'OUT_OF_DOMAIN; no LOF'});}
const valid={...fp,diameter_m:.05},v=eiFip(valid).values;assert.ok([.2,.29,1].includes(v.lof));assert.equal(v.acoustic_hz,.206*350);assert.equal(eiFip({...valid,velocity_m_s:0}).values.lof,.2);
const d=exampleFip('R01','star'),req=prepareFip(d,'BRANCH_ACOUSTIC'),res=run('BRANCH_ACOUSTIC',req.values),receipt=await makeFipReceipt(d,req,res);assert.ok(currentFip(d,receipt));assert.equal(receipt.lof,null);assert.equal(receipt.engineeringQualified,false);
for(const [key,value] of [['numerical_quality',null],['maximum_scaled_eigen_residual',1],['maximum_relative_mesh_change',.02],['positive_modes',1],['mode_1_hz',0],['effective_tolerance',.01]]){const bad=structuredClone(res);bad.values[key]=value;assert.ok(!currentFip(d,{...receipt,result:bad}));await assert.rejects(()=>makeFipReceipt(d,req,bad),/NUMERICAL_INVALID/);}
const badDraft=exampleFip('R01-DOMAIN');badDraft.edges=badDraft.edges.map(e=>e.id==='B1'?{...e,idM:'.3'}:e);assert.throws(()=>prepareFip(badDraft,'FIP_EI'),/OUT_OF_DOMAIN/);
const scalar=exampleFip('R01-EI'),sr=prepareFip(scalar,'FIP_EI'),sv=run(sr.method,sr.values),sc=await makeFipReceipt(scalar,sr,sv);assert.ok(currentFip(scalar,sc));const forged=structuredClone(sv);forged.values.lof=1;assert.ok(!currentFip(scalar,{...sc,result:forged}));await assert.rejects(()=>makeFipReceipt(scalar,sr,forged),/NUMERICAL_INVALID/);
checks.push({id:'domain-valid-control-and-receipt-gates',status:'PASS',qualityVersion:GRAPH_QUALITY.version,validLoF:v.lof});
const report={schema:'CFDEI-R01-independent/1',engineeringQualified:false,checks,passed:checks.length,authority:'Frozen analytic seeds and continuum boundary/volume-flow equations; no vendor or plant validation'};
await mkdir(out,{recursive:true});await writeFile(join(out,'independent.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
