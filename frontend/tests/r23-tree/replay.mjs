import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {reviewedAcousticTree as solve} from '../../src/engineering/r23AcousticTree.ts';
import {counts,gates,matchedTree} from './frozen-reference.mjs';
const freeze=JSON.parse(readFileSync(new URL('./FROZEN.json',import.meta.url),'utf8'));
const seeds=JSON.parse(readFileSync(new URL('../r11/inputs.json',import.meta.url),'utf8'));
const scaleRows=[],forced=[],negatives=[];
const delta=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
for(const n of counts){
 const ref=matchedTree(n),i=ref.input;assert.equal(i.nodes.length,n);assert.equal(ref.inputSha256,freeze.cases.find(c=>c.nodes===n).inputSha256);
 global.gc?.();const heap=process.memoryUsage().heapUsed,t=performance.now(),r=solve(i),elapsedMs=performance.now()-t,heapGrowthBytes=Math.max(0,process.memoryUsage().heapUsed-heap);assert.equal(r.status,'COMPUTED',r.reason);const result=r.engineering_result;
 assert.equal(result.node_count,n);assert.equal(result.branch_count,ref.branchCount);assert.equal(result.reach_count,n-1);
 let p=0,u=0;
 for(const [id,v] of Object.entries(ref.refs.nodes))p=Math.max(p,delta(v.pressure_pa,result.nodes[id].pressure_pa)/ref.pressureScale);
 for(const [id,v] of Object.entries(ref.refs.edges)){const x=result.edges[id];assert.deepEqual(x.orientation,v.orientation);u=Math.max(u,delta(v.U_from_m3_s,x.U_from_m3_s)/ref.flowScale,delta(v.U_to_m3_s,x.U_to_m3_s)/ref.flowScale);}
 assert.ok(p<=gates.pressureNormalizedAbs);assert.ok(u<=gates.flowNormalizedAbs);
 assert.ok(result.max_normalized_junction_flow_residual<=gates.localNormalizedFlow);assert.ok(result.max_normalized_edge_power_residual<=gates.localNormalizedPower);assert.ok(result.normalized_global_real_power_residual<=gates.globalNormalizedPower);
 assert.ok(Math.abs(result.total_source_real_power_W/ref.referencePowerW-1)<=gates.globalNormalizedPower);assert.ok(Math.abs(result.total_passive_load_real_power_W/ref.referencePowerW-1)<=gates.globalNormalizedPower);
 assert.ok(elapsedMs<=gates.elapsedMsMax);assert.ok(heapGrowthBytes<=gates.heapGrowthBytesMax);
 scaleRows.push({nodes:n,edges:n-1,branchCount:ref.branchCount,leafCount:ref.leafCount,maxDepth:ref.maxDepth,p,u,elapsedMs,heapGrowthBytes,sourcePowerW:result.total_source_real_power_W,loadPowerW:result.total_passive_load_real_power_W,junctionResidual:result.max_normalized_junction_flow_residual,edgePowerResidual:result.max_normalized_edge_power_residual,globalPowerResidual:result.normalized_global_real_power_residual,minPivot:result.min_normalized_pivot});
}
const make=raw=>({...seeds.common,...structuredClone(raw),mode:'forced_tree'});
for(const raw of seeds.forced_cases){const i=make(raw),r=solve(i);assert.equal(r.status,'COMPUTED',raw.id+' '+r.reason);forced.push({id:raw.id,expected:r.engineering_result});}
const base=()=>make(seeds.forced_cases.find(x=>x.id==='B-FIP-08-RIGID-UNIFORM'));
const negative=(label,i,change,expected)=>{change(i);const r=solve(i);assert.equal(r.status,expected,label+' '+r.reason);assert.equal(r.engineering_result,null,label);negatives.push({label,status:r.status,reason:r.reason,engineering_result:null});};
negative('exact lossless resonance',base(),i=>i.frequency_hz=i.edges[0][6]/(4*i.edges[0][3]),'NUMERICAL_INVALID');
negative('cycle',base(),i=>{i.nodes.push({id:'C',kind:'junction'});i.edges.push(['P2','B','C',1,.01,1.2,360],['P3','C','A',1,.01,1.2,360]);},'DOMAIN_INVALID');
negative('disconnected forest',base(),i=>{i.nodes.push({id:'C',kind:'open'},{id:'D',kind:'rigid'});i.edges.push(['P2','C','D',1,.01,1.2,360]);},'DOMAIN_INVALID');
negative('N−1 edge count hides cycle and separate component',base(),i=>{i.nodes=[{id:'R',kind:'prescribed_pressure',pressure:[100,0]},{id:'A',kind:'junction'},{id:'B',kind:'junction'},{id:'C',kind:'junction'},{id:'D',kind:'rigid'},{id:'E',kind:'rigid'}];i.edges=[['RA','R','A',1,.01,1.2,360],['AB','A','B',1,.01,1.2,360],['BC','B','C',1,.01,1.2,360],['CA','C','A',1,.01,1.2,360],['DE','D','E',1,.01,1.2,360]];},'DOMAIN_INVALID');
negative('duplicate edge ID',make(seeds.forced_cases[0]),i=>i.edges[1][0]=i.edges[0][0],'INVALID_INPUT');
negative('unknown terminal impedance',make(seeds.forced_cases[0]),i=>delete i.nodes[2].impedance,'INPUT_MISSING');
negative('negative real impedance',make(seeds.forced_cases[0]),i=>i.nodes[2].impedance=[-1,0],'DOMAIN_INVALID');
negative('unreviewed source geometry',base(),i=>i.geometry_reviewed=false,'INPUT_MISSING');
negative('no explicit nonzero excitation',base(),i=>i.nodes[0].pressure=[0,0],'INPUT_MISSING');
negative('mean flow',base(),i=>i.mean_flow_m_s=1,'DOMAIN_INVALID');
negative('distributed loss',base(),i=>i.loss_model='unknown','DOMAIN_INVALID');
negative('oversized topology',matchedTree(10000).input,i=>i.nodes.push({id:'OVER',kind:'rigid'}),'DOMAIN_INVALID');
negative('out of bound frequency',base(),i=>i.frequency_hz=1e10,'DOMAIN_INVALID');
negative('conflicting pressure and volume injection',base(),i=>i.nodes[0].QIn=[1,0],'INVALID_INPUT');
negative('nonfinite reach input',base(),i=>i.edges[0][3]=NaN,'INVALID_INPUT');
const report={scaleRows,forced,negatives,engineeringQualified:false};writeFileSync(process.argv[2]??'r23-tree-results.json',JSON.stringify(report,null,2));console.log(JSON.stringify({scaleRows,forced:forced.length,negatives:negatives.length,engineeringQualified:false},null,2));
