// Sparse route-only diagnostic. Explicit straight-segment graph, no acoustic solver.
import {bindingSha256} from "../../workspace/sourceBindingDigest.ts";
export const AIV_SCALE_TIERS=[1000,5000,10000] as const;
type Vec=[number,number,number];
type Node={id:string;xyzM:Vec;kind:"source"|"junction"|"assessment"};
type Edge={id:string;from:string;to:string;lengthM:number;directionReviewed:boolean;basis:string};
type Source={id:string;caseId:string;group:string;state:"active"|"inactive"|"unknown";reviewed:boolean;pwlDb:number|null;operatingBasis:string;pwlBasis:string};
export type RouteGraph={caseId:string;group:string;nodes:Node[];edges:Edge[];sources:Source[];pointIds:string[]};
export type AivScaleInput={fixture:"R23-synthetic-branched-AIV-route";nodes:number;reviewed:boolean};
const fail=(s:string):never=>{throw Error(s)};
const goodText=(s:unknown)=>typeof s==="string"&&s.trim().length>0&&s.length<=500;
const isId=(s:unknown):s is string=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,80}$/.test(s);
export const aivScaleInputDigest=(i:AivScaleInput)=>bindingSha256(JSON.stringify([i.fixture,i.nodes,i.reviewed]));
export function fixtureGraph(n:number):RouteGraph{
 if(!AIV_SCALE_TIERS.includes(n as typeof AIV_SCALE_TIERS[number]))fail("Only declared 1,000/5,000/10,000 physical node tiers");
 const b=n/2,caseId="SYNTHETIC-CASE",group="EXPLICIT-ROUTE-GROUP",nodes:Node[]=[],edges:Edge[]=[],sources:Source[]=[];
 for(let i=0;i<b;i++){
  nodes.push({id:"T"+i,xyzM:[2*i,0,0],kind:i>=b-2?"assessment":"junction"},{id:"L"+i,xyzM:[2*i,i%2===0?3:-3,0],kind:"source"});
  edges.push({id:"B"+i,from:"L"+i,to:"T"+i,lengthM:3,directionReviewed:true,basis:"Synthetic directed branch straight centreline"});
  if(i<b-1)edges.push({id:"H"+i,from:"T"+i,to:"T"+(i+1),lengthM:2,directionReviewed:true,basis:"Synthetic directed header straight centreline"});
  const active=i%10!==0&&i<b-2;
  sources.push({id:"L"+i,caseId,group,state:active?"active":"inactive",reviewed:true,pwlDb:active?160+i%4:null,operatingBasis:"Declared synthetic source case, not measured device operation",pwlBasis:active?"Synthetic raw source PWL label, not calculated acoustics":"Explicitly inactive"});
 }
 return {caseId,group,nodes,edges,sources,pointIds:["T"+(b-2),"T"+(b-1)]};
}
type Route={sourceId:string;pointId:string;state:"unique"|"inactive"|"ambiguous"|"disconnected"|"unassessed";distanceM:number|null;signedDeltaM:Vec|null;sourcePwlDb:number|null;reason:string};
export async function qualifyRoutes(graph:RouteGraph){
 const start=performance.now(),n=graph.nodes.length,m=graph.edges.length;
 if(!isId(graph.caseId)||!isId(graph.group)||n<2||n>10000||m>20000||!graph.pointIds.length||graph.pointIds.length>4)fail("Bounded explicit graph and case/group required");
 const byId=new Map<string,number>();graph.nodes.forEach((v,i)=>{if(!isId(v.id)||byId.has(v.id)||!["source","junction","assessment"].includes(v.kind)||!Array.isArray(v.xyzM)||v.xyzM.length!==3||v.xyzM.some(x=>!Number.isFinite(x)||Math.abs(x)>1e6))fail("Invalid or duplicate physical node");byId.set(v.id,i)});
 const head=new Int32Array(n).fill(-1),next=new Int32Array(m),from=new Int32Array(m),to=new Int32Array(m),indegree=new Int32Array(n),q=new Int32Array(n),edgeIds=new Set<string>();
 graph.edges.forEach((e,k)=>{const a=byId.get(e.from),b=byId.get(e.to);if(!isId(e.id)||edgeIds.has(e.id)||a===undefined||b===undefined||a===b||e.directionReviewed!==true||!goodText(e.basis))fail("Explicit unique, reviewed directed edge required");const A=graph.nodes[a!].xyzM,B=graph.nodes[b!].xyzM,len=Math.hypot(B[0]-A[0],B[1]-A[1],B[2]-A[2]);if(!Number.isFinite(e.lengthM)||!(e.lengthM>0)||Math.abs(e.lengthM-len)>1e-10*Math.max(1,len))fail("Declared straight centreline length conflicts with XYZ geometry");edgeIds.add(e.id);from[k]=a!;to[k]=b!;next[k]=head[a!];head[a!]=k;indegree[b!]++});
 let front=0,back=0,edgeVisits=0;for(let i=0;i<n;i++)if(indegree[i]===0)q[back++]=i;
 while(front<back){const a=q[front++];for(let k=head[a];k>=0;k=next[k]){edgeVisits++;if(--indegree[to[k]]===0)q[back++]=to[k]}}
 if(back!==n)fail("Directed cycle/unresolved topology: no reviewed route inventory");
 const sourceIds=graph.nodes.filter(v=>v.kind==="source").map(v=>v.id),pointIds=graph.nodes.filter(v=>v.kind==="assessment").map(v=>v.id);
 const inventory=new Map(graph.sources.map(s=>[s.id,s]));
 if(!sourceIds.length||inventory.size!==graph.sources.length||inventory.size!==sourceIds.length||sourceIds.some(id=>!inventory.has(id)))fail("Complete unique physical source inventory required");
 if(new Set(graph.pointIds).size!==graph.pointIds.length||pointIds.length!==graph.pointIds.length||graph.pointIds.some(id=>!pointIds.includes(id)))fail("Complete unique target inventory required");
 let typedBytes=head.byteLength+next.byteLength+from.byteLength+to.byteLength+indegree.byteLength+q.byteLength;
 const points=graph.pointIds.map(pointId=>{
  const target=byId.get(pointId)!,paths=new Uint8Array(n),dist=new Float64Array(n),dx=new Float64Array(n),dy=new Float64Array(n),dz=new Float64Array(n),nextEdge=new Int32Array(n).fill(-1);paths[target]=1;
  typedBytes+=paths.byteLength+dist.byteLength+dx.byteLength+dy.byteLength+dz.byteLength+nextEdge.byteLength;
  for(let j=n-1;j>=0;j--){const a=q[j];if(a===target)continue;for(let k=head[a];k>=0;k=next[k]){
    edgeVisits++;const b=to[k],p=paths[b];if(!p)continue;
    if(paths[a]===0&&p===1){paths[a]=1;nextEdge[a]=k;dist[a]=graph.edges[k].lengthM+dist[b];const A=graph.nodes[a].xyzM,B=graph.nodes[b].xyzM;dx[a]=B[0]-A[0]+dx[b];dy[a]=B[1]-A[1]+dy[b];dz[a]=B[2]-A[2]+dz[b];}
    else{paths[a]=2;nextEdge[a]=-1;}
   }}
  const routes:Route[]=graph.sources.map(s=>{
   const a=byId.get(s.id)!,base={sourceId:s.id,pointId,distanceM:null,signedDeltaM:null,sourcePwlDb:typeof s.pwlDb==="number"&&Number.isFinite(s.pwlDb)?s.pwlDb:null};
   if(s.caseId!==graph.caseId||s.group!==graph.group||s.reviewed!==true||!goodText(s.operatingBasis)||!goodText(s.pwlBasis)||!["active","inactive"].includes(s.state))return {...base,state:"unassessed",reason:"Unknown or unreviewed source/case/group provenance"};
   if(s.state==="inactive")return s.pwlDb===null?{...base,state:"inactive",reason:"Explicit inactive source, not zero dB"}:{...base,state:"unassessed",reason:"Inactive source contains conflicting PWL declaration"};
   if(typeof s.pwlDb!=="number"||!Number.isFinite(s.pwlDb))return {...base,state:"unassessed",reason:"Raw source PWL missing"};
   if(paths[a]!==1)return {...base,state:paths[a]===0?"disconnected":"ambiguous",reason:paths[a]===0?"No directed route":"Multiple directed routes, no inferred shortest path"};
   return {...base,state:"unique",distanceM:dist[a],signedDeltaM:[dx[a],dy[a],dz[a]],reason:"Unique reviewed route geometry; no acoustic propagation"};
  });
  const unique=routes.filter(r=>r.state==="unique"),blocked=routes.filter(r=>r.state!=="unique"&&r.state!=="inactive"),state=blocked.length||!unique.length?"UNASSESSED":"REVIEWED_UNIQUE_ROUTES_ONLY";
  return {pointId,state,activeUniqueRoutes:unique.length,blocked:blocked.length,distanceBoundsM:state==="REVIEWED_UNIQUE_ROUTES_ONLY"?[Math.min(...unique.map(r=>r.distanceM!)),Math.max(...unique.map(r=>r.distanceM!))]:null,pointPwlDb:null,lof:null,routes,nextEdgeByNode:Array.from(nextEdge)};
 });
 const graphHash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(graph)));
 return {schema:"CFDEI-R23-AIV-route-scale/1" as const,graph,graphSha256:Array.from(new Uint8Array(graphHash),v=>v.toString(16).padStart(2,"0")).join(""),counts:{nodes:n,edges:m,sources:sourceIds.length,points:pointIds.length},points,typedBytes,edgeVisits,elapsedMs:performance.now()-start,engineeringQualified:false as const,pointPwlDb:null,lof:null,holds:["Synthetic explicit branched straight-segment geometry, not authored UXML or hydraulic network. Existing authoring and AIV editor limits remain unchanged.","Raw source PWL labels are not propagated or summed. No attenuation, reflections, acoustic domain solver, fatigue LOF or plant qualification. Route distance bounds are geometric, not acoustic energy bounds."]};
}
export type RouteScaleResult=Awaited<ReturnType<typeof qualifyRoutes>>;
export function traceRoute(result:RouteScaleResult,sourceId:string,pointId:string){
 const p=result.points.find(x=>x.pointId===pointId),r=p?.routes.find(x=>x.sourceId===sourceId);if(!p||r?.state!=="unique")fail("Select a uniquely reviewed active route");
 const ids=new Map(result.graph.nodes.map((v,i)=>[v.id,i]));let cur=sourceId,distanceM=0,delta:Vec=[0,0,0],steps=0;const edgeIds:string[]=[];
 while(cur!==pointId){const i=ids.get(cur),k=i===undefined?-1:p!.nextEdgeByNode[i],e=result.graph.edges[k];if(++steps>result.graph.nodes.length||!e||e.from!==cur)fail("Route next-hop trace inconsistent");const a=result.graph.nodes[ids.get(cur)!].xyzM,b=result.graph.nodes[ids.get(e.to)!].xyzM;for(let j=0;j<3;j++)delta[j]+=b[j]-a[j];distanceM+=e.lengthM;edgeIds.push(e.id);cur=e.to;}
 if(Math.abs(distanceM-r!.distanceM!)>1e-9||delta.some((v,i)=>Math.abs(v-r!.signedDeltaM![i])>1e-9))fail("Signed trace disagrees with unique route receipt");
 return {sourceId,pointId,distanceM,signedDeltaM:delta,edgeIds};
}
export async function runAivScale(input:AivScaleInput){
 if(input.fixture!=="R23-synthetic-branched-AIV-route"||input.reviewed!==true)fail("Explicit fixed synthetic graph review required");
 const result=await qualifyRoutes(fixtureGraph(input.nodes));return {...result,input,inputSha256:aivScaleInputDigest(input)};
}
