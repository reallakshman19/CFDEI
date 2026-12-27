// Historical receipt custody only: no restoration as live engineering input.
import {currentDynamicReceipt,type DynamicReceipt} from './dynamicMatrixCase.ts';
const key='cfdei-r09-historical-receipts-v1',maxBytes=2_000_000,maxRecords=20;
export async function validateDynamicArchive(raw:string):Promise<DynamicReceipt[]>{
 if(new TextEncoder().encode(raw).length>maxBytes)throw Error('R09 history exceeds 2 MB');
 const entries=JSON.parse(raw);if(!Array.isArray(entries)||entries.length>maxRecords)throw Error('Invalid R09 historical receipt inventory');
 const seen=new Set<string>(),result:DynamicReceipt[]=[];
 for(const r of entries){
  if(!r||typeof r.canonicalInput!=='string'||!r.result||r.result.status!=='DIAGNOSTIC_ONLY'||r.result.engineeringQualified!==false)throw Error('Invalid R09 historical diagnostic status');
  const input=JSON.parse(r.canonicalInput),id=r.inputSha256+':'+r.outputSha256;
  if(input.request?.kind!==r.result.kind||seen.has(id)||!await currentDynamicReceipt(input,r))throw Error('R09 historical receipt checksum or scope mismatch');
  seen.add(id);result.push(r);
 }
 return result;
}
export async function readDynamicReceiptArchive():Promise<DynamicReceipt[]>{return validateDynamicArchive(localStorage.getItem(key)??'[]')}
export async function saveDynamicReceiptArchive(r:DynamicReceipt):Promise<void>{
 const before=localStorage.getItem(key),records=await validateDynamicArchive(before??'[]');
 await validateDynamicArchive(JSON.stringify([r]));
 if(records.some(x=>x.inputSha256===r.inputSha256&&x.outputSha256===r.outputSha256))return;
 const next=JSON.stringify([r,...records]);if(records.length>=maxRecords||new TextEncoder().encode(next).length>maxBytes)throw Error('R09 historical receipt archive full; export directly. Existing saved records retained.');
 if(localStorage.getItem(key)!==before)throw Error('R09 archive changed in another tab; retry');
 localStorage.setItem(key,next);
}
