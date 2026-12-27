import assert from 'node:assert/strict';
import {compileCfdeiSupportGraphic} from '../src/engineering/graphicMapping/cfdeiSupportGraphic.ts';
import {sourceSupportGraphic} from '../src/engineering/graphicMapping/sourceSupportGraphic.ts';
import {normalizeRecordGapMm,resolveSupportProtocolRecord} from '../src/engineering/graphicMapping/supports.js';
const from={x:0,y:0,z:0},alongX={x:1000,y:0,z:0},alongZ={x:0,y:0,z:1000};
const input=(row,end=alongX,orientation='iso')=>({rows:[row],start:from,end,odMm:100,orientation});
const get=(row,end,view)=>{const x=compileCfdeiSupportGraphic(input(row,end,view));assert.ok(x);return x};
const arrows=x=>x.irs[0].primitives.filter(p=>p.kind==='arrow');
const rest=get({kind:'REST',gapMm:2,unilateral:true});assert.equal(arrows(rest).length,1);assert.deepEqual(arrows(rest)[0].dir,[0,0,1]);assert.deepEqual(arrows(rest)[0].tipMm,[0,0,-52]);
const guide=get({kind:'GUIDE',gapMm:0,unilateral:false});assert.equal(arrows(guide).length,2);assert.ok(arrows(guide).every(p=>!p.visualLaneApplied));
const vertical=get({kind:'GUIDE',gapMm:0,unilateral:false},alongZ);assert.equal(vertical.irs[0].frame.isVertical,true);assert.equal(arrows(vertical).length,4);
const stop=get({kind:'LINESTOP',gapMm:1,unilateral:true,orientation:{frame:'PIPE',direction:'AXIAL+'}});assert.equal(arrows(stop).length,1);assert.deepEqual(arrows(stop)[0].dir,[1,0,0]);assert.equal(arrows(stop)[0].visualLaneApplied,true);assert.equal(stop.irs[0].gap.visualGapSeparationMm,25);
const neg=get({kind:'LINESTOP',gapMm:0,unilateral:true,orientation:{frame:'PIPE',direction:'AXIAL-'}});assert.deepEqual(arrows(neg)[0].dir.map(v=>v||0),[-1,0,0]);
const both=get({kind:'LIMITSTOP',gapMm:0,unilateral:false});assert.equal(arrows(both).length,2);assert.ok(arrows(both).every(p=>p.visualLaneApplied));
const unsigned=get({kind:'RESTRAINT',gapMm:0,unilateral:false,orientation:{frame:'GLOBAL',direction:'X'}});assert.equal(unsigned.irs[0].resolutionState,'UNRESOLVED_SIGN');assert.equal(arrows(unsigned).length,0);assert.ok(unsigned.irs[0].primitives.some(p=>p.kind==='axis_cue'));
const noDir=get({kind:'LINESTOP',gapMm:0,unilateral:true});assert.equal(noDir.irs.length,0);assert.match(noDir.warnings.join(' '),/direction/);
const nullDirection=get({kind:'LINESTOP',gapMm:0,unilateral:true,orientation:{frame:'PIPE',direction:null}});assert.equal(nullDirection.irs.length,0);assert.match(nullDirection.warnings.join(' '),/direction/);
const wrongFrame=get({kind:'LINESTOP',gapMm:0,unilateral:true,orientation:{frame:'GLOBAL',direction:'AXIAL+'}});assert.equal(wrongFrame.irs.length,0);assert.match(wrongFrame.warnings.join(' '),/direction/);
const signConflict=get({kind:'LINESTOP',gapMm:0,unilateral:false,orientation:{frame:'PIPE',direction:'AXIAL+'}});assert.equal(signConflict.irs.length,0);assert.match(signConflict.warnings.join(' '),/direction/);
const generic=get({kind:'RESTRAINT',gapMm:0,unilateral:true});assert.equal(generic.irs.length,0);assert.match(generic.warnings.join(' '),/direction/);
const missingGap=get({kind:'GUIDE',gapMm:null,unilateral:false});assert.match(missingGap.warnings.join(' '),/gap is unknown/);
const spring=get({kind:'SPRINGHANGER',gapMm:0,unilateral:true});assert.equal(spring.irs[0].resolutionState,'WARNING_INCOMPLETE');assert.match(spring.warnings.join(' '),/Spring rate/);
const zeroSpring=get({kind:'SPRING',gapMm:0,unilateral:true,springRateNPerMm:0,travelMm:1,coldLoadN:1});assert.equal(zeroSpring.irs[0].resolutionState,'WARNING_INCOMPLETE');
const badOd=input({kind:'GUIDE',gapMm:0,unilateral:false});delete badOd.odMm;assert.equal(compileCfdeiSupportGraphic(badOd),null);assert.equal(compileCfdeiSupportGraphic(input({kind:'GUIDE'},from)),null);
const conflicting=get({kind:'REST',gapMm:0,unilateral:false});assert.equal(conflicting.irs.length,0);assert.match(conflicting.warnings.join(' '),/direction/);
assert.equal(normalizeRecordGapMm({gapMm:'1 in'}).gapMm,25.4);assert.equal(normalizeRecordGapMm({}).gapMm,0);assert.equal(normalizeRecordGapMm({gapMm:'28kN'}).gapMm,0);assert.equal(resolveSupportProtocolRecord({family:'SINGLE_AXIS',axis:'X'},{worldUp:[0,0,1]}).resolutionState,'UNRESOLVED_SIGN');
const q=input({kind:'ANCHOR',gapMm:null,unilateral:false}),before=JSON.stringify(q);const plan=compileCfdeiSupportGraphic({...q,orientation:'plan'}),front=compileCfdeiSupportGraphic({...q,orientation:'front'});assert.notEqual(plan.svgInner,front.svgInner);assert.equal(JSON.stringify(q),before);assert.match(plan.svgInner,/data-family="ANCHOR"/);
// Screen-space minimums must make arrowheads legible without changing the 3D
// protocol directions or source coordinates in any supported projection.
const projected=['plan','front','side','iso'].map(v=>get({kind:'GUIDE',gapMm:0,unilateral:false},alongX,v));
for(const g of projected)assert.deepEqual(g.irs,projected[0].irs);
assert.equal(projected[0].hostAxis.endOn,false);assert.equal(projected[2].hostAxis.endOn,true);
for(const g of projected){assert.ok(g.scale>0);assert.ok(g.svgInner.includes('data-kind="SUPPORT"'));}
const arrowPolygon=projected[0].svgInner.match(/<polygon points="([^"]+)"/);assert.ok(arrowPolygon);
const headXs=arrowPolygon[1].split(' ').map(p=>Number(p.split(',')[0]));assert.ok((Math.max(...headXs)-Math.min(...headXs))*projected[0].scale>=5.9,'plan arrowhead is not legible');
assert.match(projected[1].svgInner,/data-foreshortened="true"/);
const host={componentId:'P',segmentId:'SEG',odMm:100,tangent:{x:1,y:0,z:0}};const source={sourceKind:'GUIDE',host,gap:{state:'zero',mm:0},unilateral:false,rawAxis:'LATERAL',frame:'PIPE',sourceDirectionQualified:true,blockedMotionDirections:[],springRate:{},raw:{}};
assert.ok(sourceSupportGraphic([source],'iso'));assert.equal(sourceSupportGraphic([{...source,host:undefined}],'iso'),null);assert.equal(sourceSupportGraphic([source,{...source,host:{...host,segmentId:'OTHER'}}],'iso'),null);assert.equal(JSON.stringify(source.host),JSON.stringify(host));
// Preserve explicit axis evidence without inferring either a sign or boundary condition.
for(const [family,qualified] of [['AXIS_BILATERAL',true],['SINGLE_AXIS_WARNING',false]]){
 const row={...source,sourceKind:'RESTRAINT',family,frame:'GLOBAL',rawAxis:'X',sourceDirectionQualified:qualified,unilateral:false,warnings:[]};
 const recordBefore=JSON.stringify(row),display=compileCfdeiSupportGraphic(sourceSupportGraphic([row],'iso'));
 assert.equal(display.irs[0].resolutionState,'UNRESOLVED_SIGN');assert.equal(arrows(display).length,0);
 const cue=display.irs[0].primitives.find(p=>p.kind==='axis_cue');assert.deepEqual(cue.dir,[1,0,0]);assert.equal(cue.dashed,true);
 assert.ok(display.irs[0].primitives.some(p=>p.kind==='warning_badge'));assert.match(display.warnings.join(' '),/unresolved sign/);assert.equal(JSON.stringify(row),recordBefore);
}
const conflictRow={...source,sourceKind:'RESTRAINT',family:'SINGLE_AXIS_WARNING',frame:'GLOBAL',rawAxis:'X',sourceDirectionQualified:false,warnings:['Primary restraint kind differs from source support family; inspect before mapping']};
const conflictGraphic=compileCfdeiSupportGraphic(sourceSupportGraphic([conflictRow],'iso'));assert.equal(conflictGraphic.irs.length,0);assert.match(conflictGraphic.warnings.join(' '),/direction/);
const unknownAxis={...conflictRow,warnings:[],frame:'PIPE',rawAxis:'AXIAL'};const unknownGraphic=compileCfdeiSupportGraphic(sourceSupportGraphic([unknownAxis],'iso'));assert.equal(unknownGraphic.irs.length,0);
const start=performance.now();for(let i=0;i<500;i++)assert.ok(get({kind:'GUIDE',gapMm:i%2,unilateral:false}));const initialSupportCompileMs=performance.now()-start;
console.log(JSON.stringify({passed:'16 critical cases, 2 general projection and source immutability cases, exact-host guards',initial500SupportCompileMs:Number(initialSupportCompileMs.toFixed(2)),note:'Uncontrolled source-level measurement; browser render and picking require UI replay.'}));
