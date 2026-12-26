// Independent G0 geometry and evidence controls. No licensed EI or plant-design claim.
import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {resolve,join} from 'node:path';
import {unpackCatalogue,bindCatalogue,profileDimensions,rebindLegacyCatalogueBinding,previousCatalogueRevision,catalogueRevision} from '../src/engineering/uxml/authorCatalogue.ts';
import {blankAuthorDraft,blankAuthorComponent,addAuthorNode,addAuthorProfile,addAuthorComponent,addAuthorSupportRow,authoredExport,cornerSupportConflicts} from '../src/engineering/uxml/pipingAuthoring.ts';
import {buildSourceSpatialTopology,scopeTopologyToGroup} from '../src/workspace/sourceSpatialTopology.ts';
import {operatingCatalog,deriveTangentArc,computeCenterlineArcForSharedNetwork} from '../src/workspace/spatialOperatingReview.ts';
import {fullSharedPipingGraph} from '../src/workspace/sharedPipingGraph.ts';

const checks=[],held=[],sha=b=>createHash('sha256').update(b).digest('hex');
const dir=new URL('../src/engineering/uxml/catalogue/',import.meta.url);
const json=async (path,base=dir)=>JSON.parse(await readFile(new URL(path,base),'utf8'));
const manifest=await json('published.json');
const rows=(await Promise.all(manifest.chunks.map(p=>json(p)))).flatMap(unpackCatalogue);
const expected={BLIND_FLANGE:418,CAP:394,COUPLING:120,CROSS:66,ECCENTRIC_REDUCER:1429,ELBOW:844,FLANGE:428,GASKET:675,LINE_BLANK:222,OLET:131,PIPE:381,REDUCER:1429,TEE:2215,VALVE:373};
assert.equal(manifest.commit,'454dfc8c3337a67bfdd2bebd803efef75b86fcf8');
assert.equal(catalogueRevision,manifest.commit);
assert.equal(rows.length,9125);assert.equal(new Set(rows.map(r=>r.id)).size,9125);
const counts={};for(const r of rows){counts[r.kind]=(counts[r.kind]??0)+1;assert.ok(r.id&&r.file&&r.source&&r.version&&Number.isFinite(r.sourceRow)&&r.sourceRow>0,r.id);for(const [v,field] of Object.values(r.fields)){assert.ok(Number.isFinite(v)&&v>0&&field,r.id)}}
assert.deepEqual(counts,expected);assert.deepEqual(manifest.counts,expected);
checks.push({id:'G0-01-INVENTORY',status:'PASS',counts});
if(process.env.CFDEI_PST_NORMALIZED){
 for(const [file,digest] of Object.entries(manifest.sourceHashes)){assert.match(file,/^[a-zA-Z0-9_-]+$/);assert.equal(sha(await readFile(join(process.env.CFDEI_PST_NORMALIZED,file+'.json'))),digest,file)}
 checks.push({id:'G0-01-SOURCE-HASHES',status:'PASS',files:Object.keys(manifest.sourceHashes).length});
}else held.push({id:'G0-01-SOURCE-HASHES',status:'HELD',reason:'Pinned authorized PST-3D normalized source files not supplied'});
// Hash reconciliation is not dimensional/code qualification; independent row-to-source review remains held.
held.push({id:'G0-01-SOURCE-RECONCILIATION',status:'HELD',reason:'Independent source-row field mapping review required'});

const pipe=rows.find(r=>r.id==='PIPE|NPS12|SCH80');assert.ok(pipe);
const p={id:'P12',description:'synthetic',material:'A106-B',temperatureC:20,pressureKPa:100,metalDensity:7850,fluidDensity:800,insulationMm:0,insulationDensity:0,corrosionMm:0,catalogue:bindCatalogue(pipe),...profileDimensions(pipe)};
let d=addAuthorProfile({...blankAuthorDraft(),name:'90-degree 500 mm independent arc',basis:'Analytic geometry only'},p);
for(const [id,x,y] of [['A',0,0],['CP',3000,0],['C',3000,3000]])d=addAuthorNode(d,{id,x,y,z:0});
for(const [id,from,to] of [['P1','A','CP'],['P2','CP','C']])d=addAuthorComponent(d,{...blankAuthorComponent('PIPE'),id,line:'L',profileId:p.id,from,to});
d=addAuthorComponent(d,{...blankAuthorComponent('ELBOW'),id:'E1',line:'L',profileId:p.id,center:'CP',radiusMm:500,angleDeg:90});
d=addAuthorSupportRow(d,'CP-SUPPORT','P2',0,{kind:'REST',unilateral:false,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null});
assert.equal(cornerSupportConflicts(d).length,1);
const exp=authoredExport(d),g={...exp.geometry,source:{...exp.geometry.source,sha256:sha(exp.xml)}},t=buildSourceSpatialTopology(g),row=operatingCatalog(g,t).elbows[0];
assert.throws(()=>deriveTangentArc(t,row,{model:'arc',radiusMm:'500',angleDeg:'90',kIn:'',kOut:'',kTorsion:'',overrideGeometry:false,basis:'CP support is not a physical arc location'}),/Corner support/);
const a=computeCenterlineArcForSharedNetwork(t,row);
const near=(x,y,tol=1e-6)=>assert.ok(Math.abs(x-y)<=tol,JSON.stringify({actual:x,expected:y,tolerance:tol}));
near(a.cutMm,500,.001);near(a.arcLengthMm,500*Math.PI/2,.001);
near(Math.hypot(a.startM.x-a.endM.x,a.startM.y-a.endM.y,a.startM.z-a.endM.z),Math.sqrt(.5));
near(a.centerM.x,2.5);near(a.centerM.y,.5);near(a.centerM.z,0);
assert.deepEqual(a.cornerSupportIds,['CP-SUPPORT:SUPPORT']);const shared=fullSharedPipingGraph(g,'G0-independent');assert.match(shared.note,/CP-SUPPORT/);assert.match(shared.note,/omitted from acoustic nodes/);
near(shared.reaches.find(r=>r.kind==='ELBOW_ARC').lengthM,Math.PI/4);
near(shared.reaches.reduce((sum,r)=>sum+r.lengthM,0),5+Math.PI/4);
checks.push({id:'G0-02/03',status:'PASS',cutMm:a.cutMm,arcLengthMm:a.arcLengthMm,expectedArcLengthMm:500*Math.PI/2,sourceSupport:'CP-SUPPORT',structural:'REFUSED',preview:'WARNING'});

// Issue messages are not an identity schema: IDs with embedded prefixes, unknown
// ownership, cross-group issues and shared component IDs cannot suppress a blocker.
const node=id=>({id,pointMm:{x:0,y:0,z:0},anchors:[],label:id,kind:'joint',sourceSupports:[],corners:[]});
const edge=(id,from,to,componentId)=>({id,from,to,componentId,segmentId:id,kind:'PIPE_AXIS',lengthMm:1000,line:'L',sourceBasis:'synthetic',structural:'pipe'});
const issues=['N1 overlaps N10 in prose','foreign N10 only','cross N1 N10','unknown N10','unrepresented N10','shared component'];
const topo={schema:'CFDEI-source-spatial-topology/1',sourceSha256:'a'.repeat(64),sourceRevision:1,sourceFile:'synthetic',nodes:['N1','N2','N10','N20'].map(node),edges:[edge('M1','N1','N2','P1'),edge('M10','N10','N20','P10'),edge('M2','N1','N2','shared'),edge('M20','N10','N20','shared')],issues,issueOwners:[
 {message:issues[0],nodeIds:['N1'],componentIds:['P1']},
 {message:issues[1],nodeIds:['N10'],componentIds:['P10']},
 {message:issues[2],nodeIds:['N1','N10'],componentIds:[]},
 {message:issues[4],nodeIds:['N999'],componentIds:['P10']},
 {message:issues[5],nodeIds:[],componentIds:['shared']}
],groups:[['N1','N2'],['N10','N20']],repairs:[],sourceLinks:0,sourceScope:'geometry-only'};
const original=JSON.stringify(topo),one=scopeTopologyToGroup(topo,0),two=scopeTopologyToGroup(topo,1);
assert.deepEqual(one.nodes.map(n=>n.id),['N1','N2']);
assert.deepEqual(one.issues,issues.filter(x=>x!==issues[1]));
assert.deepEqual(two.issues,issues.filter(x=>x!==issues[0]));
assert.deepEqual(one.groupScope.excludedNodeIds,['N10','N20']);
assert.deepEqual(one.groupScope.excludedIssues,[issues[1]]);
assert.equal(JSON.stringify(topo),original);
const legacy=scopeTopologyToGroup({...topo,issueOwners:undefined},0);assert.deepEqual(legacy.issues,issues);
assert.deepEqual(scopeTopologyToGroup({...topo,groups:[...topo.groups].reverse()},1).issues,one.issues);
assert.throws(()=>scopeTopologyToGroup(topo,1.5),/does not exist/);
checks.push({id:'G0-04',status:'PASS',selected:one.nodes.map(n=>n.id),retained:one.issues,excluded:one.groupScope});

// use the pinned prior PR30 catalogue: not a modified current entry mislabeled legacy.
const previous='ff5525bdf4c65229c74a3ef9c9f59419da6ea610';
const priorRows=['pipe-0.json','pipe-1.json'].flatMap(file=>{try{return unpackCatalogue(JSON.parse(execFileSync('git',['show',previous+':frontend/src/engineering/uxml/catalogue/'+file],{encoding:'utf8'})))}catch(e){if(e.status===128)return [];throw e}});
const old=priorRows.find(r=>r.id===pipe.id);assert.ok(old,'Pinned prior pipe row');
const binding={...old,commit:previousCatalogueRevision};
const migrated=rebindLegacyCatalogueBinding(binding,rows);assert.equal(migrated.status,'migrated');assert.deepEqual(migrated.binding.fields,pipe.fields);
assert.equal(rebindLegacyCatalogueBinding({...binding,sourceRow:binding.sourceRow+1},rows).status,'unmatched');
assert.equal(rebindLegacyCatalogueBinding({...binding,fields:{...binding.fields,odMm:[999,'tampered']}},rows).status,'unmatched');
checks.push({id:'G0-06-PINNED-LEGACY',status:'PASS',catalogueId:pipe.id});

// The historical falsifier output is a sealed baseline, not a successful engineering acceptance test.
const current=JSON.parse(execFileSync(process.execPath,['--experimental-strip-types','audit-falsifiers-r05.mjs'],{encoding:'utf8',maxBuffer:4*1024*1024}));
const previousResults=await json('../tests/fixtures/g0/pr30-audit-falsifiers-results.json',import.meta.url);
const fixed=new Set(['FIP-01','FIP-02','CAV-01','CAV-02','TRANS-01','TW-01','TW-02','FIV-01']);
assert.deepEqual(current.filter(r=>!fixed.has(r.id)),previousResults.filter(r=>!fixed.has(r.id)),'Unrelated prior audit replay changed; investigate');
const fip=current.find(r=>r.id==='FIP-01').actual.values;
assert.ok(Math.abs(fip.fundamental_hz/90-1)<=.005&&fip.maximum_scaled_eigen_residual<=1e-6&&fip.maximum_relative_mesh_change<=.01);
assert.equal(current.find(r=>r.id==='FIP-02').actual.status,'OUT_OF_DOMAIN');
for(const [id,regime] of [['CAV-01','POSSIBLE_RECOVERY_CAVITATION'],['CAV-02','POSSIBLE_FLASHING']]){const v=current.find(r=>r.id===id).actual.values;assert.equal(v.physical_regime,regime);assert.equal(v.disposition,'REVIEW_REQUIRED');assert.equal(v.lof,null);assert.equal(v.historical_candidate_lof,0);}

const tr=current.find(r=>r.id==='TRANS-01').actual.values;assert.equal(tr.phase_disposition,'DIAGNOSTIC_ONLY');assert.equal(tr.fast_force_n,null);assert.equal(tr.min_abs_pa,10000);
assert.equal(current.find(r=>r.id==='TW-01').actual.status,'OUT_OF_DOMAIN');assert.equal(current.find(r=>r.id==='TW-02').actual.status,'NUMERICAL_INVALID');
assert.equal(current.find(r=>r.id==='FIV-01').actual.status,'SOURCE_BINDING_INVALID');
const audit=current.map(r=>({id:r.id,status:fixed.has(r.id)?'FIX_VERIFIED':['FIP-01','CAV-01','CAV-02','TRANS-01','TW-02','FIV-01','TW-01','FIP-02'].includes(r.id)?'KNOWN_DEFECT':r.id==='AIV-01'?'SENSITIVITY':'CONTROL'}));
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','g0');await mkdir(out,{recursive:true});
await writeFile(join(out,'audit-replay.json'),JSON.stringify(current,null,2));
const result={schema:'CFDEI-G0-independent/1',candidate:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),checks,held,audit,engineeringRelease:'WITHHELD'};
await writeFile(join(out,'independent.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
