// Presentation-only adapter. A continuous route receipt is not a scalar FIT
// screening result and cannot be used as engineering LOF or adopted frequency.
import {inventoryRow} from './resultInventoryCore.ts';
import type {Bundle,State,Quantity} from './resultInventory.ts';
import {fitNetworkKey,type NetworkModalDraft,type NetworkModalReceipt} from './fitNetworkCandidate.ts';
export function fitNetworkRows(d:NetworkModalDraft,receipt:NetworkModalReceipt|null,current:boolean,running:boolean,eligible:boolean,error:string):Bundle{
 let r=receipt;
 if(r){try{const key=JSON.parse(r.canonicalInput);if(key.caseId!==d.caseId||key.graph.documentId!==d.graph.documentId)r=null}catch{r=null}}
 // Never trust a UI boolean alone. Recheck that the returned request belongs
 // to this exact document and operating case/review revision.
 let canonical:string|null=null;try{canonical=fitNetworkKey(d)}catch{}
 const exact=!!r&&current&&canonical===r.canonicalInput;
 const state:State=running?'RUNNING':error&&!r?'INVALID':exact?'CURRENT':r?'STALE':eligible?'READY':'UNASSESSED';
 const solution=r?.result.solution,mesh=solution?.mesh[solution.mesh.length-1],scope='Continuous collinear uniform one-plane modal diagnostic; no engineering LOF or amplitude';
 const quantities:Quantity[]=solution?[{key:'modeHz',value:solution.modeHz,unit:'Hz',basis:scope},{key:'lengthM',value:r!.result.lengthM,unit:'m',basis:scope},{key:'residual',value:solution.residual,unit:'1',basis:'Solver residual as returned'},{key:'convergence',value:solution.convergence,unit:'1',basis:'Returned refinement change'},{key:'engineering_lof',value:null,unit:'1',basis:'Not assessed by modal solver'}]:[];
 const objectId=d.graph.nodes[0]?.id??'(route not defined)';
 const row=inventoryRow({family:'FIT_NETWORK',documentId:d.graph.documentId,caseId:d.caseId||'(case not named)',objectId,method:'FIT_NETWORK_MODAL',revision:'CFDEI-fit-network-modal-receipt/1',scope,units:'SI | unit-peak normalized displacement',status:state,reason:error||(state==='CURRENT'?'Current continuous modal receipt; no scalar result inferred':scope),selection:d.graph.nodes.length?{kind:'node',id:objectId}:undefined,inputSha256:r?.inputSha256??null,quantities,series:mesh?[{label:'Stored first transverse normalized mode',x:mesh.nodesM,y:mesh.normalizedDisplacement,xUnit:'m',yUnit:'1',basis:'Normalized diagnostic mode only; not operating displacement'}]:[],warnings:solution?.warnings??[],inputs:canonical?JSON.parse(canonical):{invalidDraft:true,caseId:d.caseId,documentId:d.graph.documentId},raw:r});
 return {owner:'FIT-network-modal',documentId:d.graph.documentId,graph:d.graph,rows:[row]};
}
