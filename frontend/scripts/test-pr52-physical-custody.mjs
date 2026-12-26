// Adversarial checks for exact physical edits and unknown-mass custody.
import assert from 'node:assert/strict';
import {blankAuthorDraft,addAuthorSupportRow,validateAuthorDraft,authorRawGraph,authoredExport} from '../src/engineering/uxml/pipingAuthoring.ts';
import {previewBranchInsertion} from '../src/engineering/uxml/cadAuthoring.ts';
import {directProfile,directRoute,directInline,directSplitPipe,directReversePipe,directReplaceComponent,emptyDirectDefaults} from '../src/engineering/uxml/directAuthoring.ts';

let base={...blankAuthorDraft(),name:'PR52 custody',basis:'Explicit independent validation'};
for(const [nps,od,wall,bore] of [['4',114.3,6.02,100],['2',60.3,3.91,50]])base=directProfile(base,{nps,schedule:'STD',od,wall,bore,rating:'300',facing:'RF',description:nps}).draft;
base=directRoute(base,{...emptyDirectDefaults(),line:'L1',profileId:'P1'},[{x:0,y:0,z:0},{x:2000,y:0,z:0}]);
const withMass=directReplaceComponent(base,'E1',{dryMassKg:20});
const component=(d,id)=>d.components.find(c=>c.id===id);
const rawWeight=(d,id)=>authorRawGraph(d,true).components.find(c=>c.id===id).rawAttributes.WEIGHT;

// A recorded entire-pipe weight does not certify a segment distribution.
for(const cut of [100,500,1000,1500,1900]){
 const s=directSplitPipe(withMass,'E1',cut);
 assert.match(s.warning,/mass was cleared/);
 assert.equal(component(s.draft,'E1').dryMassKg,null);
 assert.equal(component(s.draft,s.tailPipeId).dryMassKg,null);
 assert.equal(rawWeight(s.draft,'E1'),undefined);
 assert.equal(rawWeight(s.draft,s.tailPipeId),undefined);
 const xml=authoredExport(s.draft,true).xml;
 assert.ok(!xml.includes('DRY-MASS-KG="20"'));
 validateAuthorDraft(s.draft,true);
}
const unknown=directSplitPipe(base,'E1',500);assert.equal(unknown.warning,'');
for(const x of [0,.002,1999.998,2000,NaN])assert.throws(()=>directSplitPipe(base,'E1',x),/strictly inside/);

const flangeInserted=directInline(base,'E1',1000,{kind:'FLANGE',length:200,mass:null});
assert.equal(component(flangeInserted.draft,flangeInserted.id).dimensions.flangeThicknessMm,undefined);
assert.equal(component(flangeInserted.draft,flangeInserted.id).dimensions.flangeHubLengthMm,undefined);
const inserted=directInline(withMass,'E1',1000,{kind:'VALVE',length:200,mass:18});
assert.match(inserted.warning,/mass was cleared/);
assert.deepEqual(inserted.draft.components.filter(c=>c.kind==='PIPE').map(c=>c.dryMassKg),[null,null]);
assert.equal(component(inserted.draft,inserted.id).dryMassKg,18);
for(const kind of ['STRAINER','COUPLING','UNION','INSTRUMENT','FLANGE']){
 const replaced=directReplaceComponent(inserted.draft,inserted.id,{kind});
 const fitting=component(replaced,inserted.id);
 assert.equal(fitting.dryMassKg,null);
 assert.equal(fitting.from,component(inserted.draft,inserted.id).from);
 assert.equal(fitting.to,component(inserted.draft,inserted.id).to);
 assert.equal(rawWeight(replaced,inserted.id),undefined);
 if(kind==='FLANGE'){
  assert.equal(fitting.dimensions.flangeThicknessMm,undefined);
  assert.equal(fitting.dimensions.flangeHubLengthMm,undefined);
 }
 validateAuthorDraft(replaced,true);
}
const explicit=directReplaceComponent(inserted.draft,inserted.id,{kind:'STRAINER',dryMassKg:22});
assert.equal(rawWeight(explicit,inserted.id),22);
const same=directReplaceComponent(inserted.draft,inserted.id,{kind:'VALVE'});
assert.equal(component(same,inserted.id).dryMassKg,18);
const branch=previewBranchInsertion(withMass,{hostId:'E1',prefix:'B',stationMm:1000,runCenterMm:100,branchCenterMm:100,branchAxis:'Z+',secondaryProfileId:'P2',dryMassKg:7});
assert.match(branch.summary,/mass was cleared/);
assert.deepEqual(branch.draft.components.filter(c=>c.kind==='PIPE').map(c=>c.dryMassKg),[null,null]);
assert.equal(component(branch.draft,'B.TEE').dryMassKg,7);

for(const dir of ['AXIAL+','AXIAL-']){
 const d=addAuthorSupportRow(base,'S1','E1',500,{kind:'LINESTOP',unilateral:true,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null,orientation:{frame:'PIPE',direction:dir}});
 assert.throws(()=>directReversePipe(d,'E1'),/Signed pipe-frame/);
}
let hosted=directInline(base,'E1',300,{kind:'OLET',length:120,mass:3,secondaryProfileId:'P2',branchAxis:'Z+'}).draft;
hosted=directInline(hosted,'E1',1700,{kind:'OLET',length:120,mass:3,secondaryProfileId:'P2',branchAxis:'Z+'}).draft;
for(const [id,station] of [['S1',500],['S2',1500]])hosted=addAuthorSupportRow(hosted,id,'E1',station,{kind:'GUIDE',unilateral:false,gapMm:null,stiffnessNPerMm:null,springRateNPerMm:null,orientation:{frame:'PIPE',direction:'LATERAL'}});
const split=directSplitPipe(hosted,'E1',1000);
assert.deepEqual(split.draft.supports.map(x=>[x.id,x.hostPipeId,x.stationMm]),[['S1','E1',500],['S2',split.tailPipeId,500]]);
assert.deepEqual(split.draft.components.filter(x=>x.kind==='OLET').map(x=>[x.hostPipeId,x.hostStationMm]),[['E1',300],[split.tailPipeId,700]]);
assert.throws(()=>directSplitPipe(hosted,'E1',500+0.5e-6),/Hosted support/);
assert.throws(()=>directSplitPipe(hosted,'E1',1700),/Hosted outlet/);
const rev=directReversePipe(hosted,'E1');
assert.deepEqual(rev.supports.map(x=>x.stationMm),[1500,500]);
assert.deepEqual(rev.components.filter(x=>x.kind==='OLET').map(x=>x.hostStationMm),[1700,300]);
const geometryExport=authoredExport(base,true);
assert.equal(geometryExport.geometry.engineeringQualified,false);
const xml=geometryExport.xml;
for(const key of ['MATERIAL-DENSITY-KG-M3','TEMPERATURE-1','PRESSURE-1','FLUID-DENSITY-KG-M3'])assert.ok(!xml.includes(key));
assert.throws(()=>authoredExport(base),/geometry-only/);
console.log('PASS: 5 mass splits; 5 replacement kinds; inline/tee cutbacks; valid signed reverse; support/outlet transport, boundaries and geometry-only export');
