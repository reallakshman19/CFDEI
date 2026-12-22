import {useEffect,useRef,useState} from 'react';
import {createNativeBundle,type ExpectedJob} from '../engineering/nativeBundle';
import type {LocalStl} from '../engineering/nativeLocalStl';
import {beginBrowserRun} from '../engineering/browserRuns';
export default function NativeBundleExport({request,stl,parsed,onExport,onResults}:{request:unknown;stl?:ArrayBuffer;parsed?:LocalStl;onExport:(e:ExpectedJob)=>void;onResults:()=>void}){
 const [confirmedStl,setConfirmedStl]=useState(false);useEffect(()=>setConfirmedStl(false),[stl]);
 const [ranks,setRanks]=useState('4'),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[error,setError]=useState('');const epoch=useRef(0),release=useRef<(()=>void)|null>(null);
 const signature=JSON.stringify(request);
 useEffect(()=>{epoch.current++;setMessage('');setError('');setBusy(false);release.current?.();release.current=null;return()=>{epoch.current++;release.current?.();release.current=null;};},[signature,stl,parsed,ranks]);
 async function make(){const id=++epoch.current;setBusy(true);setMessage('');setError('');release.current=beginBrowserRun();
  try{if(stl&&!confirmedStl)throw Error("Confirm the STL is a closed fluid-volume surface in metres before export.");const result=await createNativeBundle(JSON.parse(signature),Number(ranks),stl,parsed);if(id!==epoch.current)return;
   const url=URL.createObjectURL(new Blob([new Uint8Array(result.bytes)],{type:'application/zip'}));const a=document.createElement('a');a.href=url;a.download='cfdei-job-'+result.expected.manifest.job_id.slice(0,12)+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);onExport(result.expected);
   setMessage('Job ZIP exported · '+result.expected.manifest.job_id+' · '+result.bytes.length+' bytes. No native execution performed.');
  }catch(e){if(id===epoch.current)setError(e instanceof Error?e.message:String(e));}
  finally{if(id===epoch.current){release.current?.();release.current=null;setBusy(false);}}
 }
 return <section className="result-section external-bundle" aria-label="External job bundle export"><h3>Export external solver job</h3>
 <p>Prepare a portable, SHA-256 sealed job ZIP with this exact request, original STL if applicable, existing deck generators and templates, standalone Python runner, instructions and optional OpenFOAM container recipe. No login, native launch, or server connection. The external runner generates actual deck files when you explicitly request preparation; it can then run with installed native solvers. No native execution or plant qualification is performed here.</p>
 <label>External MPI ranks (1–16)<input aria-label="External MPI ranks" value={ranks} onChange={e=>setRanks(e.target.value)} inputMode="numeric"/></label>
 <p>{stl&&<label><input type="checkbox" checked={confirmedStl} onChange={e=>setConfirmedStl(e.target.checked)}/> I confirm the selected STL represents the internal fluid volume in metres (not the pipe metal exterior).</label>}</p>
 <div className="local-actions"><button disabled={busy} onClick={()=>void make()}>Export external job ZIP</button><button onClick={onResults}>Open external result import</button></div>
 {busy&&<p role="status">Checking local request and packaging source…</p>}
 {message&&<p data-external-job-export role="status">{message}</p>}
 {error&&<p data-external-job-error role="alert">{error}</p>}
 </section>;
}
