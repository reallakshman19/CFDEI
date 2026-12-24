import assert from 'node:assert/strict';
import {createQuickFitRoute,blankQuickFit} from '../src/workspace/fitQuickRoute.ts';
import {calculateFitNetwork,prepareFitNetwork,fitNetworkKey,constructStraightCoordinates} from '../src/workspace/fitNetworkCandidate.ts';
import {measureUniqueRoute} from '../src/workspace/networkMeasure.ts';
const base=createQuickFitRoute({...blankQuickFit(),caseId:'IR03 directional control',basis:'Explicit fixed independent uniform model',lengths:'6,6',od:'.1683',wall:'.00711',young:'200000000000',density:'7850',mass:'filled',fluidDensity:'1000',localFrameAccepted:true,supports:[{condition:'pin',stiffness:''},{condition:'pin',stiffness:''},{condition:'pin',stiffness:''}]},'IR03-C');
const expected=2.438014073493,results=[];
for(const [axis,plane,orthogonal] of [[['1','0','0'],['0','1','0'],['0','0','1']],[['0','1','0'],['0','0','1'],['1','0','0']],[['0','0','1'],['1','0','0'],['0','1','0']]]){
 const d={...base,coords:constructStraightCoordinates(base,['0','0','0'],axis,'Independent rotated coordinate frame'),plane,reviewed:true};
 const middle=(condition,direction,stiffness='')=>({...d,restraints:d.restraints.map(r=>r.id==='S1'?{...r,condition,direction,stiffness}:r)});
 for(const [label,q,target] of [['orthogonal',middle('pin',orthogonal),expected],['parallel',middle('pin',plane),expected*4],['orthogonal spring',middle('spring',orthogonal,'1000000'),expected]]){const r=calculateFitNetwork(q);assert.ok(Math.abs(r.solution.modeHz-target)/target<.01);results.push({axis,plane,label,expected:target,actual:r.solution.modeHz,projection:r.directionProjection.find(x=>x.id==='S1')});}
 const parallel=middle('spring',plane,'1000'),oblique=middle('spring',plane.map((x,i)=>String((Number(x)+Number(orthogonal[i]))/Math.sqrt(2))),'2000');
 assert.ok(Math.abs(calculateFitNetwork(parallel).solution.modeHz-calculateFitNetwork(oblique).solution.modeHz)<1e-8);
 assert.throws(()=>prepareFitNetwork(middle('pin',oblique.restraints.find(x=>x.id==='S1').direction)),/oblique rigid/);
 assert.throws(()=>prepareFitNetwork(middle('clamp',plane)),/rotational clamp/);
}
const g=base.graph,manual=measureUniqueRoute(g,'N0','N2');assert.equal(manual.lengthM,12);const moved={...g,nodes:g.nodes.map(n=>({...n,position:{x:n.position.x*15,y:n.position.y+50}}))};assert.deepEqual(measureUniqueRoute(moved,'N0','N2'),manual);assert.equal(fitNetworkKey({...base,graph:moved}),fitNetworkKey(base));assert.equal(measureUniqueRoute({...g,edges:g.edges.map(e=>({...e,lengthM:e.id==='E2'?null:e.lengthM}))},'N0','N2').status,'UNRESOLVED');assert.equal(measureUniqueRoute({...g,edges:[...g.edges,{id:'E3',from:'N0',to:'N2',label:'second path',lengthM:12}]},'N0','N2').status,'AMBIGUOUS');assert.equal(measureUniqueRoute({...g,edges:g.edges.slice(0,1)},'N0','N2').status,'NO_PATH');
console.log(JSON.stringify({results,physicalMeasure:manual,refusals:6,scope:'Explicit single-plane directional projection; no 3D coupling or plant qualification'},null,2));
