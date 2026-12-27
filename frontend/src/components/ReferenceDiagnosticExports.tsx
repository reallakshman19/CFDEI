import {useEffect,useState} from 'react';
import {decodeSourceWorkspace,sourceStorageKey} from '../workspace/excitationSourceDraft';
import {readDynamicReceiptArchive} from '../workspace/referenceDiagnosticArchive';
import type {SourceReceipt} from '../workspace/excitationSources';
import type {DynamicReceipt} from '../workspace/dynamicMatrixCase';
import './excitationSourcePanel.css';
const download=(name:string,data:unknown)=>{const a=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
export default function ReferenceDiagnosticExports(){
 const [sources,S]=useState<SourceReceipt[]>([]),[matrices,M]=useState<DynamicReceipt[]>([]),[issues,I]=useState<string[]>([]);
 const refresh=async()=>{const next:SourceReceipt[]=[],errors:string[]=[];for(const mechanism of ['MECH','REC','RS'] as const){try{const raw=localStorage.getItem(sourceStorageKey(mechanism));if(raw)next.push(...decodeSourceWorkspace(raw,mechanism).inventory)}catch(e){errors.push(mechanism+': '+String(e))}}S(next);try{M(await readDynamicReceiptArchive())}catch(e){M([]);errors.push('R09: '+String(e))}I(errors)};
 useEffect(()=>{void refresh()},[]);
 return <details className="source-diagnostic" aria-label="Reference diagnostic receipt exports"><summary>Reference diagnostic exports ({sources.length} source · {matrices.length} matrix)</summary><p>Saved local historical snapshots only. Review-only source arithmetic and R09 bounded matrix diagnostics do not populate plant screening, LOF, engineering comparison or load-adoption rows. Local checksums are not independent authentication.</p>
 <button onClick={()=>void refresh()}>Refresh reference diagnostics</button>{issues.map(x=><p role="status" key={x}>{x}</p>)}
 {sources.map(r=><p key={r.sourceDigest}>{r.source.mechanism} · {r.source.caseId} · REVIEW ONLY · <code>{r.sourceDigest.slice(0,12)}</code> <button onClick={()=>download('cfdei-source-historical-'+r.sourceDigest.slice(0,12)+'.json',r)}>Export source receipt {r.sourceDigest.slice(0,8)}</button></p>)}
 {matrices.map(r=><p key={r.inputSha256+r.outputSha256}>R09 · {r.result.kind} · DIAGNOSTIC ONLY · <code>{r.inputSha256.slice(0,12)}</code> <button onClick={()=>download('cfdei-r09-historical-'+r.outputSha256.slice(0,12)+'.json',r)}>Export matrix receipt {r.outputSha256.slice(0,8)}</button></p>)}
 {!sources.length&&!matrices.length&&<p>No saved reference diagnostics in this browser. Evaluate and save or export in the source diagnostic panels first.</p>}</details>;
}
