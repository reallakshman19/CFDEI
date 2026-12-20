import { useEffect, useRef, useState } from "react";

interface Pipe3DPreviewProps {
  caseType: "elbow_fit_des" | "deadleg_fip_les" | "thermowell_viv_fsi" | "stl_spool_des";
  pipeIdM: number;
  bendRadiusD: number;
  branchLenM?: number;
  twLenM?: number;
}

/**
 * Lightweight interactive 3D wireframe/patch viewport (drag to orbit) for instant
 * geometry QA before launching OpenFOAM/preCICE compute jobs.
 */
export function Pipe3DPreview({ caseType, pipeIdM, bendRadiusD, branchLenM = 1.4, twLenM = 0.24 }: Pipe3DPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [yaw, setYaw] = useState(0.55);
  const [pitch, setPitch] = useState(0.35);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, w, h);

    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);

    const project = (x: number, y: number, z: number): [number, number] => {
      const rx = cy * x - sy * z;
      const rz = sy * x + cy * z;
      const ry = cp * y - sp * rz;
      const scale = 95;
      return [w * 0.45 + rx * scale, h * 0.62 - ry * scale];
    };

    const drawRing = (cx: number, cy0: number, cz: number, r: number, ax1: [number, number, number], ax2: [number, number, number], color: string) => {
      ctx.beginPath();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.6;
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const px = cx + r * (Math.cos(a) * ax1[0] + Math.sin(a) * ax2[0]);
        const py = cy0 + r * (Math.cos(a) * ax1[1] + Math.sin(a) * ax2[1]);
        const pz = cz + r * (Math.cos(a) * ax1[2] + Math.sin(a) * ax2[2]);
        const [sx, sy2] = project(px, py, pz);
        if (i === 0) ctx.moveTo(sx, sy2);
        else ctx.lineTo(sx, sy2);
      }
      ctx.stroke();
    };

    const r = Math.max(0.18, Math.min(0.42, pipeIdM * 0.9));
    const rb = Math.max(0.45, Math.min(1.2, bendRadiusD * r * 1.4));

    if (caseType === "elbow_fit_des" || caseType === "stl_spool_des") {
      // Upstream straight (-1.2..0 along X), 90-deg elbow (highlighted cyan), downstream (+Y)
      for (let t = -1.1; t <= 0.01; t += 0.36) drawRing(t, 0, 0, r, [0, 1, 0], [0, 0, 1], "#64748b");
      for (let deg = 0; deg <= 90; deg += 15) {
        const th = (deg * Math.PI) / 180;
        const cx = rb * Math.sin(th);
        const cy0 = rb * (1 - Math.cos(th));
        drawRing(cx, cy0, 0, r, [-Math.sin(th), Math.cos(th), 0], [0, 0, 1], "#38bdf8");
      }
      for (let t = 0.35; t <= 1.45; t += 0.36) drawRing(rb, rb + t, 0, r, [-1, 0, 0], [0, 0, 1], "#64748b");
    } else if (caseType === "deadleg_fip_les") {
      for (let x = -1.3; x <= 1.35; x += 0.38) drawRing(x, 0, 0, r, [0, 1, 0], [0, 0, 1], "#64748b");
      const hStub = Math.max(0.8, Math.min(1.7, branchLenM * 0.9));
      for (let y = r; y <= r + hStub; y += 0.25) drawRing(0, y, 0, r * 0.55, [1, 0, 0], [0, 0, 1], "#f59e0b");
    } else {
      for (let x = -1.2; x <= 1.25; x += 0.4) drawRing(x, 0, 0, r * 1.15, [0, 1, 0], [0, 0, 1], "#475569");
      const lTw = Math.max(0.4, Math.min(1.1, twLenM * 3.2));
      for (let i = 0; i <= 8; i++) {
        const frac = i / 8;
        drawRing(0, r * 1.15 - frac * lTw, 0, 0.14 * (1 - 0.38 * frac), [1, 0, 0], [0, 0, 1], "#a78bfa");
      }
    }

    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px system-ui";
    ctx.fillText(`3D Patch Preview (${caseType}) — Use sliders to orbit`, 12, 18);
  }, [caseType, pipeIdM, bendRadiusD, branchLenM, twLenM, yaw, pitch]);

  return (
    <div style={{ marginTop: 14, padding: 12, background: "#0f172a", border: "1px solid #334155", borderRadius: 8 }}>
      <canvas ref={canvasRef} width={560} height={220} style={{ width: "100%", height: "auto", borderRadius: 6 }} />
      <div style={{ display: "flex", gap: 16, marginTop: 6, fontSize: 12, color: "#94a3b8" }}>
        <label>Yaw <input type="range" min={-3.14} max={3.14} step={0.1} value={yaw} onChange={(e) => setYaw(+e.target.value)} /></label>
        <label>Pitch <input type="range" min={-1.2} max={1.2} step={0.1} value={pitch} onChange={(e) => setPitch(+e.target.value)} /></label>
      </div>
    </div>
  );
}
