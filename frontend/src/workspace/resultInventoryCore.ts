import type {Bundle,Row} from './resultInventory.ts';
export const rowKey=(a:{family:string;documentId:string;caseId:string;objectId:string;method:string})=>JSON.stringify([a.family,a.documentId,a.caseId,a.objectId,a.method]);
export function sourceHashes(v:unknown){const out=new Set<string>(),stack=[v];let count=0;while(stack.length&&++count<=1e6){const x=stack.pop();if(!x||typeof x!=='object')continue;for(const [k,y] of Object.entries(x)){if(typeof y==='string'&&/^[a-f0-9]{64}$/.test(y)&&(/^(sourceSha256|sourceDigest|sourceSha|manifestSha256|controlledSourceReceiptSha256|wasmSha256|jsSha256|sourceReceiptSha256|stageSha256|sourceInputSha256)$/i.test(k)||k==='sha256'&&'locator'in x))out.add(y);if(typeof y==='object'&&y!==null)stack.push(y)}}return [...out].sort()}
export type RowDraft=Omit<Row,'key'|'attached'|'receiptStatus'|'sourceHashes'>;
export function inventoryRow(a:RowDraft):Row{return {...a,key:rowKey(a),attached:true,receiptStatus:a.raw?(a.status==='CURRENT'?'CURRENT':'HISTORICAL'):'NONE',sourceHashes:sourceHashes([a.inputs,a.raw])}}
export function reconcile(previous:Bundle|undefined,next:Bundle):Bundle{
 const old=new Map(previous?.rows.map(r=>[r.key,r])??[]),rows=next.rows.map(r=>{const p=old.get(r.key);old.delete(r.key);if(!r.raw&&p?.raw)return {...r,raw:p.raw,inputSha256:p.inputSha256,quantities:p.quantities,series:p.series,warnings:p.warnings,sourceHashes:[...new Set([...r.sourceHashes,...p.sourceHashes])],receiptStatus:'HISTORICAL' as const,status:r.status==='READY'||r.status==='UNASSESSED'?'STALE' as const:r.status};return r});
 // A replaced graph/case has no live inspector or current results. Preserve prior results separately only in explicit saved revisions, not in a second unbounded session register.
 return {...next,rows};
}
export const detached=(b:Bundle):Bundle=>({...b,rows:b.rows.map(r=>({...r,attached:false,status:r.raw?'STALE':'UNASSESSED',receiptStatus:r.raw?'HISTORICAL':'NONE',reason:'Workspace not mounted; saved evidence is historical.'}))});
