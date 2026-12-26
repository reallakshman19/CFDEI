import {inventoryRow,quantities,storedSeries,type Bundle} from './resultInventory.ts';
import {currentSharedFivReceipt,sharedFivContext,type SharedFivReceipt} from './sharedFiv.ts';
import {sharedFivSourceBinding,type SharedReach} from './sharedPipingGraph.ts';
import type {NetworkDocument} from './networkDocument.ts';
// Family FIP routes to the graph which hosts this separate FIV method. No
// aggregate FIP/FIV score. Only exact current binding can publish current data.
export function sharedFivRows(graph:NetworkDocument,reaches:SharedReach[],selectedEdge:string|undefined,r:SharedFivReceipt|null,sourceCurrent:boolean,blocked:boolean):Bundle{
 const scope='Selected explicitly reviewed hypothetical unsupported span; existing EI FIT screen only, not engineering acceptance';
 return {owner:'FIP-shared-FIV',documentId:graph.documentId,graph,rows:reaches.filter(reach=>reach.kind==='PIPE_AXIS'&&graph.edges.some(e=>e.id===reach.id)).map(reach=>{
  const edge=graph.edges.find(e=>e.id===reach.id),binding=sharedFivSourceBinding(reach);let eligible=false;
  try{if(sourceCurrent&&!blocked&&selectedEdge===reach.id){sharedFivContext(graph,edge,reach);eligible=true}}catch{/* source mismatch remains unassessed */}
  const current=eligible&&selectedEdge===reach.id&&currentSharedFivReceipt(graph,edge,reach,r),actual=current?r:null;
  return inventoryRow({family:'FIP',documentId:graph.documentId,caseId:'Shared FIV source scope',objectId:reach.id,method:'FIV_SHARED',revision:'CFDEI-shared-fiv-screen/2',scope,units:'canonical SI',status:actual?'CURRENT':'UNASSESSED',reason:actual?scope:eligible||sourceCurrent&&!blocked&&selectedEdge!==reach.id?'No current reviewed span/flow receipt':'Source identity or pending edit requires review / re-adoption',selection:{kind:'edge',id:reach.id},inputSha256:actual?.inputSha256??null,quantities:quantities(actual?.result.values??null,scope),series:storedSeries(actual?.result.series),warnings:actual?.result.warnings??[],inputs:{sourceBinding:binding??null,flow:actual?.inputs??null},raw:actual})
 })};
}
