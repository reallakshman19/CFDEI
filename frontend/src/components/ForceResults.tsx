import { useState } from "react";
import { InteractiveChart } from "./InteractiveChart";

type Axis = "fx" | "fy" | "fz";
type Rotation = {rx_deg:number; ry_deg:number; rz_deg:number};
export type ReprocessInput = {burn_in_s:number; target_fs_hz:number; lowpass_cutoff_hz:number; plant_rotation_deg:Rotation};
type AxisReport = {rms_n:number; peak_freq_hz:number|null; freq_hz:number[]; psd_n2_hz:number[];
  native_window_rms_n?:number; filtered_to_native_rms_ratio?:number|null};
type Bend = {axes:Record<Axis,AxisReport>; momentum_check:{sign_convention_ok:boolean|null}; native_supported_fs_hz?:number};
type ForceReport = {bends:Record<string,Bend>; fs_hz:number; burn_in_s:number; lowpass_cutoff_hz:number;
  plant_rotation_deg:Rotation; analysis_window_s?:[number,number]; bandwidth_note?:string; selected_region_resultant?:{regions:string[];axes:Record<Axis,{rms_n:number;rss_uncorrelated_rms_n:number;static_mean_n:number;peak_freq_hz:number|null}>;basis:string}};
const axes:Axis[]=["fx","fy","fz"];

export function ForceResults({report,reprocess,download}:{report:ForceReport;
  reprocess:(data:ReprocessInput)=>Promise<void>;download:(format:string)=>void}) {
  const [region,setRegion]=useState(Object.keys(report.bends)[0]);
  const [axis,setAxis]=useState<Axis>("fx");
  const [settings,setSettings]=useState<ReprocessInput>(()=>({
    burn_in_s:report.burn_in_s,target_fs_hz:report.fs_hz,lowpass_cutoff_hz:report.lowpass_cutoff_hz,
    plant_rotation_deg:{...report.plant_rotation_deg},
  }));
  const [busy,setBusy]=useState(false);
  const names=Object.keys(report.bends);
  const active=names.includes(region)?region:names[0];
  const bend=report.bends[active], metric=bend.axes[axis];
  const nativeRate=Math.min(...names.map(n=>report.bends[n].native_supported_fs_hz??Infinity));
  const change=(name:keyof Omit<ReprocessInput,"plant_rotation_deg">,value:string)=>
    setSettings(s=>({...s,[name]:value===""?NaN:Number(value)}));
  const value=(v:number)=>Number.isFinite(v)?v:"";
  const fmt=(v:number)=>v.toLocaleString(undefined,{maximumSignificantDigits:5});
  return <div style={{marginTop:14}}>
    <label>Force integration region <select value={active} onChange={e=>setRegion(e.target.value)}>{names.map(n=><option key={n}>{n}</option>)}</select></label>
    <form onSubmit={async e=>{e.preventDefault();setBusy(true);try{await reprocess(settings);}finally{setBusy(false);}}}
      style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:10,padding:12,background:"#0f172a",borderRadius:8,marginBottom:14}}>
      <label>Burn-in Trim (s)<input required type="number" min="0" step="any" value={value(settings.burn_in_s)} onChange={e=>change("burn_in_s",e.target.value)} style={{width:"100%"}}/></label>
      <label>Output sampling (Hz)<input required type="number" min="50" step="any" value={value(settings.target_fs_hz)} onChange={e=>change("target_fs_hz",e.target.value)} style={{width:"100%"}}/></label>
      <label>Low-Pass Cutoff (Hz)<input required type="number" min="10" step="any" value={value(settings.lowpass_cutoff_hz)} onChange={e=>change("lowpass_cutoff_hz",e.target.value)} style={{width:"100%"}}/></label>
      {(["rx_deg","ry_deg","rz_deg"] as const).map((key,i)=><label key={key}>Plant {["X","Y","Z"][i]}-Rotation (deg)
        <input required type="number" step="any" value={value(settings.plant_rotation_deg[key])}
          onChange={e=>setSettings(s=>({...s,plant_rotation_deg:{...s.plant_rotation_deg,[key]:e.target.value===""?NaN:Number(e.target.value)}}))} style={{width:"100%"}}/>
      </label>)}
      <button type="submit" disabled={busy} style={{padding:8,background:"#0284c7",color:"#fff",border:0,borderRadius:6,fontWeight:700}}>{busy?"Re-Processing...":"Re-Process Loads"}</button>
      {(settings.lowpass_cutoff_hz>=settings.target_fs_hz/2 || settings.target_fs_hz>nativeRate) &&
        <p role="status" style={{color:"#fbbf24",gridColumn:"1 / -1"}}>Requested cutoff must be below Nyquist and output sampling cannot exceed the supported native rate.</p>}
    </form>
    <p>Report: {fmt(report.fs_hz)} Hz sampling, {fmt(report.lowpass_cutoff_hz)} Hz cutoff
      {Number.isFinite(nativeRate)?"; supported native rate "+fmt(nativeRate)+" Hz":""}
      {report.analysis_window_s?"; retained "+fmt(report.analysis_window_s[1]-report.analysis_window_s[0])+" s":""}.</p>
    <div style={{display:"flex",gap:10,flexWrap:"wrap",marginBottom:14}}>
      {([["calculix","CalculiX (.inp)"],["caesar_csv","Neutral load CSV"],["neutral_xml","Neutral XML"],["psd_json","PSD JSON"]]).map(([key,label])=>
        <button key={key} onClick={()=>download(key)} style={{padding:"8px 12px",background:"#0284c7",color:"#fff",borderRadius:6}}>{label}</button>)}
    </div>
    <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:10,alignItems:"center"}}>
      {axes.map(ax=><button key={ax} onClick={()=>setAxis(ax)} style={{padding:"4px 10px",background:axis===ax?"#16a34a":"#334155",color:"#fff",border:0,borderRadius:5}}>{ax.toUpperCase()}</button>)}
      <span>Inertial sign diagnostic (not a balance): <strong style={{color:"#f59e0b"}}>{bend.momentum_check.sign_convention_ok===null?"not applicable":bend.momentum_check.sign_convention_ok?"expected sign":"different sign"}</strong> | Peak = {metric.peak_freq_hz??"unresolved"} Hz | RMS = {fmt(metric.rms_n)} N</span>
    </div>
    {metric.native_window_rms_n!==undefined && <p role="status">Native window RMS: {fmt(metric.native_window_rms_n)} N. Filtered/native RMS: {metric.filtered_to_native_rms_ratio==null?"unresolved":fmt(100*metric.filtered_to_native_rms_ratio)+"%"}.
      {" "}{report.bandwidth_note}</p>}
    {report.selected_region_resultant && <p role="status">Selected region resultant ({report.selected_region_resultant.regions.join(", ")}): {fmt(report.selected_region_resultant.axes[axis].rms_n)} N RMS; uncorrelated RSS: {fmt(report.selected_region_resultant.axes[axis].rss_uncorrelated_rms_n)} N. {report.selected_region_resultant.basis}</p>}
    <InteractiveChart title={active+" Plant "+axis.toUpperCase()+" Welch PSD"} xValues={metric.freq_hz} yValues={metric.psd_n2_hz}
      xLabel="Frequency (Hz)" yLabel="PSD (N²/Hz)" color="#4ade80" allowLogToggle/>
  </div>;
}
