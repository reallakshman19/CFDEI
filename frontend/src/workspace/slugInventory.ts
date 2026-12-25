import {inventoryRow} from './resultInventoryCore.ts';
import type {Bundle,Quantity,Series,State} from './resultInventory.ts';
import {slugKey,type SlugDraft,type SlugReceipt,type Mode,type Bend} from './slugCandidate.ts';
export function slugRows(d:SlugDraft,mode:Mode,receipt:SlugReceipt|null,current:boolean,running:boolean,eligible:boolean,error:string):Bundle{
 let r=receipt,canonical:string|null=null;try{canonical=slugKey(d,mode)}catch{}
 if(r){try{const q=JSON.parse(r.canonicalInput);if(q.mode!==mode||q.caseId!==d.caseId||q.graph.documentId!==d.graph.documentId)r=null}catch{r=null}}
 const exact=!!r&&current&&r.canonicalInput===canonical;
 const status:State=running?'RUNNING':error&&!r?'INVALID':exact?'CURRENT':r?'STALE':eligible?'READY':'UNASSESSED';
 const scope=mode==='static'?'Declared signed static momentum-flux action only; no hydraulic or engineering LOF':'Sequential signed slug bend history; no concurrent resultant, no engineering LOF';
 // One row per actual bend only. A zero-bend route has a route receipt, not a fake bend.
 const bends=r?.result.bends??[],rows=(bends.length?bends:[null]).map((b:Bend|null)=>{
  const quantities:Quantity[]=b?[...['Fx','Fy','Fz'].map((k,i)=>({key:k,value:b.forceN[i]!,unit:'N',basis:'Signed declared action on pipe'})),{key:'magnitude',value:b.magnitudeN,unit:'N',basis:'Actual bend vector magnitude'},{key:'station',value:b.stationM,unit:'m',basis:'Physical station'},{key:'engineering_lof',value:null,unit:'1',basis:'Not assessed'}]:[];
  const series:Series[]=b?.history?['Fx','Fy','Fz'].map((k,i)=>({label:k+' signed slug history',x:b.history!.samples.map(s=>s.timeS),y:b.history!.samples.map(s=>s.forceN[i]!),xUnit:'s',yUnit:'N',basis:'Sequential model time; signed action on pipe'})):[];
  const id=b?.id??d.graph.nodes[0]?.id??'(route not defined)';
  return inventoryRow({family:'SLUG',documentId:d.graph.documentId,caseId:d.caseId||'(case not named)',objectId:id,method:'SLUG_'+mode,revision:'CFDEI-slug-candidate-receipt/1',scope,units:'SI | declared frame',status,reason:error||scope,selection:d.graph.nodes.some(n=>n.id===id)?{kind:'node',id}:undefined,inputSha256:r?.inputSha256??null,quantities,series,warnings:[],inputs:canonical?JSON.parse(canonical):{invalidDraft:true,documentId:d.graph.documentId,caseId:d.caseId},raw:r});
 });
 return {owner:'SLUG-'+mode,documentId:d.graph.documentId,graph:d.graph,rows};
}
