import { useEffect, useState } from "react";
import { request, websocketUrl } from "../apiClient";

export interface TelemetryFrame {
  job_id: string;
  stage: string;
  progress_pct: number;
  run_kind?: string;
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
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setLatest(null); setHistory([]); setConnected(false); setError(null);
    if (!jobId || !base) return;
    let active=true, finished=false, timer:number|undefined;
    const controller = new AbortController();
    const accept=(frame:TelemetryFrame)=>{
      if(!active || finished || frame.job_id!==jobId) return;
      setLatest(frame);
      if(frame.telemetry?.co_max!==undefined) setHistory(prev=>[...prev.slice(-499),frame]);
      finished=terminal.has(frame.stage);
    };
    // HTTP persisted state is the fallback when a socket disconnects, including after reload.
    async function poll(){
      if(!active || finished) return;
      try{
        const data=await (await request(base,`/jobs/${encodeURIComponent(jobId!)}`,token,{signal:controller.signal})).json();
        accept({...data,telemetry:data.latest_telemetry});
      }catch(err){if(active)setError(String(err));}
      if(active&&!finished)timer=window.setTimeout(poll,1500);
    }
    const ws=new WebSocket(websocketUrl(base,jobId));
    ws.onopen=()=>{if(active){ws.send(JSON.stringify({type:"authenticate",token}));}};
    ws.onmessage=event=>{
      if(!active)return;
      try{accept(JSON.parse(event.data));setConnected(!finished);setError(null);if(finished)ws.close();}catch{setError("Invalid telemetry frame");}
    };
    ws.onclose=()=>{if(active){setConnected(false);if(!finished)void poll();}};
    ws.onerror=()=>{if(active)setError("Telemetry disconnected; checking persisted status.");};
    return ()=>{active=false;controller.abort();window.clearTimeout(timer);ws.close();};
  },[jobId,token,base]);
  return {latest, history, connected, error};
}
