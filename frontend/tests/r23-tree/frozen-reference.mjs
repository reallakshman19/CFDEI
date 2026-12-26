// Independently defined matched synthetic binary trees; no candidate import.
// Root is one prescribed-pressure terminal, node 1 is a genuine binary branch.
// At each split, sum(child areas) = incident area. All leaves are explicit
// positive real characteristic impedances; gas density/c constant; no reflection.
// Closed-form forward plane-wave result p=peak*exp(-i*2π*f*distance/c),
// U=p*A/(rho*c). Reference is orientation-aware and conserves real power.
import {createHash} from 'node:crypto';
export const counts=[1000,5000,10000];
export const gates=Object.freeze({pressureNormalizedAbs:1e-8,flowNormalizedAbs:1e-8,localNormalizedFlow:1e-7,localNormalizedPower:1e-7,globalNormalizedPower:1e-7,elapsedMsMax:60000,heapGrowthBytesMax:256*1024*1024});
const rho=1.2,c=360,area=.04,frequency_hz=67,peak=100,k=2*Math.PI*frequency_hz/c;
export function matchedTree(n){
 if(!counts.includes(n))throw Error('Frozen count unsupported');
 const parent=new Int32Array(n),childCount=new Int32Array(n),A=new Float64Array(n),distance=new Float64Array(n);
 parent[0]=-1;A[0]=area;
 for(let j=1;j<n;j++){parent[j]=j===1?0:Math.floor(j/2);childCount[parent[j]]++;}
 const edges=[],nodes=[],refs={nodes:{},edges:{}};let branchCount=0,maxDepth=0;const depth=new Int32Array(n);
 for(let j=0;j<n;j++){
  if(j){const p=parent[j],L=.19+(j%7)*.037;A[j]=A[p]/childCount[p];distance[j]=distance[p]+L;depth[j]=depth[p]+1;maxDepth=Math.max(depth[j],maxDepth);const reversed=j%3===0,id='E'+j,from='N'+(reversed?j:p),to='N'+(reversed?p:j);edges.push([id,from,to,L,A[j],rho,c]);const flow=(node)=>[peak*Math.cos(k*distance[node])*A[j]/(rho*c),-peak*Math.sin(k*distance[node])*A[j]/(rho*c)];refs.edges[id]={orientation:[from,to],U_from_m3_s:flow(reversed?j:p).map(x=>reversed?-x:x),U_to_m3_s:flow(reversed?p:j).map(x=>reversed?-x:x)};}
  const id='N'+j;nodes.push(j===0?{id,kind:'prescribed_pressure',pressure:[peak,0]}:childCount[j]===0?{id,kind:'impedance',impedance:[rho*c/A[j],0]}:{id,kind:'junction'});
  if(childCount[j]>1)branchCount++;
  refs.nodes[id]={pressure_pa:[peak*Math.cos(k*distance[j]),-peak*Math.sin(k*distance[j])]};
 }
 const input={mode:'forced_tree',phase:'gas',mean_flow_m_s:0,loss_model:'none',property_basis:'Frozen synthetic explicitly constant rho/c; exact split area conservation',boundary_basis:'Frozen synthetic prescribed root pressure and explicit matched passive terminal impedances',geometry_reviewed:true,boundary_reviewed:true,frequency_hz,nodes,edges};
 return {input,refs,branchCount,maxDepth,leafCount:nodes.filter(n=>n.kind==='impedance').length,referencePowerW:.5*peak*peak*area/(rho*c),pressureScale:peak,flowScale:peak*area/(rho*c),inputSha256:createHash('sha256').update(JSON.stringify(input)).digest('hex')};
}
