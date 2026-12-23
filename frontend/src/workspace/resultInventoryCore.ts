import {inventoryMethodClass,referenceEvidence} from "./inventoryMethod.ts";
import type {Bundle,Row} from './resultInventory.ts';
export const rowKey=(a:{family:string;documentId:string;caseId:string;objectId:string;method:string})=>JSON.stringify([a.family,a.documentId,a.caseId,a.objectId,a.method]);
export function sourceHashes(v:unknown){const out=new Set<string>(),stack=[v];let count=0;while(stack.length&&++count<=1e6){const x=stack.pop();if(!x||typeof x!=='object')continue;for(const [k,y] of Object.entries(x)){if(typeof y==='string'&&/^[a-f0-9]{64}$/.test(y)&&(/^(sourceSha256|sourceDigest|sourceSha|manifestSha256|controlledSourceReceiptSha256|wasmSha256|jsSha256|sourceReceiptSha256|stageSha256|sourceInputSha256)$/i.test(k)||k==='sha256'&&'locator'in x))out.add(y);if(typeof y==='object'&&y!==null)stack.push(y)}}return [...out].sort()}
export type RowDraft=Omit<Row,'key'|'attached'|'receiptStatus'|'sourceHashes'>;
export function inventoryRow(a:RowDraft):Row{
 const historical=!!a.raw&&['STALE','RUNNING','READY','INVALID'].includes(a.status),raw=historical?a.raw as Record<string,unknown>:null;
 // A graph adapter may present a previous receipt on a newly edited graph.
 // The canonical receipt is the only defensible input basis without a prior
 // bound row; preserve present draft separately and never blend source sets.
 const receiptInput=raw?{canonicalReceiptInput:raw.canonicalInput??raw.engineeringKey??raw.canonical_input??raw.scenarioKey??null}:a.inputs;
 const methodClass=a.methodClass??inventoryMethodClass(a.method,a.scope),receiptStatus=a.raw?(a.status==="CURRENT"?"CURRENT":"HISTORICAL"):"NONE";
 const evidence=a.referenceEvidence??referenceEvidence((a.raw as Record<string,unknown>|null)?.validation_record,methodClass,a.inputSha256,receiptStatus);
 return {...a,methodClass,referenceEvidence:evidence,...(historical?{inputs:receiptInput,draftInputs:a.inputs,draftInputSha256:null,draftSourceHashes:sourceHashes(a.inputs)}:{}),key:rowKey(a),attached:true,receiptStatus,sourceHashes:sourceHashes([receiptInput,a.raw])}
}
export function reconcile(previous:Bundle|undefined,next:Bundle):Bundle{
 const old=new Map(previous?.rows.map(r=>[r.key,r])??[]),rows=next.rows.map(r=>{const p=old.get(r.key);old.delete(r.key);
 if(p?.raw&&(!r.raw||(r.receiptStatus==='HISTORICAL'&&p.inputSha256===r.inputSha256))){
   return {...r,raw:p.raw,inputs:p.inputs,inputSha256:p.inputSha256,quantities:p.quantities,series:p.series,warnings:p.warnings,sourceHashes:p.sourceHashes,referenceEvidence:p.referenceEvidence?{...p.referenceEvidence,receiptStatus:'HISTORICAL' as const}:null,
    draftInputs:r.draftInputs??r.inputs,draftInputSha256:r.raw?r.draftInputSha256??null:r.inputSha256,draftSourceHashes:r.draftSourceHashes??r.sourceHashes,
    receiptStatus:'HISTORICAL' as const,status:r.status==='READY'||r.status==='UNASSESSED'?'STALE' as const:r.status};
 }return r});
 // A replaced graph/case has no live inspector or current results. Preserve prior results separately only in explicit saved revisions, not in a second unbounded session register.
 return {...next,rows};
}
export const detached=(b:Bundle):Bundle=>({...b,rows:b.rows.map(r=>({...r,attached:false,status:r.raw?'STALE':'UNASSESSED',receiptStatus:r.raw?'HISTORICAL':'NONE',referenceEvidence:r.referenceEvidence?{...r.referenceEvidence,receiptStatus:r.raw?'HISTORICAL':'NONE'}:null,reason:'Workspace not mounted; saved evidence is historical.'}))});

export function attachReferenceValidation(b:Bundle,record:unknown,objectId?:string):Bundle{const rows=b.rows.map(r=>{if(objectId&&r.objectId!==objectId)return r;const e=referenceEvidence(record,r.methodClass??inventoryMethodClass(r.method,r.scope),r.inputSha256,r.receiptStatus);if(!e)return r;return {...r,referenceEvidence:e,sourceHashes:[...new Set([...r.sourceHashes,...sourceHashes(e.source)])].sort()}});return {...b,rows}}
