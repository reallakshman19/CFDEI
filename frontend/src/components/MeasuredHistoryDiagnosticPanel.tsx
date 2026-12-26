import {useState} from "react";
import {historyBenchmark,historyDiagnosticReceipt} from "../engineering/history/measuredDiagnostic";
type Receipt=Awaited<ReturnType<typeof historyDiagnosticReceipt>>;
const fmt=(v:number)=>v.toPrecision(8);
export default function MeasuredHistoryDiagnosticPanel(){
 const [raw,setRaw]=useState(""),[receipt,setReceipt]=useState<Receipt|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const current=receipt?.canonicalInput===raw;
 async function run(){setBusy(true);setError("");try{setReceipt(await historyDiagnosticReceipt(raw));}catch(e){setReceipt(null);setError(String(e));}finally{setBusy(false);}}
 function save(){if(!current||!receipt)return;const u=URL.createObjectURL(new Blob([JSON.stringify(receipt,null,2)],{type:"application/json"}));const a=document.createElement("a");a.href=u;a.download="cfdei-r21-measured-history.json";a.click();setTimeout(()=>URL.revokeObjectURL(u),0);}
 return <details className="local-workbench"><summary>R21 · Measured history diagnostics</summary><h3>Uniform calibrated scalar histories</h3>
 <p>Supply one or two simultaneous scalar channels, time in seconds, calibrated physical units, signed axes and common reference. Declare anti-alias acquisition bandwidth and evidence. No resampling, guessed broadband conversion, native CFD/VIV or plant acceptance.</p>
 <p>JSON contains channel metadata, source and time base, synchronized rows [time, channel X, optional channel Y], block sample count, optional phase frequency and optional single harmonic frequency. The diagnostic requires at least two complete equal blocks; frequencies must coincide with a block bin.</p>
 <div className="local-actions"><button disabled={busy} onClick={()=>setRaw(JSON.stringify(historyBenchmark(),null,2))}>Load synthetic B-HIST-01</button><label>Import R21 history JSON<input type="file" accept=".json,application/json" aria-label="Import R21 history JSON" disabled={busy} onChange={async e=>{const f=e.target.files?.[0];e.target.value="";if(f){if(f.size>2000000){setError("File exceeds 2 MB");return;}setRaw(await f.text());}}}/></label></div>
 <label>Calibrated history input JSON<textarea aria-label="R21 history input JSON" rows={9} style={{width:"100%"}} value={raw} disabled={busy} onChange={e=>setRaw(e.target.value)}/></label>
 <div className="local-actions"><button disabled={busy||!raw.trim()} onClick={()=>void run()}>Calculate measured diagnostic</button><button disabled={!current||busy} onClick={save}>Export R21 history receipt</button></div>
 {error&&<p role="alert">{error}</p>}{receipt&&<section data-r21-current={current?"yes":"no"}><p>{current?"Current diagnostic only":"Stale diagnostic; export refused"} · sample rate {fmt(receipt.result.fsHz)} Hz · {receipt.result.blocks} blocks · resolution {fmt(receipt.result.resolutionHz)} Hz</p>
 <table aria-label="R21 channel results"><thead><tr><th>Channel / axis / unit</th><th>Mean</th><th>Fluctuating RMS</th><th>Integrated PSD (unit²)</th></tr></thead><tbody>{receipt.result.channels.map(c=><tr key={c.channel.id}><th>{c.channel.id} / {c.channel.axis} / {c.channel.unit}</th><td>{fmt(c.mean)}</td><td>{fmt(c.fluctuatingRms)}</td><td>{fmt(c.integratedPsd)}</td></tr>)}</tbody></table>
 {receipt.result.cross&&<p>Y relative to X phase {fmt(receipt.result.cross.phaseYRelativeToXDeg)}° · squared coherence {fmt(receipt.result.cross.coherence)}</p>}
 {receipt.result.harmonic&&<p>Single harmonic RMS: acceleration {fmt(receipt.result.harmonic.accelerationRms)} m/s² · velocity {fmt(receipt.result.harmonic.velocityRms)} m/s · displacement {fmt(receipt.result.harmonic.displacementRms)} m.</p>}
 <p>{receipt.result.holds.join(" ")}</p></section>}
 </details>;
}
