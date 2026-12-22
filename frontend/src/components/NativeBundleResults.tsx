import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {readExpectedJob,readNativeResult,type ExpectedJob,type ImportedNative} from '../engineering/nativeBundle';
import {MiniChart} from './MiniChart';
const RawHistoryPanel=lazy(()=>import('./RawHistoryPanel'));
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
const format=(n:unknown)=>typeof n==='number'&&Number.isFinite(n)?n.toPrecision(7):'Unresolved';
function download(name:string,bytes:Uint8Array){const url=URL.createObjectURL(new Blob([new Uint8Array(bytes)],{type:'application/octet-stream'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function chart(x:unknown,y:unknown){if(!Array.isArray(x)||!Array.isArray(y)||!x.length||x.length!==y.length||x.length>2e6)return null;const stride=Math.max(1,Math.ceil(x.length/1200));const xs:number[]=[],ys:number[]=[];for(let i=0;i<x.length;i++){if(typeof x[i]!=='number'||typeof y[i]!=='number'||!Number.isFinite(x[i])||!Number.isFinite(y[i])||y[i]<0||i&&x[i]<x[i-1])return null;if(i%stride===0){xs.push(x[i]);ys.push(y[i]);}}return {xs,ys};}
export default function NativeBundleResults({expected,onExpected,onPrepare}:{expected:ExpectedJob|null;onExpected:(j:ExpectedJob|null)=>void;onPrepare:()=>void}){
 const [data,setData]=useState<ImportedNative|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState('');const generation=useRef(0);
 useEffect(()=>()=>{generation.current++;},[]);
 async function selectJob(f:File){const id=++generation.current;setBusy(true);setData(null);setError('');onExpected(null);try{if(f.size>64*1024**2)throw Error('64 MiB ZIP limit');const j=await readExpectedJob(await f.arrayBuffer());if(id===generation.current)onExpected(j);}catch(e){if(id===generation.current)setError(String(e));}finally{if(id===generation.current)setBusy(false);}}
 async function selectResult(f:File){if(!expected)return;const id=++generation.current;setBusy(true);setData(null);setError('');try{if(f.size>64*1024**2)throw Error('64 MiB ZIP limit');const r=await readNativeResult(await f.arrayBuffer(),expected);if(id===generation.current)setData(r);}catch(e){if(id===generation.current)setError(String(e));}finally{if(id===generation.current)setBusy(false);}}
 const report=data?.report??{},bends=obj(report.bends),spectrum=obj(report.spectrum),firstAxis=obj(obj(obj(Object.values(bends)[0]).axes).fx);
 const series=Object.keys(bends).length?chart(firstAxis.freq_hz,firstAxis.psd_n2_hz):chart(spectrum.freq_hz,spectrum.psd_pa2_hz??spectrum.psd_mm2_hz);
 return <section className="result-section external-bundle" aria-label="External native job bundles"><h3>External job &amp; evidence (no server)</h3>
 <p>Prepare a job locally, run it explicitly on a compatible external machine, and bring back its results ZIP. Hash and identity checks establish file consistency, not native solver authenticity or engineering qualification. The external report uses existing external Python methods; a separate raw-history archive can be analyzed in a local worker below. No API or embedded code is executed during import.</p>
 <ol className="evidence-steps" aria-label="External evidence workflow">
  <li><strong>1 · Original job</strong><span>{expected?"Identity verified":"Prepare or select matching original ZIP"}</span></li>
  <li><strong>2 · Evidence archive</strong><span>Choose processed result ZIP (optional) or original raw histories below.</span></li>
  <li><strong>3 · Review and export</strong><span>Verify scope and signed axes; analyze raw data explicitly if required.</span></li>
 </ol>
 <div className="local-actions"><button onClick={onPrepare}>Prepare external native job</button><label className="local-file">Original job ZIP<input aria-label="Select original external job ZIP" type="file" accept=".zip" disabled={busy} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void selectJob(f);}}/></label>
 <label className="local-file">Optional processed result ZIP<input aria-label="Import external result ZIP" type="file" accept=".zip" disabled={busy||!expected} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)void selectResult(f);}}/></label><button disabled={busy||!expected} onClick={()=>{generation.current++;setData(null);setError('');onExpected(null);}}>Clear external job</button></div>
 {expected?<p data-external-expected>Expected job · {expected.lineId} · {expected.manifest.case_type} · {expected.manifest.synthetic_requested?'synthetic regression requested':'external native run requested'} · {expected.manifest.job_id}</p>:<p>Export a job here or select its original ZIP to bind the result identity. The browser does not trust a result archive on its own.</p>}
 {busy&&<p role="status">Verifying ZIP entry hashes and identity…</p>}{error&&<p role="alert" data-external-result-error>{error}</p>}
 {data&&<article data-external-imported><h4>Verified archive consistency · {data.manifest.run_kind==='SYNTHETIC_REGRESSION'?'Synthetic regression — NOT a native result':'Externally reported native run — NOT independently verified'}</h4>
 <p>Engineering qualified: <strong>No</strong> · Archive SHA-256 {data.archiveSha} · Mesh QA: {data.manifest.run_kind==='SYNTHETIC_REGRESSION'?'not performed':'external receipt; not independently repeated'}</p>
 {Object.keys(bends).length>0&&<table className="fluid-preview-table"><thead><tr><th>Region / axis</th><th>Static mean (N)</th><th>RMS (N)</th><th>Peak (Hz)</th></tr></thead><tbody>{Object.entries(bends).slice(0,64).flatMap(([name,b])=>['fx','fy','fz'].map(axis=>{const a=obj(obj(obj(b).axes)[axis]);return <tr key={name+axis}><td>{name} {axis.toUpperCase()}</td><td>{format(a.static_mean_n)}</td><td>{format(a.rms_n)}</td><td>{format(a.peak_freq_hz)}</td></tr>;}))}</tbody></table>}
 {data.manifest.case_type==='deadleg_fip_les'&&<p>Expected quarter-wave {format(report.expected_quarter_wave_hz)} Hz · observed peak {format(report.measured_peak_freq_hz)} Hz · RMS {format(report.p_rms_pa)} Pa · SPL {format(report.spl_db)} dB. No lock-in or safety verdict.</p>}
 {data.manifest.case_type==='thermowell_viv_fsi'&&<p>Observed peak tip {format(report.observed_peak_tip_resultant_mm)} mm · native RMS {format(report.native_window_rms_uy_mm)} mm · dominant response {format(report.dominant_response_hz)} Hz. No wet eigenmode or fatigue clearance.</p>}
 {series&&<div className="external-psd"><MiniChart title={Object.keys(bends).length?"Imported "+Object.keys(bends)[0]+" FX PSD (N²/Hz; display sampled)":data.manifest.case_type==="deadleg_fip_les"?"Imported closed-cap pressure PSD (Pa²/Hz; display sampled)":"Imported transverse displacement PSD (mm²/Hz; display sampled)"} xValues={series.xs} yValues={series.ys} xLabel="Hz" yLabel="PSD"/></div>}
 <div className="local-actions">{[...data.files].map(([name,bytes])=><button key={name} onClick={()=>download(name.split('/').pop()!,bytes)}>Download {name.split('/').pop()}</button>)}</div></article>}
 <Suspense fallback={<p>Loading local history tools…</p>}><RawHistoryPanel key={expected?.sha256??"none"} expected={expected}/></Suspense>
 </section>;
}
