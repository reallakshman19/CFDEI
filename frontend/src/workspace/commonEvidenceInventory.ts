import {inventoryRow,type Bundle} from './resultInventory.ts';
import type {CommonModel} from './commonSourceModel.ts';
import {type CommonOperatingDraft,type CommonEvidenceReceipt,commonDraftCurrent,activeCommonCase,isCommonEvidenceCurrent} from './commonOperatingEvidence.ts';
// Report counts as input evidence only. There is deliberately no method LOF,
// result 'CURRENT', risk band or automatically adopted previous worker result.
export function commonEvidenceInventory(model:CommonModel,draft:CommonOperatingDraft,receipt:CommonEvidenceReceipt|null):Bundle{
 const c=activeCommonCase(draft),same=commonDraftCurrent(draft,model),current=isCommonEvidenceCurrent(draft,model,receipt);
 const scope='Common model operating evidence only; no numerical or engineering method assessment';
 return {owner:'COMMON-evidence',documentId:receipt?.modelSha256??model.identity.modelSha256,graph:null,rows:[inventoryRow({family:'COMMON_EVIDENCE',documentId:receipt?.modelSha256??model.identity.modelSha256,caseId:c.id,objectId:'coverage',method:'COMMON_EVIDENCE',revision:'R07/1',scope,units:'Canonical source and SI input declarations',status:!same||receipt&&!current?'STALE':'UNASSESSED',reason:!same||receipt&&!current?'Source/working topology changed; re-adopt exact source and review again':receipt?'Sealed input review only; all mechanism engineering results unassessed':'No current sealed input review receipt',inputSha256:receipt?.inputSha256??null,quantities:receipt?[
  {key:'source_objects',value:receipt.output.objectCount,unit:null,basis:scope},
  {key:'included_objects',value:receipt.output.scopeCounts.included,unit:null,basis:scope},
  {key:'excluded_objects',value:receipt.output.scopeCounts.excluded,unit:null,basis:scope},
  {key:'unresolved_objects',value:receipt.output.scopeCounts.unresolved,unit:null,basis:scope},
  {key:'coverage_rows',value:receipt.output.entries.length,unit:null,basis:scope},
  {key:'engineering_results_assessed',value:0,unit:null,basis:'No method result adopted by common input review'}
 ]:[],series:[],warnings:['No source-linked legacy numerical receipt is promoted or summed.'],inputs:{identity:draft.identity,caseId:c.id,caseRevision:c.revision,sealedReview:receipt?{inputSha256:receipt.inputSha256,outputSha256:receipt.outputSha256,counts:receipt.output.counts,scopeCounts:receipt.output.scopeCounts}:null},raw:null})]};
}
