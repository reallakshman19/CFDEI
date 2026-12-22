import { useEffect, useState } from "react";
import { request, websocketUrl } from "../apiClient";

export interface TelemetryFrame {
  job_id: string;
  stage: string;
  progress_pct: number;
  run_kind?: string;
  case_type?: string;
  mesh_profile?: string | null;
  worker_build?: string;
  qa_metrics?: {passed?:boolean|null;cells?:number;min_volume_m3?:number;max_non_orthogonality_deg?:number}|null;
  telemetry?: {
    sim_time_s?: number; co_mean?: number; co_max?: number;
    reynolds_number?: number; delta_t_s?: number; max_non_orthogonality_deg?: number;
    error?: string; note?: string;
  };
}
const terminal = new Set(["COMPLETED","FAILED","CANCELLED"]);

export function useJobTelemetry(jobId: string | null, token: string | null, base: string) {
  const [latest, setLatest] = useState<TelemetryFrame | null>(null);
  const [history, setHistory] = useState<TelemetryFrame[]>([]);
  const [lastUpdate,setLastUpdate]=useState<number|null>(null);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setLatest(null); setLastUpdate(null); setHistory([]); setConnected(false); setError(null);
    if (!jobId || !base) return;
    let active=true, finished=false, timer:number|undefined, lastSocket=0;
    let last:TelemetryFrame|null=null, socket:WebSocket|undefined;
    const controller = new AbortController();
    const accept=(frame:TelemetryFrame)=>{
      if(!active || finished || frame.job_id!==jobId) return;
      if(last && !terminal.has(frame.stage) && (frame.progress_pct<last.progress_pct ||
        (last.stage==="CANCEL_REQUESTED" && frame.stage!=="CANCEL_REQUESTED")))return;
      frame={...frame,case_type:frame.case_type??last?.case_type,
        mesh_profile:frame.mesh_profile!==undefined?frame.mesh_profile:last?.mesh_profile,
        qa_metrics:frame.qa_metrics!==undefined?frame.qa_metrics:last?.qa_metrics,run_kind:frame.run_kind??last?.run_kind};
      last=frame;
      setLatest(frame);setLastUpdate(Date.now());
      if(frame.telemetry?.co_max!==undefined) setHistory(prev=>{
        const tail=prev[prev.length-1]?.telemetry;
        if(tail?.sim_time_s===frame.telemetry?.sim_time_s && tail?.co_max===frame.telemetry?.co_max)return prev;
        return [...prev.slice(-499),frame];
      });
      finished=terminal.has(frame.stage);
      if(finished){setConnected(false);socket?.close();}
    };
    // HTTP persisted state is the fallback when a socket disconnects, including after reload.
    async function poll(){
      if(!active || finished) return;
      // A socket may remain open without delivering Redis messages. Poll the
      // authoritative database after silence, including the initial connection.
      if(Date.now()-lastSocket>=3000)try{
        const data=await (await request(base,`/jobs/${encodeURIComponent(jobId!)}`,token,{signal:controller.signal})).json();
        accept({...data,telemetry:data.latest_telemetry});if(active)setError(null);
      }catch(err){if(active)setError(String(err));}
      if(active&&!finished)timer=window.setTimeout(poll,1500);
    }
    try{socket=new WebSocket(websocketUrl(base,jobId));}catch{setError("Telemetry socket unavailable; checking persisted status.");}
    const ws=socket;
    if(ws){ws.onopen=()=>{if(active){ws.send(JSON.stringify({type:"authenticate",token}));}};
    ws.onmessage=event=>{
      if(!active)return;
      try{const frame=JSON.parse(event.data);if(frame.job_id!==jobId)return;lastSocket=Date.now();accept(frame);setConnected(!finished);setError(null);}catch{setError("Invalid telemetry frame");}
    };
    ws.onclose=()=>{if(active){setConnected(false);lastSocket=0;}};
    ws.onerror=()=>{if(active){lastSocket=0;setError("Telemetry disconnected; checking persisted status.");}};}
    void poll();
    return ()=>{active=false;controller.abort();window.clearTimeout(timer);ws?.close();};
  },[jobId,token,base]);
  return {latest, history, connected, error,lastUpdate};
}
