import { useEffect, useRef, useState } from "react";
type PlotlyApi=typeof import("plotly.js-basic-dist-min").default;
// Native charts are the largest dependency. Never evaluate Plotly on the static landing path.
let chartModule:Promise<PlotlyApi>|undefined;
const loadPlotly=()=>chartModule??=(import("plotly.js-basic-dist-min").then(m=>m.default).catch(e=>{chartModule=undefined;throw e;}));

interface InteractiveChartProps {
  title: string;
  xValues: number[];
  yValues: number[];
  xLabel: string;
  yLabel: string;
  color?: string;
  allowLogToggle?: boolean;
}

export function InteractiveChart({
  title,
  xValues,
  yValues,
  xLabel,
  yLabel,
  color = "#38bdf8",
  allowLogToggle = false,
}: InteractiveChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [logScale, setLogScale] = useState(false);
  const [chartError,setChartError]=useState("");
  const plotlyRef=useRef<PlotlyApi|null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !xValues.length || !yValues.length) return;

    let active=true;
    setChartError("");
    void loadPlotly().then(Plotly=>{
      if(!active||!el.isConnected)return;plotlyRef.current=Plotly;
      return Plotly.react(
      el,
      [
        {
          x: xValues,
          y: yValues,
          type: "scatter",
          mode: "lines",
          line: { color, width: 2.2 },
          hovertemplate: `${xLabel}: %{x:.3f}<br>${yLabel}: %{y:.4g}<extra></extra>`,
        },
      ],
      {
        title: { text: title, font: { color: "#f8fafc", size: 15 } },
        paper_bgcolor: "#1e293b",
        plot_bgcolor: "#0f172a",
        autosize:true,
        margin: { l: 64, r: 24, t: 44, b: 48 },
        xaxis: { title: xLabel, color: "#cbd5e1", gridcolor: "#334155" },
        yaxis: {
          title: yLabel,
          color: "#cbd5e1",
          gridcolor: "#334155",
          type: logScale ? "log" : "linear",
        },
      },
      { responsive: true, displaylogo: false }
    ).then(()=>{if(!active&&!el.isConnected)Plotly.purge(el);});
    }).catch(e=>{if(active)setChartError("Chart unavailable: "+String(e));});
    return ()=>{active=false;};

  }, [title, xValues, yValues, xLabel, yLabel, color, logScale]);

  const showChart = xValues.length > 0 && yValues.length > 0;
  useEffect(() => {
    const el = containerRef.current;
    if(!el)return;
    const observer=new ResizeObserver(()=>{if(el.isConnected&&el.clientWidth>0)void plotlyRef.current?.Plots.resize(el).catch(()=>{});});
    observer.observe(el);
    return () => {observer.disconnect();plotlyRef.current?.purge(el);};
  }, [showChart]);

  return (
    <div style={{ padding: 14, border: "1px solid #334155", borderRadius: 8, background: "#1e293b" }}>
      {allowLogToggle && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 6 }}>
          <label style={{ fontSize: 12, color: "#cbd5e1", display: "flex", alignItems: "center", gap: 6 }}>
            <input type="checkbox" checked={logScale} onChange={(e) => setLogScale(e.target.checked)} />
            Logarithmic Y-Axis
          </label>
        </div>
      )}
      {chartError&&<p role="alert">{chartError}</p>}
      {showChart ? (
        <div ref={containerRef} style={{ width: "100%", minWidth:0, height: 320 }} />
      ) : (
        <div style={{ color: "#94a3b8", fontSize: 13, padding: 16 }}>Waiting for telemetry or spectral samples...</div>
      )}
    </div>
  );
}
