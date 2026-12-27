import assert from 'node:assert/strict';
import {guideFixture} from './tk04-fixtures.mjs';
import {mapSourceSupports} from '../src/engineering/geometry/supportMapping.ts';
import {compileSupportGraphic} from '../src/engineering/geometry/supportGraphics.ts';
import {sourceSupportGraphic} from '../src/engineering/graphicMapping/sourceSupportGraphic.ts';
import {authoredSupportGraphicRows} from '../src/engineering/graphicMapping/authoredSupportGraphic.ts';
import {compileCfdeiSupportGraphic} from '../src/engineering/graphicMapping/cfdeiSupportGraphic.ts';
import {prepareAuthorMethodStatus} from '../src/engineering/uxml/authorMethodStatus.ts';
import {validateGuideAxisChoice,blankSupport,hasGuideAxisAlternatives} from '../src/workspace/spatialOperatingReview.ts';
import {createAuthorStore,isMethodOverlayCurrent} from '../src/engineering/uxml/directAuthoringStore.ts';
const views=['plan','front','side','iso'],cases=[];
const vectors=g=>g.irs.flatMap(ir=>ir.primitives.filter(p=>p.kind==='arrow').map(p=>p.dir));
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),xyz=p=>[p.x,p.y,p.z];
const near=(a,b,tol=1e-4)=>assert.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
function samePair(v,axis){assert.equal(v.length,2);near(dot(v[0],axis),-dot(v[1],axis));v.forEach(x=>near(Math.abs(dot(x,axis)),1))}
function checkGuide(theta,direction,reverse=false){
 const f=guideFixture(theta,{direction,reverse}),before=JSON.stringify(f.draft),row=mapSourceSupports(f.geometry)[0],rawBefore=JSON.stringify(row),t=theta*Math.PI/180;
 const choice=theta<1&&direction==='LATERAL',unresolved=theta<1&&direction==='LATERAL_2';
 const axis=direction==='LATERAL'?[0,1,0]:[-Math.cos(t),0,Math.sin(t)];
 const legacy=compileSupportGraphic(row);
 assert.equal(prepareAuthorMethodStatus(f.draft,'FIT').report.issues.some(i=>i.code==='SUPPORT_GUIDE_DIRECTION_REVIEW'),theta<1);
 for(const orientation of views){
  const source=compileCfdeiSupportGraphic(sourceSupportGraphic([row],orientation));
  const direct=compileCfdeiSupportGraphic({rows:authoredSupportGraphicRows(f.draft.supports[0].rows),start:f.origin,end:f.tip,odMm:100,orientation});
  for(const g of [source,direct]){
   assert.ok(g);
   if(choice||unresolved){
    assert.equal(vectors(g).length,0);assert.equal(g.irs[0].resolutionState,'REVIEW_DIRECTION_REQUIRED');assert.ok(g.warnings.some(w=>/requires review/.test(w)));
    assert.equal(g.irs[0].primitives.filter(p=>p.kind==='axis_cue').length,choice?2:0);
    if(choice&&['front','side'].includes(orientation))assert.match(g.svgInner,/data-axis-end-on="true"/);
   }else{samePair(vectors(g),axis);assert.equal(g.irs[0].resolutionState,'RESOLVED');assert.ok(!g.warnings.some(w=>/direction/.test(w)));}
  }
  if(choice||unresolved){assert.equal(legacy.primitives.filter(p=>p.kind==='arrow').length,0);assert.equal(legacy.warning,true);}
  else samePair(legacy.primitives.filter(p=>p.kind==='arrow').map(p=>xyz(p.direction)),axis);
  assert.equal(JSON.stringify(f.draft),before);assert.equal(JSON.stringify(row),rawBefore);
  cases.push({theta,direction,reverse,orientation,arrows:vectors(source).length,state:source.irs[0].resolutionState});
 }
}
for(const theta of [0,.9,1.1,20,24,90])checkGuide(theta,'LATERAL');
for(const theta of [1.1,20,90])checkGuide(theta,'LATERAL_2');
checkGuide(20,'LATERAL',true);checkGuide(20,'LATERAL_2',true);
// Source global bilateral and explicitly signed axial data, no guessing from a
// glyph or sign; reversed endpoints flip axial source sign only.
for(const reverse of [false,true]){
 for(const direction of ['AXIAL+','AXIAL-']){
  const f=guideFixture(90,{kind:'LINESTOP',direction,unilateral:true,reverse}),row=mapSourceSupports(f.geometry)[0];
  const source=compileCfdeiSupportGraphic(sourceSupportGraphic([row],'iso'));
  const direct=compileCfdeiSupportGraphic({rows:authoredSupportGraphicRows(f.draft.supports[0].rows),start:f.origin,end:f.tip,odMm:100,orientation:'iso'});
  for(const g of [source,direct]){assert.equal(vectors(g).length,1);near(dot(vectors(g)[0],[(reverse?-1:1)*(direction.endsWith('+')?1:-1),0,0]),1)}
  cases.push({kind:'signed axial',reverse,direction});
 }
 const f=guideFixture(90,{kind:'RESTRAINT',direction:'Y',frame:'GLOBAL',reverse}),row=mapSourceSupports(f.geometry)[0];
 for(const g of [compileCfdeiSupportGraphic(sourceSupportGraphic([row],'iso')),compileCfdeiSupportGraphic({rows:authoredSupportGraphicRows(f.draft.supports[0].rows),start:f.origin,end:f.tip,odMm:100,orientation:'iso'})]){
  samePair(vectors(g),[0,1,0]);assert.equal(g.irs[0].resolutionState,'RESOLVED');
 }
 // Missing sign is distinct from a declared bilateral row. The source's
 // unresolved axis cue may be displayed but supplies no reaction.
 const unresolved={...row,family:'SINGLE_AXIS_WARNING',unilateral:undefined,sourceDirectionQualified:false,sourceAxisCandidates:[],reactionDirections:[]};
 const warning=compileCfdeiSupportGraphic(sourceSupportGraphic([unresolved],'iso'));assert.equal(vectors(warning).length,0);assert.equal(warning.irs[0].resolutionState,'UNRESOLVED_SIGN');
 cases.push({kind:'bilateral versus unknown',reverse});
}
const verticalFixture=guideFixture(0),verticalSource=mapSourceSupports(verticalFixture.geometry)[0];
const row={id:verticalSource.rowId,nodeId:'J2',label:'Vertical source guide',source:verticalSource,directions:verticalSource.sourceAxisCandidates,anchor:false,added:false};
assert.ok(hasGuideAxisAlternatives(row));
const active={...blankSupport(),condition:'fixed',engagement:'engaged',basis:'Explicit reviewed one-direction assumption',axes:[0]};
validateGuideAxisChoice(row,active);validateGuideAxisChoice(row,{...active,axes:[1]});
assert.throws(()=>validateGuideAxisChoice(row,{...active,axes:[0,1]}),/exactly one/);
assert.throws(()=>validateGuideAxisChoice(row,{...active,axes:[]}),/exactly one/);
assert.throws(()=>validateGuideAxisChoice(row,{...active,axes:[0,0],independentGuideAxes:true}),/both explicit axes/);
assert.throws(()=>validateGuideAxisChoice(row,{...active,axes:[0,1],basis:'',independentGuideAxes:true}),/review basis/);
validateGuideAxisChoice(row,{...active,axes:[0,1],independentGuideAxes:true});
cases.push({kind:'source choice vs separately stated two-axis hypothesis'});
const f=guideFixture(20),draft=f.draft,store=createAuthorStore();store.getState().replaceDraft(draft,true);
const warningsDraft={...draft,profiles:draft.profiles.map(p=>({...p,metalDensity:null}))};
for(const method of ['FIT','FIP','AIV','SBC','TRANS','CAV_FLASH','TW']){
 const {overlay,report}=prepareAuthorMethodStatus(warningsDraft,method);
 assert.equal(report.method,method);assert.equal(report.methodChecks.length,method==='TW'?4:method==='SBC'?2:3);assert.ok(report.methodChecks.every(x=>x.status==='not_assessed'));
 assert.equal(overlay.status,'unknown');assert.match(overlay.summary,/no bound result/);
 const before=JSON.stringify(store.getState().draft),epoch=store.getState().epoch;
 store.getState().setActiveMethod(method);store.getState().setMethodOverlay(method,overlay,epoch);
 assert.ok(isMethodOverlayCurrent(store.getState().methodOverlays[method],draft.revision,epoch));assert.equal(JSON.stringify(store.getState().draft),before);
 cases.push({method,inputGroups:report.methodChecks.length,status:overlay.status});
}
const old=store.getState().epoch;store.getState().commit({...draft,name:'Edited name',revision:draft.revision+1},draft);
assert.deepEqual(store.getState().methodOverlays,{});store.getState().setMethodOverlay('FIT',prepareAuthorMethodStatus(draft,'FIT').overlay,old);assert.deepEqual(store.getState().methodOverlays,{});
store.getState().undo();assert.deepEqual(store.getState().methodOverlays,{});assert.ok(store.getState().epoch>old);
console.log(JSON.stringify({passed:cases.length+1,cases,staleEpochRejected:true}));
