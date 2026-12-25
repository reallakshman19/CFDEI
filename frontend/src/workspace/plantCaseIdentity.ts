import type {BatchCase,BatchSource} from '../engineering/plantBatch.ts';
import type {CaseContext} from '../engineering/casePresentation.ts';
/** Same exact source row, method and sheet -> same manual working-case
 * identity. Does not import a result, alter the original source, or reuse a
 * prior calculation. SHA-256 rather than display text is the binding. */
export async function plantWorkingCaseContext(c:BatchCase,source:BatchSource):Promise<CaseContext>{
 if(!/^[a-f0-9]{64}$/.test(source.sha256)||!Number.isSafeInteger(c.row)||c.row<1||!c.method)throw Error('A valid source-bound row is required');
 const binding=JSON.stringify([source.sha256,source.sheet??'',c.row,c.id,c.lineId,c.method]);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(binding));
 const digest=Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
 return {id:'CASE-'+digest.slice(0,32).toUpperCase(),name:c.id.replace(/[\u0000-\u001f\u007f]/g,'').slice(0,120)};
}
