import { useEffect, useState } from "react";

export interface TelemetryFrame {
  job_id: string;
  stage: string;
  progress_pct: number;
  telemetry?: {
    sim_time_s?: number;
    co_mean?: number;
    co_max?: number;
    reynolds_number?: number;
    delta_t_s?: number;
    max_non_orthogonality_deg?: number;
    error?: string;
  };
}

export function useJobTelemetry(jobId: string | null, token: string | null = null) {
  const [latest, setLatest] = useState<TelemetryFrame | null>(null);
  const [history, setHistory] = useState<TelemetryFrame[]>([]);
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!jobId) return;
    setHistory([]);
    const protocol = window.location.protocol === "https:" ? "wss" : "ws";
    const qs = token ? `?token=${encodeURIComponent(token)}` : "";
    const ws = new WebSocket(`${protocol}://${window.location.host}/ws/jobs/${jobId}${qs}`);

    ws.onopen = () => setConnected(true);
    ws.onclose = () => setConnected(false);
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === "heartbeat") return;
      setLatest(data);
      if (data.telemetry?.sim_time_s !== undefined) {
        setHistory((prev) => [...prev.slice(-499), data]);
      }
    };

    return () => ws.close();
  }, [jobId, token]);

  return { latest, history, connected };
}
