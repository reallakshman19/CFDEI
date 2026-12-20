interface MiniChartProps {
  title: string;
  xValues: number[];
  yValues: number[];
  xLabel: string;
  yLabel: string;
  color?: string;
}

export function MiniChart({
  title,
  xValues,
  yValues,
  xLabel,
  yLabel,
  color = "#38bdf8",
}: MiniChartProps) {
  const width = 640;
  const height = 220;
  const pad = 42;

  if (!xValues.length || !yValues.length) {
    return (
      <div style={{ padding: 16, border: "1px solid #334155", borderRadius: 8, background: "#1e293b" }}>
        <div style={{ fontWeight: 600, marginBottom: 8 }}>{title}</div>
        <div style={{ color: "#94a3b8", fontSize: 13 }}>Waiting for data samples...</div>
      </div>
    );
  }

  const xMin = Math.min(...xValues);
  const xMax = Math.max(...xValues) || 1;
  const yMin = 0;
  const yMax = Math.max(...yValues) * 1.1 || 1;

  const pts = xValues
    .map((x, idx) => {
      const px = pad + ((x - xMin) / (xMax - xMin || 1)) * (width - 2 * pad);
      const py = height - pad - ((yValues[idx] - yMin) / (yMax - yMin || 1)) * (height - 2 * pad);
      return `${px.toFixed(1)},${py.toFixed(1)}`;
    })
    .join(" ");

  return (
    <div style={{ padding: 16, border: "1px solid #334155", borderRadius: 8, background: "#1e293b" }}>
      <div style={{ fontWeight: 600, marginBottom: 8 }}>{title}</div>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto" }}>
        <line x1={pad} y1={height - pad} x2={width - pad} y2={height - pad} stroke="#64748b" />
        <line x1={pad} y1={pad} x2={pad} y2={height - pad} stroke="#64748b" />
        <polyline fill="none" stroke={color} strokeWidth={2.2} points={pts} />
        <text x={width / 2} y={height - 10} textAnchor="middle" fill="#94a3b8" fontSize={11}>
          {xLabel} (max {xMax.toFixed(2)})
        </text>
        <text x={14} y={height / 2} transform={`rotate(-90 14 ${height / 2})`} textAnchor="middle" fill="#94a3b8" fontSize={11}>
          {yLabel} (max {yMax.toExponential(1)})
        </text>
      </svg>
    </div>
  );
}
