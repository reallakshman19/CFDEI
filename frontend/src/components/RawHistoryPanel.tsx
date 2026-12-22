import {useEffect,useRef,useState} from 'react';
import type {ExpectedJob} from '../engineering/nativeBundle';
import type {Analysis,Settings} from '../engineering/history/analysis';
import {beginBrowserRun} from '../engineering/browserRuns';
import {MiniChart} from './MiniChart';
const fmt=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)?x.toPrecision(7):'Unresolved';
const obj=(x:unknown):Record<string,unknown>=>x&&typeof x==='object'&&!Array.isArray(x)?x as Record<string,unknown>:{};
type Summary={sha:string;runKind:string;segments:number;caseType:string;settings:Settings};
function download(name:string,body:string){const url=URL.createObjectURL(new Blob([body],{type:'application/octet-stream'})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function sampled(x:unknown,y:unknown){if(!Array.isArray(x)||!Array.isArray(y)||x.length!==y.length||!x.length||x.length>32768)return null;const step=Math.max(1,Math.ceil(x.length/1200)),xs:number[]=[],ys:number[]=[];for(let i=0;i<x.length;i++){if(!Number.isFinite(x[i])||!Number.isFinite(y[i])||y[i]<0)return null;if(i%step===0){xs.push(x[i]);ys.push(y[i]);}}return {xs,ys};}
export default function RawHistoryPanel({expected}:{expected:ExpectedJob|null}){
 const [file,setFile]=useState<File|null>(null),[summary,setSummary]=useState<Summary|null>(null),[settings,setSettings]=useState<Settings|null>(null),[result,setResult]=useState<Analysis|null>(null),[status,setStatus]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[progress,setProgress]=useState<{completed:number;total:number}|null>(null);
 const [plotRegion,setPlotRegion]=useState(''),[plotAxis,setPlotAxis]=useState('fx');
 const gen=useRef(0),worker=useRef<Worker|null>(null),release=useRef<(()=>void)|null>(null);
 function stop(){gen.current++;worker.current?.terminate();worker.current=null;release.current?.();release.current=null;setBusy(false);setProgress(null);}
 useEffect(()=>()=>{gen.current++;worker.current?.terminate();release.current?.();},[]);
 async function start(f:File,kind:'verify'|'analyze',s?:Settings){
  stop();setError('');setResult(null);setStatus(kind==='verify'?'Verifying raw archive…':'Analyzing raw histories…');setBusy(true);const id=gen.current;
  try{if(!expected||f.size>32*1024**2)throw Error('Select the original job first; raw archive limit 32 MiB');const buffer=await f.arrayBuffer();if(id!==gen.current)return;
   const w=new Worker(new URL('../engineering/history/historyWorker.ts',import.meta.url),{type:'module'});worker.current=w;release.current=beginBrowserRun();
   w.onmessage=e=>{const m=e.data;if(m.id!==id||id!==gen.current)return;if(m.kind==='progress'){setProgress({completed:m.completed,total:m.total});setStatus(m.stage);return;}
    if(m.kind==='verified'){setSummary(m.summary);setSettings(m.summary.settings);setStatus('Raw archive verified. Review settings and explicitly analyze.');}
    else if(m.kind==='completed'){setResult(m.result);setStatus('Browser history analysis complete');}
    else if(m.kind==='error'){setError(m.error);setStatus('Not assessed');}stop();
   };
   w.onerror=e=>{if(id===gen.current){setError(e.message||'Local history worker failed');setStatus('Not assessed');stop();}};w.postMessage({id,kind,buffer,expected,settings:s},[buffer]);
  }catch(e){if(id===gen.current){setError(String(e));setStatus('Not assessed');stop();}}
 }
 function choose(f:File){setFile(f);setSummary(null);setSettings(null);void start(f,'verify');}
 function edit(s:Settings){stop();setSettings(s);setResult(null);setError('');setStatus('Settings changed. Previous result invalidated; analyze explicitly.');}
 const numberValue=(v:number)=>Number.isFinite(v)?v:'';
 const spec=result?.report??{},bends=obj(spec.bends),regions=Object.keys(bends),region=regions.includes(plotRegion)?plotRegion:regions[0],first=obj(obj(obj(bends[region]).axes)[plotAxis]),sp=obj(spec.spectrum),series=regions.length?sampled(first.freq_hz,first.psd_n2_hz):sampled(sp.freq_hz,sp.psd_pa2_hz??sp.psd_mm2_hz);
 const momentRows=Object.entries(bends).flatMap(([name,b])=>{const m=obj(obj(b).moments_at_recorded_origin);return Array.isArray(m.static_mean_nm)&&Array.isArray(m.rms_nm)?['mx','my','mz'].map((a,i)=>({name,axis:a,mean:(m.static_mean_nm as unknown[])[i],rms:(m.rms_nm as unknown[])[i]})):[];});
 return <section className="result-section external-bundle" aria-label="Local raw history analysis"><h3>2B · Raw history archive and local analysis (browser worker)</h3>
  <p>Select the matching R8 raw-histories.zip after selecting the original job above. Exact raw bytes are verified; no native authenticity or plant qualification is implied. The prior external Python report stays separate. Recompute time-weighted mean/native RMS, conservative rate filtering, Welch PSD and force rotations with neutral dynamic loads. Cap pressure probe plus explicitly synchronized scalar probes; normalized CalculiX displacement only. No wet modal, fatigue or coupling qualification.</p>
  <div className="local-actions"><label className="local-file">Raw history ZIP<input aria-label="Import raw history ZIP" type="file" accept=".zip" disabled={!expected} onChange={e=>{const f=e.target.files?.[0];e.target.value='';if(f)choose(f);}}/></label><button disabled={!busy} onClick={()=>{stop();setResult(null);setStatus('Cancelled; no result adopted.');}}>Cancel history analysis</button>{file&&!summary&&!busy&&<button onClick={()=>void start(file,'verify')}>Verify raw history again</button>}</div>
  {summary&&settings&&<><p data-history-verified>{summary.runKind==='SYNTHETIC_REGRESSION'?'Synthetic history — NOT native':'Externally reported native history — unverified'} · {summary.segments} segments · SHA-256 {summary.sha}</p>
  <div className="local-fields"><label>History burn-in (s)<input aria-label="History burn-in (s)" value={numberValue(settings.burn_in_s)} onChange={e=>edit({...settings,burn_in_s:e.target.value===''?NaN:Number(e.target.value)})}/></label><label>History output rate (Hz)<input aria-label="History output rate (Hz)" value={numberValue(settings.target_fs_hz)} onChange={e=>edit({...settings,target_fs_hz:e.target.value===''?NaN:Number(e.target.value)})}/></label><label>History cutoff (Hz)<input aria-label="History cutoff (Hz)" value={numberValue(settings.lowpass_cutoff_hz)} onChange={e=>edit({...settings,lowpass_cutoff_hz:e.target.value===''?NaN:Number(e.target.value)})}/></label>
  {['elbow_fit_des','stl_spool_des'].includes(summary.caseType)&&(['rx_deg','ry_deg','rz_deg'] as const).map((k,i)=><label key={k}>History plant {['X','Y','Z'][i]} rotation (deg)<input aria-label={'History plant '+['X','Y','Z'][i]+' rotation (deg)'} value={numberValue(settings.plant_rotation_deg[k])} onChange={e=>edit({...settings,plant_rotation_deg:{...settings.plant_rotation_deg,[k]:e.target.value===''?NaN:Number(e.target.value)}})}/></label>)}</div>
  <div className="local-actions"><button disabled={busy||!file} onClick={()=>file&&void start(file,'analyze',settings)}>Analyze raw histories locally</button><button onClick={()=>edit(summary.settings)}>Restore original history settings</button></div></>}
  {status&&<p role="status" data-history-status>{status}</p>}{progress&&<progress aria-label="History worker completed" value={progress.completed} max={progress.total}/>}
  {error&&<p role="alert" data-history-error>{error}</p>}
  {result&&<article data-history-result><h4>Locally recomputed · {summary?.runKind==='SYNTHETIC_REGRESSION'?'Synthetic regression, NOT native':'Unverified external native history'} · engineering qualified: No</h4>
  <p data-history-axis-basis>{Object.keys(bends).length?"Signed force components in the selected plant XYZ axes; static mean and fluctuating RMS are separate.":"Observed scalar pressure or displacement in the declared native history basis."} Review units and origin before using any export.</p>
  <p>{result.samples} retained or observed samples · window {Array.isArray(spec.analysis_window_s)?spec.analysis_window_s.map(fmt).join(' – '):'unavailable'} s.</p>
  {Object.keys(bends).length>0&&<table className="fluid-preview-table"><thead><tr><th>Region / plant axis</th><th>Static mean (N)</th><th>Filtered RMS (N)</th><th>Native RMS (N)</th><th>Peak (Hz)</th></tr></thead><tbody>{Object.entries(bends).flatMap(([name,b])=>['fx','fy','fz'].map(ax=>{const a=obj(obj(obj(b).axes)[ax]);return <tr key={name+ax}><td>{name} {ax.toUpperCase()}</td><td>{fmt(a.static_mean_n)}</td><td>{fmt(a.rms_n)}</td><td>{fmt(a.native_window_rms_n)}</td><td>{fmt(a.peak_freq_hz)}</td></tr>;}))}</tbody></table>}
  {regions.length>0&&<><div className="local-actions"><label>PSD region<select aria-label="History PSD region" value={region} onChange={e=>setPlotRegion(e.target.value)}>{regions.map(r=><option key={r}>{r}</option>)}</select></label><label>PSD plant axis<select aria-label="History PSD axis" value={plotAxis} onChange={e=>setPlotAxis(e.target.value)}>{['fx','fy','fz'].map(a=><option key={a}>{a}</option>)}</select></label></div>
  {momentRows.length>0&&<table className="fluid-preview-table"><thead><tr><th>Region / moment axis</th><th>Mean (N·m)</th><th>RMS (N·m)</th></tr></thead><tbody>{momentRows.map(m=><tr key={m.name+m.axis}><td>{m.name} {m.axis.toUpperCase()}</td><td>{fmt(m.mean)}</td><td>{fmt(m.rms)}</td></tr>)}</tbody></table>}
  {Object.entries(bends).filter(([,b])=>typeof obj(b).moment_note==='string').map(([name,b])=><p key={name}>{name}: {String(obj(b).moment_note)}</p>)}</>}
  {summary?.caseType==='deadleg_fip_les'&&<p>Expected quarter-wave {fmt(spec.expected_quarter_wave_hz)} Hz · observed peak {fmt(spec.measured_peak_freq_hz)} Hz · RMS {fmt(spec.p_rms_pa)} Pa · SPL {fmt(spec.spl_db)} dB. Coherence: {String(obj(spec.probe_coherence).status??"UNRESOLVED")}. No lock-in or safety verdict.</p>}
  {summary?.caseType==='thermowell_viv_fsi'&&<p>Observed RMS {fmt(spec.native_window_rms_uy_mm)} mm · observed peak {fmt(spec.observed_peak_tip_resultant_mm)} mm · response {fmt(spec.dominant_response_hz)} Hz · root stress proxy {fmt(spec.root_dynamic_stress_mpa)} MPa · spectrum {String(spec.spectrum_status)} {typeof spec.spectrum_reason==='string'?' — '+spec.spectrum_reason:''}. No fatigue clearance.</p>}
  {series&&<div className="external-psd"><MiniChart title={regions.length?"Browser Welch PSD — "+region+" "+plotAxis.toUpperCase()+" (N²/Hz; display sampled)":summary?.caseType==="deadleg_fip_les"?"Browser closed-cap pressure PSD (Pa²/Hz; display sampled)":"Browser transverse displacement PSD (mm²/Hz; display sampled)"} xValues={series.xs} yValues={series.ys} xLabel="Hz" yLabel="PSD"/></div>}
  <div className="local-actions">{Object.entries(result.files).map(([name,body])=><button key={name} onClick={()=>download(name,body)}>Download {name}</button>)}</div>
  {Object.keys(bends).length>0&&<p>Neutral force export contains zero-mean fluctuating loads only; static means are reported separately. Any observed moment is rotated at its recorded origin, not automatically translated to the structural node or applied as rotational CLOAD.</p>}</article>}
 </section>;
}
