// R23 exact-source-bound diagnostic for the independently frozen batch only.
import {decodeExactLargeBatchXml} from "./largeAuthoring.ts";
import {normalizeGraph,UXML_PROFILE,type Source} from "../uxml/model.ts";
import {buildSourceSpatialTopology} from "../../workspace/sourceSpatialTopology.ts";
import {LARGE_AUTHOR_MAX_UXML_BYTES} from "../uxml/largeAuthoringRecipe.ts";
const FROZEN={
 1000:{sha:"22cdf17e6ee49567b4048423a07955e6f9b0b39a2527279af3f7c27955e07049",nodes:1101,edges:1100,supports:101,tees:29,components:941,bytes:3561822},
 5000:{sha:"c42b6cccc1b697cb10101b1b92030fb5085ecab4f67beeef36f4f392ff4df71f",nodes:5514,edges:5513,supports:514,tees:147,components:4705,bytes:17920239},
 10000:{sha:"b55580d9b22d0e44e506f3893e3fc4fd32040e15974fd3a8dd664e6969256d2a",nodes:11029,edges:11028,supports:1029,tees:294,components:9411,bytes:35949605}
} as const;
export const AUTHORED_AIV_TIERS=[1000,5000,10000] as const;
export type AuthoredAivInput={tier:typeof AUTHORED_AIV_TIERS[number];reviewed:boolean;caseId:"SYNTHETIC-AUTHORED-AIV";group:"BRANCHES-TO-TRUNK-END"};
const BASIS="Independent frozen synthetic authoring geometry";
const fail=(s:string):never=>{throw Error(s)};
const sha=async(x:Uint8Array<ArrayBuffer>)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",x)),v=>v.toString(16).padStart(2,"0")).join("");
const encode=(s:string)=>new TextEncoder().encode(s);
export async function authoredAivRouteReceipt(input:AuthoredAivInput,bytes:Uint8Array<ArrayBuffer>,fileName:string){
 const start=performance.now();
 if(!input||input.reviewed!==true||input.caseId!=="SYNTHETIC-AUTHORED-AIV"||input.group!=="BRANCHES-TO-TRUNK-END"||!AUTHORED_AIV_TIERS.includes(input.tier))fail("Explicit exact-source synthetic case, direction and group review required");
 const expected=FROZEN[input.tier],sourceSha256=await sha(bytes);
 if(bytes.byteLength>LARGE_AUTHOR_MAX_UXML_BYTES||bytes.byteLength!==expected.bytes||sourceSha256!==expected.sha)fail("Source bytes do not match selected independently frozen authored UXML SHA; no arbitrary geometry adoption");
 const xml=new TextDecoder("utf-8",{fatal:true}).decode(bytes),raw=decodeExactLargeBatchXml(xml),revision=input.tier+expected.components+expected.supports+1;
 const source:Source={fileName,sha256:sourceSha256,sizeBytes:bytes.byteLength,profile:UXML_PROFILE,assumptions:[],unknownXml:[],synthetic:true},g=normalizeGraph(raw,source,"large-batch-"+input.tier,revision);
 if(g.exportLocks.length||g.diagnostics.length||g.supports.some(s=>!s.acceptedHost))fail("Exact source normalization/support evidence unresolved");
 const top=buildSourceSpatialTopology(g),n=top.nodes.length,m=top.edges.length;
 if(top.sourceSha256!==sourceSha256||n!==expected.nodes||m!==expected.edges||m!==n-1||n>12000||top.groups.length!==1||top.issues.length||top.repairs.length||g.supports.length!==expected.supports)fail("Exact physical source graph not the frozen connected tree");
 const nodeById=new Map(top.nodes.map((v,i)=>[v.id,i])),anchorToNode=new Map<string,number>();for(let i=0;i<n;i++)for(const a of top.nodes[i].anchors){if(anchorToNode.has(a))fail("Source anchor identity reused");anchorToNode.set(a,i);}
 const target=(a:string)=>anchorToNode.get(a)??fail("Exact target anchor absent: "+a);
 const rootAnchor="MAIN"+(expected.tees+1)+":EP2",pointAnchors=["T"+expected.tees+":EP2",rootAnchor],root=target(rootAnchor),caseId=input.caseId,group=input.group;
 const comp=new Map(g.components.map(c=>[c.id,c])),free=g.ports.filter(p=>p.connectsTo==="ENDPOINT"&&comp.get(p.componentId)?.kind!=="SUPPORT");
 const branchPorts=free.filter(p=>/^T\d+\.P\d+:PIPE_END_2$/.test(p.id)).sort((a,b)=>Number(a.id.match(/^T(\d+)/)?.[1])-Number(b.id.match(/^T(\d+)/)?.[1]));
 const inlet=free.find(p=>p.id==="MAIN1:PIPE_END_1"),rootPort=free.find(p=>p.anchorId===rootAnchor);
 if(!inlet||!rootPort||branchPorts.length!==expected.tees||free.length!==expected.tees+2)fail("Frozen physical endpoint/source inventory differs");
 const sourcePorts=[...branchPorts,inlet!],inventory=sourcePorts.map(p=>({sourceNodeId:top.nodes[target(p.anchorId)].id,sourceAnchorId:p.anchorId,sourcePortId:p.id,componentId:p.componentId,caseId,group,state:p===inlet?"inactive":"active",reviewed:true,sourcePwlDb:p===inlet?null:160,sourceBasis:p===inlet?"Explicit inactive synthetic trunk inlet":"Reviewed synthetic branch free-end source label, not device calculation",sourceSha256}));
 if(new Set(inventory.map(s=>s.sourceNodeId)).size!==inventory.length)fail("Duplicate source node identity");
 // Exact physical edge orientation from independently declared synthetic case toward trunk-end.
 // Graph is a connected tree; never infer arbitrary plant flow directions.
 const adj=Array.from({length:n},()=>[] as {to:number;edge:number}[]),edgeIds=new Set<string>();
 for(let k=0;k<m;k++){const e=top.edges[k],a=nodeById.get(e.from),b=nodeById.get(e.to);if(a===undefined||b===undefined||a===b||edgeIds.has(e.id)||!["PIPE_AXIS","TEE_LEG"].includes(e.kind)||!Number.isFinite(e.lengthMm)||e.lengthMm<=0)fail("Unexpected physical source edge");const A=top.nodes[a!].pointMm,B=top.nodes[b!].pointMm;if(Math.abs(Math.hypot(B.x-A.x,B.y-A.y,B.z-A.z)-e.lengthMm)>1e-6*Math.max(1,e.lengthMm))fail("Source physical straight edge length differs from coordinates");edgeIds.add(e.id);adj[a!].push({to:b!,edge:k});adj[b!].push({to:a!,edge:k});}
 const parent=new Int32Array(n).fill(-2),parentEdge=new Int32Array(n).fill(-1),distMm=new Float64Array(n),queue=new Int32Array(n);parent[root]=-1;queue[0]=root;let count=1,visits=0;
 for(let j=0;j<count;j++){const a=queue[j];for(const e of adj[a]){visits++;if(e.to===parent[a])continue;if(parent[e.to]!==-2)fail("Cycle/ambiguous route in source graph");parent[e.to]=a;parentEdge[e.to]=e.edge;distMm[e.to]=distMm[a]+top.edges[e.edge].lengthMm;queue[count++]=e.to;}}
 if(count!==n)fail("Disconnected source graph");
 const directed=top.edges.map(e=>({...e,sourceFrom:e.from,sourceTo:e.to,directedFrom:"",directedTo:"",directionReviewed:true,orientationBasis:"Reviewed synthetic branch-to-trunk-end case; no inferred plant flow"}));
 for(let i=0;i<n;i++)if(i!==root){const e=directed[parentEdge[i]];e.directedFrom=top.nodes[i].id;e.directedTo=top.nodes[parent[i]].id;}
 if(directed.some(e=>!e.directedFrom||!e.directedTo))fail("Incomplete source orientation inventory");
 let typedBytes=parent.byteLength+parentEdge.byteLength+distMm.byteLength+queue.byteLength;
 const points=pointAnchors.map(anchorId=>{const p=target(anchorId),desc=new Uint8Array(n);typedBytes+=desc.byteLength;desc[p]=1;for(let j=0;j<n;j++){const a=queue[j],par=parent[a];if(par>=0&&desc[par])desc[a]=1;}const P=top.nodes[p].pointMm;
  const routes=inventory.map(s=>{const i=nodeById.get(s.sourceNodeId)!,A=top.nodes[i].pointMm;
   if(s.state==="inactive")return {...s,status:"INACTIVE",distanceM:null,signedDeltaM:null,pointPwlDb:null,lof:null};
   if(!desc[i])return {...s,status:"UNASSESSED",distanceM:null,signedDeltaM:null,pointPwlDb:null,lof:null};
   return {...s,status:"UNIQUE_REVIEWED_GEOMETRY",distanceM:(distMm[i]-distMm[p])/1000,signedDeltaM:[(P.x-A.x)/1000,(P.y-A.y)/1000,(P.z-A.z)/1000],pointPwlDb:null,lof:null};});
  const active=routes.filter(r=>r.state==="active"),blocked=active.filter(r=>r.status!=="UNIQUE_REVIEWED_GEOMETRY");
  if(blocked.length||!active.length)fail("Incomplete synthetic reviewed source-to-point route inventory; no bounds");
  return {pointAnchorId:anchorId,pointNodeId:top.nodes[p].id,status:"REVIEWED_UNIQUE_ROUTES_ONLY",active:active.length,distanceBoundsM:[Math.min(...active.map(r=>r.distanceM!)),Math.max(...active.map(r=>r.distanceM!))],routes,pointPwlDb:null,lof:null};});
 // Retain actual source station IDs and oriented edge IDs; no geometry approximation.
 const working={sourceSha256,sourceRevision:top.sourceRevision,sourceFile:top.sourceFile,nodes:top.nodes,edges:directed,sourceLinks:top.sourceLinks,groups:top.groups};
 const topologySha256=await sha(encode(JSON.stringify(working))),inputSha256=await sha(encode(JSON.stringify({input,sourceSha256,basis:BASIS,topologySha256})));
 return {schema:"CFDEI-R23-AIV-authored-source-route/1",input,inputSha256,sourceSha256,sourceBytes:bytes.byteLength,sourceFile:fileName,recipeBasis:BASIS,topologySha256,working,counts:{authorJoints:input.tier,workingNodes:n,workingEdges:m,sourceRows:inventory.length,activeSources:branchPorts.length,points:points.length,supportRows:g.supports.length},inventory,points,parentNodeByIndex:Array.from(parent),parentEdgeByIndex:Array.from(parentEdge),typedBytes,visits,elapsedMs:performance.now()-start,engineeringQualified:false as const,pointPwlDb:null,lof:null,holds:["Exact verified synthetic batch bytes only; no arbitrary large imported/edited CAD or plant flow inference. Separate envelope 12,000 working nodes, existing authoring/AIV editor caps unchanged.","Orientation and source PWL labels are explicit synthetic evidence only; no gas device sizing, source attenuation, acoustic propagation, incoherent power sum, local stress, engineering LOF or plant qualification."]};
}
export type AuthoredAivReceipt=Awaited<ReturnType<typeof authoredAivRouteReceipt>>;
export function traceAuthoredAivRoute(r:AuthoredAivReceipt,sourceAnchorId:string,pointAnchorId:string){
 const point=r.points.find(p=>p.pointAnchorId===pointAnchorId),route=point?.routes.find(s=>s.sourceAnchorId===sourceAnchorId);if(!point||route?.status!=="UNIQUE_REVIEWED_GEOMETRY")fail("Select an exact active source and assessment anchor");
 const byId=new Map(r.working.nodes.map((v,i)=>[v.id,i]));let i=byId.get(route!.sourceNodeId)!,len=0,dx=0,dy=0,dz=0,steps=0;const edgeIds:string[]=[],stationRowIds:string[]=[];
 while(r.working.nodes[i].id!==point!.pointNodeId){if(++steps>r.working.nodes.length)fail("Trace cycle");const k=r.parentEdgeByIndex[i],j=r.parentNodeByIndex[i],e=r.working.edges[k];if(!e||j<0||e.directedFrom!==r.working.nodes[i].id||e.directedTo!==r.working.nodes[j].id)fail("Source next-hop identity mismatch");const A=r.working.nodes[i].pointMm,B=r.working.nodes[j].pointMm;len+=e.lengthMm;dx+=B.x-A.x;dy+=B.y-A.y;dz+=B.z-A.z;edgeIds.push(e.id);stationRowIds.push(...r.working.nodes[i].sourceSupports.map(s=>s.rowId));i=j;}
 stationRowIds.push(...r.working.nodes[i].sourceSupports.map(s=>s.rowId));
 const signedDeltaM=[dx/1000,dy/1000,dz/1000],distanceM=len/1000;if(Math.abs(distanceM-route!.distanceM!)>1e-8||signedDeltaM.some((x,k)=>Math.abs(x-route!.signedDeltaM![k])>1e-8))fail("Trace does not reconcile signed source route");
 return {sourceAnchorId,pointAnchorId,edgeIds,stationRowIds,distanceM,signedDeltaM};
}
