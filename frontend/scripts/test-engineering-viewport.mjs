import assert from 'node:assert/strict';
import {orthographic,fitViewport,zoomViewport,resizeViewport,projectNetwork,visibleLabels,sourceNetworkPoints,completePoints,topologySchematic,pointSegmentDistance} from '../src/workspace/engineeringViewport.ts';
const m=new Map([['A',{x:0,y:0,z:0}],['B',{x:0,y:0,z:4000}]]);
const original=JSON.stringify([...m]);let n=0;
for(const mode of ['iso','front','side','orbit']){const p=projectNetwork(m,mode);assert.ok(Math.hypot(p.get('A').x-p.get('B').x,p.get('A').y-p.get('B').y)>1);n++}
assert.deepEqual(orthographic({x:0,y:0,z:4},'plan'),{x:0,y:-0});n++;
assert.equal(JSON.stringify([...m]),original);n++;
for(const aspect of [0.5,1,2,3]){const b=fitViewport([{x:0,y:0},{x:100,y:300}],aspect);assert.ok(Math.abs(b.width/b.height-aspect)<1e-12);assert.ok(b.x<=0&&b.y<=0&&b.x+b.width>=100&&b.y+b.height>=300);n++}
const v={x:0,y:0,width:1000,height:500},a={x:213,y:122},z=zoomViewport(v,.4,a);assert.ok(Math.abs((a.x-v.x)/v.width-(a.x-z.x)/z.width)<1e-12);assert.ok(Math.abs((a.y-v.y)/v.height-(a.y-z.y)/z.height)<1e-12);n++;
const resize=resizeViewport(v,1.5);assert.equal(resize.width,v.width);assert.ok(Math.abs(resize.y+resize.height/2-(v.y+v.height/2))<1e-12);n++;
const labels=visibleLabels([{id:'low',x:100,y:100,text:'low priority',priority:10},{id:'selected',x:100,y:100,text:'selected',priority:100},{id:'separate',x:400,y:250,text:'separate',priority:10}],v,{width:1000,height:500});
assert.deepEqual([...labels].sort(),['selected','separate']);n++;
const d={nodes:[{id:'A',source:{sha256:'hash',revision:'0',locator:'Anchor A'}},{id:'B',source:{sha256:'wrong',revision:'0',locator:'Anchor B'}}]},g={source:{sha256:'hash'},revision:0,anchors:[{id:'A',pointMm:{x:0,y:0,z:0}},{id:'B',pointMm:{x:0,y:0,z:4000}}]};
const q=sourceNetworkPoints(d,g);assert.equal(q.size,1);assert.equal(completePoints(d,q),false);n++;
const layout=topologySchematic({nodes:[{id:"A"},{id:"B"},{id:"C"}],edges:[{from:"A",to:"B"}]});assert.equal(new Set([...layout.values()].map(x=>JSON.stringify(x))).size,3);n++;assert.equal(pointSegmentDistance({x:5,y:2},{x:0,y:0},{x:10,y:0}),2);n++;
console.log(JSON.stringify({checks:n,pass:n,presentationOnly:true}));
