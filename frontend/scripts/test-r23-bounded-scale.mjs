import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {solveUniformScale,scaleDigest} from '../src/engineering/diagnostics/uniformScale.ts';
import {blankAuthorDraft,blankAuthorComponent,addAuthorNode,addAuthorProfile,addAuthorComponent,addAuthorSupportRow,authoredExport,assertAuthoringEnvelope,validateAuthorDraft,AUTHORING_LIMITS} from '../src/engineering/uxml/pipingAuthoring.ts';
import {flareFromSharedPiping} from '../src/workspace/flareNetwork.ts';
import {fipFromSharedPiping} from '../src/workspace/fipNetwork.ts';
import {sourceSpatialScenario} from '../src/workspace/sourceSpatialScenario.ts';
import {NETWORK_LIMITS} from '../src/workspace/networkDocument.ts';
const raw=await readFile(new URL('../tests/fixtures/r23/independent-scale-reference.json',import.meta.url)),freeze=JSON.parse(raw),fixedSha='314f0d58ffaff4b250bf6571ccff3ab2069cbbe40b42f85c7911d1cd5c046029';
const sha=b=>createHash('sha256').update(b).digest('hex');assert.equal(sha(raw),fixedSha);
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r23-scale');await mkdir(out,{recursive:true});
const gates=freeze.predeclaredAcceptance,rel=(a,b)=>Math.abs(a-b)/Math.abs(b),diagnostics=[],authoring=[],checks=[],input=n=>({freeDof:n,reviewed:true,fixture:'R23-synthetic-uniform-pinned'});
for(const x of freeze.tiers){
 const r=solveUniformScale(input(x.freeDof));
 assert.equal(r.status,'REVIEW_ONLY');assert.equal(r.authoredJoints,null);assert.equal(r.physicalSpanCount,1);assert.equal(r.analysisNodes,x.analysisNodes);assert.equal(r.freeScalarDof,x.freeDof);assert.equal(r.intervals,x.intervals);assert.equal(r.sourceDigest,scaleDigest(input(x.freeDof)));assert.ok(r.allocatedBytes<=gates.maxExplicitTypedArrayBytes&&r.elapsedMs<=gates.maxTierWallTimeMs);assert.ok(r.orthogonality<gates.massOrthogonality);assert.ok(rel(r.totalPhysicalMassKg,freeze.independentSection.exactTotalMassKg)<gates.relativeMass);assert.ok(rel(r.discreteMassSumKg,freeze.independentSection.exactTotalMassKg)<gates.relativeMass);assert.equal(r.meshStepM,x.meshStepM);
 const metric=r.modes.map((m,i)=>{const discreteError=rel(m.frequencyHz,x.discreteFrequencyHz[i]),continuumError=rel(m.frequencyHz,x.continuumFrequencyHz[i]);assert.ok(discreteError<=gates.relativeDiscreteFrequency);assert.ok(continuumError<=gates.relativeContinuumFrequency);assert.ok(m.relativeLaplacianResidual<gates.relativeLaplacianResidual);assert.ok(Math.abs(m.modeMassKg-1)<gates.massOrthogonality);return {mode:i+1,actualHz:m.frequencyHz,discreteError,continuumError,laplacianResidual:m.relativeLaplacianResidual}});
 diagnostics.push({status:'VERIFIED_SYNTHETIC_ONLY',model:'single straight pinned uniform span',physicalSpan:1,authoredJointCount:null,freeScalarDof:r.freeScalarDof,analysisNodes:r.analysisNodes,meshStepM:r.meshStepM,totalMassKg:r.totalPhysicalMassKg,buffersBytes:r.allocatedBytes,kernelMs:r.elapsedMs,orthogonality:r.orthogonality,metric});await writeFile(join(out,'kernel-'+x.freeDof+'.json'),JSON.stringify(r,null,2));
}
const peakRssBytes=process.resourceUsage().maxRSS*1024;assert.ok(peakRssBytes<=gates.processPeakRssBytes);checks.push('Frozen analytic/discrete frequencies, mass, residual, orthogonality, memory and wall-time gates at 1k/5k/10k scalar DOF');
for(const n of [999,1001,4999,10001,Infinity])assert.throws(()=>solveUniformScale(input(n)),/declared/);assert.throws(()=>solveUniformScale({...input(1000),reviewed:false}),/Review/);assert.notEqual(scaleDigest(input(1000)),scaleDigest(input(5000)));checks.push('Unsupported meshes refuse without truncation; scope review and tier hash required');
const makeNode=i=>({id:'J'+i,x:i*1000,y:0,z:0});
assert.equal(AUTHORING_LIMITS.joints,1000);
let d=addAuthorProfile({...blankAuthorDraft(),name:'R23 independent 1000-joint synthetic geometry',basis:'Exact 1m straight reaches, source-independent, no structural qualification'},{id:'P',description:'Synthetic tube',odMm:168.3,wallMm:7.11,nominalBoreMm:150,material:'Synthetic steel',temperatureC:20,pressureKPa:100,metalDensity:7850,fluidDensity:0,insulationMm:0,insulationDensity:0,corrosionMm:0});
const start=performance.now();for(let i=0;i<1000;i++)d=addAuthorNode(d,makeNode(i));for(let i=1;i<1000;i++)d=addAuthorComponent(d,{...blankAuthorComponent('PIPE'),id:'PIPE'+i,line:'SYN',profileId:'P',from:'J'+(i-1),to:'J'+i});
const rest={kind:'REST',unilateral:false,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null};for(let i=10;i<=990;i+=10)d=addAuthorSupportRow(d,'S'+i,'PIPE'+i,500,rest);
const authorMs=performance.now()-start,ex=performance.now(),g=authoredExport(d),exportMs=performance.now()-ex,uxmlSha=sha(g.xml);
assert.equal(g.topology.groups.length,1);assert.equal(g.topology.nodes.length,1099);assert.equal(g.topology.edges.length,1098);assert.equal(g.geometry.supports.length,99);assert.ok(g.geometry.supports.every(s=>s.acceptedHost));assert.ok(authorMs<60000&&exportMs<60000);
const geometry={...g.geometry,source:{...g.geometry.source,sha256:uxmlSha}},topology={...g.topology,sourceSha256:uxmlSha},refusal=(fn,pattern)=>{try{fn();assert.fail('Expected explicit refusal')}catch(e){assert.match(String(e),pattern);return String(e)}};
const limits={fitSpatial:refusal(()=>sourceSpatialScenario(geometry,topology,{eGPa:200,poisson:.3,filled:false,insulated:false,basis:'Synthetic exact geometry only',fixedJoints:[topology.nodes[0].id],reviewed:true}),/bounded|envelope|limit/i),aiv:refusal(()=>flareFromSharedPiping(geometry,'R23-AIV'),/exceeds bounded/),fip:refusal(()=>fipFromSharedPiping(geometry,'R23-FIP'),/exceeds bounded/)};
authoring.push({requestedJoints:1000,status:'AUTHORED_GEOMETRY_ONLY',actualJoints:d.nodes.length,components:d.components.length,supports:d.supports.length,workingNodes:g.topology.nodes.length,workingEdges:g.topology.edges.length,authorMs,exportMs,uxmlBytes:Buffer.byteLength(g.xml),uxmlSha,fullNetworkSolve:'REFUSED',refusals:limits});
await writeFile(join(out,'industrial-1000-draft.json'),JSON.stringify(d));await writeFile(join(out,'industrial-1000.uxml'),g.xml);
assert.throws(()=>addAuthorNode(d,makeNode(1000)),/1,000 exact joints/);
for(const n of [5000,10000]){
 const oversized={...d,nodes:Array.from({length:n},(_,i)=>makeNode(i))};
 const reasons={preflight:refusal(()=>assertAuthoringEnvelope(oversized),/1,000 exact joints/),directValidate:refusal(()=>validateAuthorDraft(oversized),/1,000 exact joints/),directExport:refusal(()=>authoredExport(oversized),/1,000 exact joints/)};
 assert.equal(d.nodes.length,1000);assert.equal(oversized.nodes.length,n);await writeFile(join(out,'oversized-'+n+'-draft.json'),JSON.stringify(oversized));
 authoring.push({requestedJoints:n,status:'REFUSED_NO_TRUNCATION',actualJoints:null,fullNetworkSolve:'NOT_RUN_UNSUPPORTED_GEOMETRY',reasons});
}
checks.push('1000 authored independent joints, 999 pipes, 99 exact support stations; one 1099-node physical graph and full-network FIT/AIV/FIP refusal');
checks.push('5000/10000 requested geometry refused in preflight, direct validation and export without mutation/subset');
const report={schema:'CFDEI-R23-scale-evidence/1',frozenReferenceSha256:fixedSha,checks,authoring,diagnostics,networkEditorLimits:NETWORK_LIMITS,knownExistingSolverLimits:{fitSpatialPhysicalNodes:120,fitSpatialMembers:180,fitDenseDoF:1000,fipPhysicalNodes:80,fipEdges:120,aivEditorNodes:200,aivEditorEdges:400},peakRssBytesForDiagnosticPhase:peakRssBytes,gate:gates,engineeringQualified:false,industrialBranchedFullSolve:'HOLD',legacySolverDefaultsChanged:false};
await writeFile(join(out,'numerics.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
