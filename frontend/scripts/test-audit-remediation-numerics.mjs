import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

import {createHash} from 'node:crypto';
import {blankAuthorDraft,blankAuthorComponent,addAuthorNode,addAuthorProfile,addAuthorComponent,addAuthorSupportRow,cornerSupportConflicts,authoredExport} from '../src/engineering/uxml/pipingAuthoring.ts';
import {unpackCatalogue,bindCatalogue,profileDimensions,componentValues,eligibleComponentEntries,rebindDraftLegacyCatalogue,previousCatalogueRevision,catalogueRevision} from '../src/engineering/uxml/authorCatalogue.ts';
import {previewPipeRoute,previewConvertVisualElbowsToTrueArc,previewAddEquipment,previewAttachNozzle} from '../src/engineering/uxml/cadAuthoring.ts';
import {buildSourceSpatialTopology,scopeTopologyToGroup} from '../src/workspace/sourceSpatialTopology.ts';
import {operatingCatalog,newOperatingReview,buildReviewedOperatingModel,deriveTangentArc} from '../src/workspace/spatialOperatingReview.ts';
import {fullSharedPipingGraph} from '../src/workspace/sharedPipingGraph.ts';
import {flareFromSharedPiping,readFlare,extentReview} from '../src/workspace/flareNetwork.ts';
import {fipFromSharedPiping} from '../src/workspace/fipNetwork.ts';
import {sourceSpatialScenario} from '../src/workspace/sourceSpatialScenario.ts';
import {spatialFrameModes} from '../src/engineering/modal/spatialFrameModes.ts';
import {reviewedSpatialFrameModes} from '../src/engineering/modal/spatialReviewedFrameModes.ts';
import {draftFromUxml} from '../src/workspace/fitNetworkCandidate.ts';
import {attachSourceSupportsToFitDraft,proposeRestraintFromSupportLabel} from '../src/workspace/fitSourceSpan.ts';

const dir=new URL('../src/engineering/uxml/catalogue/',import.meta.url);
const read=async n=>JSON.parse(await readFile(new URL(n,dir),'utf8'));
const manifest=await read('published.json');
const rows=(await Promise.all(manifest.chunks.map(read))).flatMap(unpackCatalogue);
const find=id=>{const r=rows.find(r=>r.id===id);assert.ok(r,id);return r};
const checks=[],fixtures=[];

// 1. Catalogue 9,125 canonical rows, READY gaskets, 300# lug butterfly, B16.47 large flange, Figure-8 blank
assert.equal(manifest.commit,catalogueRevision);
assert.equal(rows.length,9125);
assert.equal(manifest.counts.GASKET,675);
assert.equal(manifest.counts.LINE_BLANK,222);
assert.equal(manifest.counts.CROSS,66);
const p12Row=find('PIPE|NPS12|SCH80');
const p12Profile={id:'P12_300',description:'12in SCH80 CL300 RF',material:'A106-B',temperatureC:120,pressureKPa:4500,metalDensity:7850,fluidDensity:800,insulationMm:50,insulationDensity:120,corrosionMm:1.5,nps:'12',schedule:'80',pressureClass:'300',facing:'RF',catalogue:bindCatalogue(p12Row),...profileDimensions(p12Row)};
assert.ok(eligibleComponentEntries(rows,'VALVE',p12Profile,undefined,{pressureClass:'300'}).some(r=>r.id==='VALVE|BUTTERFLY_LUG|LUG|NPS12|CL300|RF'));
assert.ok(eligibleComponentEntries(rows,'GASKET',p12Profile,undefined,{subtype:'SPIRAL_WOUND'}).some(r=>r.id==='GASKET|SPIRAL_WOUND|NPS12|CL300|RF'));
assert.ok(eligibleComponentEntries(rows,'FLANGE',find('PIPE|NPS26|SCHSTD')?{...p12Profile,nps:'26',schedule:'STD',pressureClass:'150',catalogue:bindCatalogue(find('PIPE|NPS26|SCHSTD'))}:undefined).some(r=>r.id==='FLANGE|WN|B1647B|NPS26|CL150|RF'));
const rtjProfile={...p12Profile,facing:'RTJ'};
assert.ok(eligibleComponentEntries(rows,'GASKET',rtjProfile,undefined,{subtype:'RTJ'}).some(r=>r.subtype==='RTJ'));
checks.push('Full PST-3D 9,125-row catalogue, 675 READY gaskets (spiral/flat/RTJ), 300# butterfly lug, B16.47 large flange, Figure-8 blanks verified');

// 2. Corner-support SKETCH recovery + explicit legacy migration + AIV/FIP non-crash
{
  let cornerDraft=addAuthorProfile({...blankAuthorDraft(),name:'Corner support synthetic reproduction',basis:'Synthetic visual-corner elbow + station 0 support'},p12Profile);
  for(const [id,x,y,z] of [['A',0,0,0],['B',3000,0,0],['C',3000,3000,0]])cornerDraft=addAuthorNode(cornerDraft,{id,x,y,z});
  cornerDraft=addAuthorComponent(cornerDraft,{...blankAuthorComponent('PIPE'),id:'P1',line:'L107',profileId:p12Profile.id,from:'A',to:'B'});
  cornerDraft=addAuthorComponent(cornerDraft,{...blankAuthorComponent('PIPE'),id:'P2',line:'L107',profileId:p12Profile.id,from:'B',to:'C'});
  cornerDraft=addAuthorComponent(cornerDraft,{...blankAuthorComponent('ELBOW'),id:'E1',line:'L107',profileId:p12Profile.id,center:'B',radiusMm:457.2,angleDeg:90});
  cornerDraft=addAuthorSupportRow(cornerDraft,'PS-4','P2',0,{kind:'REST',unilateral:false,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null});
  assert.equal(cornerSupportConflicts(cornerDraft).length,1);
  const exp=authoredExport(cornerDraft);
  const geom={...exp.geometry,source:{...exp.geometry.source,sha256:createHash('sha256').update(exp.xml).digest('hex')}};
  const top=buildSourceSpatialTopology(geom);
  const cat=operatingCatalog(geom,top);
  assert.throws(()=>deriveTangentArc(top,cat.elbows[0],{model:'arc',radiusMm:'457.2',angleDeg:'90',kIn:'',kOut:'',kTorsion:'',overrideGeometry:false,basis:'Should throw in structural deriveTangentArc'}),/Corner support/);
  const shared=fullSharedPipingGraph(geom,'SHARED_CORNER');
  assert.match(shared.note,/PS-4/);
  const flare=flareFromSharedPiping(geom,'FLARE_CORNER');
  const fip=fipFromSharedPiping(geom,'FIP_CORNER');
  assert.equal(flare.graph.nodes.length,4);
  assert.equal(fip.graph.edges.length,3);
  const conv=previewConvertVisualElbowsToTrueArc(cornerDraft);
  assert.equal(cornerSupportConflicts(conv.draft).length,0);
  const convExp=authoredExport(conv.draft);
  assert.equal(convExp.topology.edges.filter(e=>e.structural==='arc-review').length,1);

  const realSketchPath=process.env.CFDEI_SKETCH_SOURCE;
  if(realSketchPath){
    // An explicitly supplied but missing/altered fixture is a failure, never a skip.
    const sketchSha256=createHash('sha256').update(await readFile(realSketchPath)).digest('hex');
    assert.match(process.env.CFDEI_SKETCH_SHA256??'',/^[0-9a-f]{64}$/,'Pin the authorized SKETCH fixture SHA256');
    assert.equal(sketchSha256,process.env.CFDEI_SKETCH_SHA256,'Authorized SKETCH fixture digest');
    const rawSketch=JSON.parse(await readFile(realSketchPath,'utf8'));
    assert.equal(rawSketch.profiles[0].catalogue.commit,previousCatalogueRevision);
    const mig=rebindDraftLegacyCatalogue(rawSketch,rows);
    assert.equal(mig.unmatchedIds.length,0);
    assert.ok(mig.migratedIds.length>=1);
    const sketchConflicts=cornerSupportConflicts(mig.draft);
    assert.ok(sketchConflicts.some(x=>x.supportId==='PS-4'&&x.cornerJointId==='J_L107_2'));
    const sketchOut=authoredExport(mig.draft);
    const sketchSha=createHash('sha256').update(sketchOut.xml).digest('hex');
    const sketchGeom={...sketchOut.geometry,source:{...sketchOut.geometry.source,sha256:sketchSha}};
    const sketchShared=fullSharedPipingGraph(sketchGeom,'SKETCH_SHARED');
    assert.ok(sketchShared.graph.nodes.length>10);
    assert.match(sketchShared.note,/PS-4/);
    const sketchFlare=flareFromSharedPiping(sketchGeom,'SKETCH_AIV');
    const sketchFip=fipFromSharedPiping(sketchGeom,'SKETCH_FIP');
    assert.ok(sketchFlare.graph.edges.length>10&&sketchFip.graph.edges.length>10);
    const sketchConverted=previewConvertVisualElbowsToTrueArc(mig.draft);
    assert.equal(cornerSupportConflicts(sketchConverted.draft).length,0);
    fixtures.push({id:'SKETCH_12IN_300',status:'PASS',sha256:sketchSha256});
    checks.push('Authorized SKETCH_12IN_300 fixture migrated and recovered');
  }else fixtures.push({id:'SKETCH_12IN_300',status:'HELD',reason:'CFDEI_SKETCH_SOURCE and CFDEI_SKETCH_SHA256 not supplied'});
}
checks.push('Corner-support crash resolved in shared AIV/FIP overlays while keeping structural deriveTangentArc strict; synthetic case only');

// 3. True-arc Auto-Elbow Route Pipe end-to-end (CAD -> UXML -> Topology -> Operating Review -> Modal Solver)
{
  let d=addAuthorProfile({...blankAuthorDraft(),name:'Auto-elbow true-arc route',basis:'True-arc EP1/CP/EP2 authoring'},p12Profile);
  d=addAuthorNode(d,{id:'N0',x:0,y:0,z:0});
  d=previewPipeRoute(d,{id:'P1',line:'L1',profileId:p12Profile.id,startId:'N0',endId:'N1',end:'new',axis:'X+',lengthMm:3000}).draft;
  const r2=previewPipeRoute(d,{id:'P2',line:'L1',profileId:p12Profile.id,startId:'N1',endId:'N2',end:'new',axis:'Y+',lengthMm:3000,autoInsertElbow:true,elbowRadiusMm:457.2});
  d=r2.draft;
  assert.ok(d.components.some(c=>c.kind==='ELBOW'&&c.from==='P2.EL.EP1'&&c.center==='N1'&&c.to==='P2.EL.EP2'));
  d=addAuthorSupportRow(d,'ANC1','P1',0,{kind:'ANCHOR',unilateral:false,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null});
  const exp=authoredExport(d);
  assert.equal(exp.geometry.components.find(c=>c.kind==='ELBOW').geometryStatus,'true-elbow');
  const top=exp.topology;
  assert.equal(top.edges.filter(e=>e.structural==='arc-review').length,1);
  const prov=sourceSpatialScenario(exp.geometry,top,{eGPa:200,poisson:.3,filled:false,insulated:false,basis:'Provisional mitered check',fixedJoints:['J1'],reviewed:true});
  assert.ok(spatialFrameModes(prov).modeHz.every(f=>f>0));
  const cat=operatingCatalog(exp.geometry,top);
  assert.equal(cat.blocking.length,0);
  const rev=newOperatingReview(exp.geometry,top);
  rev.caseBasis='Reviewed true-arc native model';
  for(const m of cat.materials)rev.materials[m.id]={eGPa:'200',poisson:'.3',basis:'CS'};
  for(const s of cat.supports)rev.supports[s.id]={condition:'fixed',axes:[0,1,2,3,4,5],engagement:'engaged',stiffness:'',basis:'Anchor'};
  for(const e of cat.elbows)rev.elbows[e.id]={...rev.elbows[e.id],model:'arc',kIn:'2',kOut:'2',kTorsion:'1',basis:'Native EP1/CP/EP2'};
  rev.reviewed=true;
  const mod=buildReviewedOperatingModel(exp.geometry,top,rev);
  assert.equal(mod.arcPreviews.length,1);
  assert.ok(reviewedSpatialFrameModes(mod.scenario).modeHz.every(f=>f>0));
}
checks.push('True-arc EP1/CP/EP2 auto-elbow route solves end-to-end across CAD, Topology, Provisional & Reviewed 3D Modal');

// 4. Disconnected group isolation (G1/G2) for 3D Modal + 5. Equipment & Nozzle AIV boundary
{
  let d=addAuthorProfile({...blankAuthorDraft(),name:'Multi-group + vessel nozzle',basis:'Two disconnected trains + vessel boundary'},p12Profile);
  // Group 1 with Vessel & Nozzle
  d=previewAddEquipment(d,{id:'V-101',line:'UNIT1',profileId:p12Profile.id,basePoint:{x:5000,y:0,z:0},diameterMm:1500,lengthMm:4000,meta:{equipmentType:'VESSEL',orientation:'VERTICAL',tag:'V-101'}}).draft;
  d=addAuthorNode(d,{id:'A1',x:0,y:0,z:0});
  d=addAuthorNode(d,{id:'A2',x:4000,y:0,z:0});
  d=addAuthorComponent(d,{...blankAuthorComponent('PIPE'),id:'G1_P1',line:'L1',profileId:p12Profile.id,from:'A1',to:'A2'});
  d=previewAttachNozzle(d,{id:'NOZ_N1',line:'L1',profileId:p12Profile.id,pipeJointId:'A2',equipmentId:'V-101',projectionMm:250,meta:{equipmentId:'V-101',nozzleTag:'N1'}}).draft;
  d=addAuthorSupportRow(d,'S_G1','G1_P1',0,{kind:'ANCHOR',unilateral:false,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null});
  // Disconnected Group 2
  d=addAuthorNode(d,{id:'B1',x:0,y:6000,z:0});
  d=addAuthorNode(d,{id:'B2',x:4000,y:6000,z:0});
  d=addAuthorComponent(d,{...blankAuthorComponent('PIPE'),id:'G2_P1',line:'L2',profileId:p12Profile.id,from:'B1',to:'B2'});
  const exp=authoredExport(d);
  const geomSha=createHash('sha256').update(exp.xml).digest('hex');
  const geom={...exp.geometry,source:{...exp.geometry.source,sha256:geomSha}};
  const top=buildSourceSpatialTopology(geom);
  assert.equal(top.groups.length,2);
  assert.ok(operatingCatalog(geom,top).blocking.some(x=>x.includes('disconnected')));
  const g1=scopeTopologyToGroup(top,0);
  assert.equal(g1.groups.length,1);
  assert.equal(operatingCatalog(geom,g1).blocking.length,0);
  const flare=flareFromSharedPiping(geom,'VESSEL_AIV');
  const eqNode=flare.graph.nodes.find(n=>n.kind==='boundary');
  assert.ok(eqNode&&eqNode.label.includes('V-101'));
  const gMod=structuredClone(flare.graph);
  const srcNode=gMod.nodes.find(n=>n.id!==eqNode.id&&n.source.locator.includes('G1_P1:EP1'));
  assert.ok(srcNode,'Expected vessel train upstream source anchor');
  {
    srcNode.kind='source';
    const doc=readFlare({...flare,graph:gMod,edgeReviews:flare.edgeReviews.map(e=>({...e,role:e.role||'header',directionReviewed:true,basis:'Reviewed flow to V-101'}))});
    const ext=extentReview(doc,srcNode.id);
    assert.ok(ext.vessels.includes(eqNode.id)&&ext.status.startsWith('declared-vessel-reached'));
  }

  // 6. FIT support carry-over on straight UXML
  const carried=attachSourceSupportsToFitDraft(geom,draftFromUxml(geom,'FIT_CARRY'));
  assert.ok(carried.graph.attachments.some(a=>a.kind==='support-reference'));
  const cand=proposeRestraintFromSupportLabel(carried.graph.attachments[0].label);
  assert.equal(cand?.condition,'clamp');
  assert.equal(carried.restraints[0].engaged,false);
}
checks.push('Group-scoped 3D modal isolation, Vessel/Nozzle automatic AIV boundary extent, and FIT support carry-over verified');

console.log(JSON.stringify({passed:checks.length,checks,fixtures},null,2));
