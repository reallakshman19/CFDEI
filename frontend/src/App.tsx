import { useEffect, useState } from "react";
import { InteractiveChart } from "./components/InteractiveChart";
import { Pipe3DPreview } from "./components/Pipe3DPreview";
import { useJobTelemetry } from "./hooks/useJobTelemetry";

const API_BASE = import.meta.env.VITE_API_BASE_URL || "/api/v1";

type TabId = "screen" | "builder" | "monitor" | "exports";
type CaseType = "elbow_fit_des" | "deadleg_fip_les" | "thermowell_viv_fsi" | "stl_spool_des";

interface ScreeningResult {
  line_id: string;
  fluid_type: string;
  density_kg_m3: number;
  viscosity_pa_s: number;
  sound_speed_m_s: number;
  velocity_m_s: number;
  d_over_t: number;
  fit_lof: number;
  fit_band: string;
  aiv_pwl_db: number | null;
  aiv_lof: number | null;
  fip_lockin_risk: boolean;
  fip_quarter_wave_hz: number | null;
  tw_viv_risk: boolean;
  tw_freq_ratio: number | null;
  escalate_to_cfd: boolean;
  recommended_module: string;
  recommendation: string;
}

const SAMPLE_LINES = [
  {
    line_id: "12-PG-1042-A1A",
    fluid_type: "gas",
    temp_c: 45,
    press_bara: 65,
    mass_flow_kg_s: 82,
    pipe_id_m: 0.3048,
    wall_thickness_m: 0.0095,
    support_class: "flexible",
    dead_leg_length_m: 1.4,
    dead_leg_id_m: 0.102,
    eos: "srk",
  },
  {
    line_id: "10-BD-3004-A1A",
    fluid_type: "gas",
    temp_c: 30,
    press_bara: 18,
    mass_flow_kg_s: 55,
    pipe_id_m: 0.2545,
    wall_thickness_m: 0.00635,
    support_class: "medium",
    valve_p1_bara: 95,
    valve_p2_bara: 18,
    eos: "srk",
  },
  {
    line_id: "16-MP-5201-A1A",
    fluid_type: "multiphase",
    temp_c: 60,
    press_bara: 42,
    mass_flow_kg_s: 115,
    pipe_id_m: 0.381,
    wall_thickness_m: 0.0111,
    support_class: "medium",
    gvf: 0.68,
    eos: "pr",
  },
  {
    line_id: "14-HG-4105-A1A",
    fluid_type: "gas",
    temp_c: 55,
    press_bara: 72,
    mass_flow_kg_s: 125,
    pipe_id_m: 0.3334,
    wall_thickness_m: 0.0103,
    support_class: "medium",
    tw_insertion_length_m: 0.24,
    tw_root_od_m: 0.026,
    tw_tip_od_m: 0.016,
    eos: "srk",
  },
];

export default function App() {
  const [tab, setTab] = useState<TabId>("screen");
  const [authRequired, setAuthRequired] = useState(false);
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem("ei_jwt"));
  const [username, setUsername] = useState("engineer");
  const [password, setPassword] = useState("changeme_demo");
  const [authError, setAuthError] = useState<string | null>(null);

  const [screenResults, setScreenResults] = useState<ScreeningResult[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [jobsList, setJobsList] = useState<any[]>([]);
  const [screenBusy, setScreenBusy] = useState(false);

  // Builder State (supports all 3 physics modules)
  const [caseType, setCaseType] = useState<CaseType>("elbow_fit_des");
  const [lineId, setLineId] = useState("12-PG-1042-A1A");
  const [pipeIdM, setPipeIdM] = useState(0.3048);
  const [bendRadiusD, setBendRadiusD] = useState(1.5);
  const [density, setDensity] = useState(48.5);
  const [viscosity, setViscosity] = useState(1.45e-5);
  const [velocity, setVelocity] = useState(22.0);
  const [simDuration, setSimDuration] = useState(2.0);
  const [burnIn, setBurnIn] = useState(0.4);
  const [cutoffHz, setCutoffHz] = useState(180.0);
  const [rzDeg, setRzDeg] = useState(0.0);
  const [nodeId, setNodeId] = useState(1050);
  const [cofR, setCofR] = useState<[number, number, number]>([0, 0, 0]);
  const [runPrecursor, setRunPrecursor] = useState(true);
  const [dryRun, setDryRun] = useState(true);

  // Dead-Leg FIP fields
  const [dlBranchLen, setDlBranchLen] = useState(1.4);
  const [dlBranchId, setDlBranchId] = useState(0.102);
  const [dlEdge, setDlEdge] = useState<"sharp" | "chamfered">("sharp");
  const [dlSoundSpeed, setDlSoundSpeed] = useState(415.0);

  // Thermowell VIV FSI fields
  const [twLen, setTwLen] = useState(0.24);
  const [twRootOd, setTwRootOd] = useState(0.026);
  const [twTipOd, setTwTipOd] = useState(0.016);

  const [jobId, setJobId] = useState<string | null>(null);
  const [reportData, setReportData] = useState<any>(null);
  const [psdAxis, setPsdAxis] = useState<"fx" | "fy" | "fz">("fx");
  const [reprocBusy, setReprocBusy] = useState(false);
  const { latest, history, connected } = useJobTelemetry(jobId, token);

  const authHeaders = (): Record<string, string> => (token ? { Authorization: `Bearer ${token}` } : {});
  const exportUrl = (fmt: string) =>
    `${API_BASE}/jobs/${jobId}/export/${fmt}${token ? `?token=${encodeURIComponent(token)}` : ""}`;

  const refreshHistory = () => {
    fetch(`${API_BASE}/screening/batches`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : []))
      .then(setBatches)
      .catch(() => {});
    fetch(`${API_BASE}/jobs`, { headers: authHeaders() })
      .then((r) => (r.ok ? r.json() : []))
      .then(setJobsList)
      .catch(() => {});
  };

  useEffect(() => {
    fetch("/health")
      .then((r) => r.json())
      .then((h) => setAuthRequired(Boolean(h.auth_enabled)))
      .catch(() => {});
    refreshHistory();
  }, [token]);

  useEffect(() => {
    if (jobId && latest?.stage === "COMPLETED") {
      refreshHistory();
      fetch(`${API_BASE}/jobs/${jobId}/report`, { headers: authHeaders() })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (d) setReportData(d);
        });
    }
  }, [jobId, latest?.stage]);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch(`${API_BASE}/auth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      setAuthError("Invalid credentials");
      return;
    }
    const data = await res.json();
    sessionStorage.setItem("ei_jwt", data.access_token);
    setToken(data.access_token);
  }

  async function pollScreeningTask(taskId: string) {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 350));
      const poll = await fetch(`${API_BASE}/screening/ei/${taskId}`, { headers: authHeaders() });
      const payload = await poll.json();
      if (payload.status === "SUCCESS" && payload.results) {
        setScreenResults(payload.results);
        refreshHistory();
        break;
      }
    }
  }

  async function runSampleScreening() {
    setScreenBusy(true);
    try {
      const res = await fetch(`${API_BASE}/screening/ei`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify(SAMPLE_LINES),
      });
      const { task_id } = await res.json();
      await pollScreeningTask(task_id);
    } finally {
      setScreenBusy(false);
    }
  }

  async function handleCsvUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setScreenBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", f);
      const res = await fetch(`${API_BASE}/screening/upload/csv`, {
        method: "POST",
        headers: authHeaders(),
        body: fd,
      });
      const data = await res.json();
      if (data.task_id) await pollScreeningTask(data.task_id);
    } finally {
      setScreenBusy(false);
    }
  }

  async function handleXmlUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    const res = await fetch(`${API_BASE}/topology/upload/xml`, {
      method: "POST",
      headers: authHeaders(),
      body: fd,
    });
    const data = await res.json();
    const first = data?.lines?.[0];
    if (first) {
      setLineId(first.line_id);
      setPipeIdM(first.pipe_id_m);
      setBendRadiusD(first.bend_radius_d);
      setRzDeg(first.plant_rotation_deg?.rz_deg ?? 0);
      if (first.bends?.[0]) {
        setNodeId(first.bends[0].node_id);
        setCofR(first.bends[0].cof_r);
      }
    }
  }

  function escalateToBuilder(row: ScreeningResult) {
    setLineId(row.line_id);
    setDensity(row.density_kg_m3);
    setViscosity(row.viscosity_pa_s);
    setVelocity(row.velocity_m_s);
    setDlSoundSpeed(row.sound_speed_m_s);
    if (row.recommended_module === "deadleg_fip_les") setCaseType("deadleg_fip_les");
    else if (row.recommended_module === "thermowell_viv_fsi") setCaseType("thermowell_viv_fsi");
    else setCaseType("elbow_fit_des");
    setTab("builder");
  }

  async function launchJob() {
    setReportData(null);
    const res = await fetch(`${API_BASE}/jobs/des`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({
        line_id: lineId,
        case_type: caseType,
        pipe_id_m: pipeIdM,
        bend_radius_d: bendRadiusD,
        density_kg_m3: density,
        viscosity_pa_s: viscosity,
        inlet_velocity_m_s: velocity,
        sim_duration_s: simDuration,
        burn_in_s: burnIn,
        target_fs_hz: 400.0,
        lowpass_cutoff_hz: cutoffHz,
        run_precursor_rans: runPrecursor,
        plant_rotation_deg: { rx_deg: 0, ry_deg: 0, rz_deg: rzDeg },
        dead_leg_spec:
          caseType === "deadleg_fip_les"
            ? {
                branch_id_m: dlBranchId,
                branch_length_m: dlBranchLen,
                junction_edge: dlEdge,
                sound_speed_m_s: dlSoundSpeed,
              }
            : null,
        thermowell_spec:
          caseType === "thermowell_viv_fsi"
            ? {
                insertion_length_m: twLen,
                root_od_m: twRootOd,
                tip_od_m: twTipOd,
              }
            : null,
        dry_run: dryRun,
        bends: [{ bend_id: "ELB_01", patch_name: "elbow_01_wall", node_id: nodeId, cof_r: cofR }],
      }),
    });
    const data = await res.json();
    setJobId(data.job_id);
    refreshHistory();
    setTab("monitor");
  }

  async function reprocessLoads() {
    if (!jobId) return;
    setReprocBusy(true);
    try {
      const res = await fetch(`${API_BASE}/jobs/${jobId}/reprocess`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({
          burn_in_s: burnIn,
          lowpass_cutoff_hz: cutoffHz,
          target_fs_hz: 400.0,
          plant_rotation_deg: { rx_deg: 0, ry_deg: 0, rz_deg: rzDeg },
        }),
      });
      if (res.ok) setReportData(await res.json());
    } finally {
      setReprocBusy(false);
    }
  }

  if (authRequired && !token) {
    return (
      <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 400, margin: "6rem auto", padding: 24, background: "#1e293b", borderRadius: 12, border: "1px solid #334155" }}>
        <h2 style={{ marginTop: 0 }}>EI Piping CFD Sign-In</h2>
        <form onSubmit={handleLogin} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <label>Username<input value={username} onChange={(e) => setUsername(e.target.value)} style={{ width: "100%", padding: 8 }} /></label>
          <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} style={{ width: "100%", padding: 8 }} /></label>
          {authError && <div style={{ color: "#f87171", fontSize: 13 }}>{authError}</div>}
          <button type="submit" style={{ padding: 10, background: "#0284c7", color: "#fff", border: "none", borderRadius: 6, fontWeight: 700, cursor: "pointer" }}>
            Sign In
          </button>
        </form>
      </main>
    );
  }

  const cardStyle: React.CSSProperties = {
    background: "#1e293b",
    border: "1px solid #334155",
    borderRadius: 10,
    padding: 20,
    marginTop: 16,
  };

  const tabBtn = (id: TabId, label: string) => (
    <button
      key={id}
      onClick={() => setTab(id)}
      style={{
        padding: "0.6rem 1.1rem",
        borderRadius: 8,
        border: "1px solid #334155",
        cursor: "pointer",
        fontWeight: 600,
        background: tab === id ? "#0284c7" : "#1e293b",
        color: "#f8fafc",
      }}
    >
      {label}
    </button>
  );

  const bend0 = reportData?.bends?.ELB_01;

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 1160, margin: "0 auto", padding: "1.5rem" }}>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>EI Piping Vibration &amp; OpenFOAM CFD/FSI Platform</h1>
          <div style={{ color: "#94a3b8", fontSize: 13, marginTop: 4 }}>
            EI FIT/AIV/FIP/VIV Screening &rarr; Elbow DES &bull; Dead-Leg Compressible LES &bull; Thermowell preCICE FSI
          </div>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 13 }}>
          <span style={{ color: connected ? "#4ade80" : "#94a3b8" }}>
            WS Telemetry: <strong>{connected ? "LIVE" : "IDLE"}</strong>
          </span>
          {token && (
            <button
              onClick={() => {
                sessionStorage.removeItem("ei_jwt");
                setToken(null);
              }}
              style={{ padding: "4px 10px", background: "#334155", color: "#fff", border: "none", borderRadius: 5, cursor: "pointer" }}
            >
              Sign Out
            </button>
          )}
        </div>
      </header>

      <nav style={{ display: "flex", gap: 8, marginTop: 20, flexWrap: "wrap" }}>
        {tabBtn("screen", "1. EI Screening Register")}
        {tabBtn("builder", "2. CFD / FSI Case Builder")}
        {tabBtn("monitor", "3. Live Compute Monitor")}
        {tabBtn("exports", "4. Results & FEA Exports")}
      </nav>

      {tab === "screen" && (
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Energy Institute Level 1/2 Screening</h2>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <label style={{ padding: "0.5rem 0.9rem", background: "#334155", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>
                Upload CSV / XLSX
                <input type="file" accept=".csv,.xlsx,.xls" onChange={handleCsvUpload} style={{ display: "none" }} />
              </label>
              <button
                onClick={runSampleScreening}
                disabled={screenBusy}
                style={{ padding: "0.55rem 1rem", background: "#0ea5e9", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontWeight: 600 }}
              >
                {screenBusy ? "Running NeqSim..." : "Run Sample Batch"}
              </button>
              {batches.length > 0 && (
                <select
                  onChange={(e) => {
                    fetch(`${API_BASE}/screening/batches/${e.target.value}`, { headers: authHeaders() })
                      .then((r) => r.json())
                      .then((d) => setScreenResults(d.results || []));
                  }}
                  defaultValue=""
                  style={{ padding: 6, borderRadius: 6 }}
                >
                  <option value="" disabled>Load Saved Batch ({batches.length})</option>
                  {batches.map((b) => (
                    <option key={b.batch_id} value={b.batch_id}>
                      {b.source_name} ({b.escalated_count}/{b.line_count} flagged)
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {screenResults.length > 0 && (
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 16, fontSize: 13 }}>
              <thead>
                <tr style={{ borderBottom: "1px solid #475569", textAlign: "left" }}>
                  <th style={{ padding: 8 }}>Line ID</th>
                  <th>Phase</th>
                  <th>FIT LOF</th>
                  <th>AIV (PWL/LOF)</th>
                  <th>FIP Dead-Leg</th>
                  <th>TW VIV (r)</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {screenResults.map((r) => (
                  <tr key={r.line_id} style={{ borderBottom: "1px solid #334155" }}>
                    <td style={{ padding: 8, fontWeight: 600 }}>{r.line_id}</td>
                    <td>{r.fluid_type}</td>
                    <td style={{ color: r.fit_lof >= 0.5 ? "#f87171" : "#4ade80", fontWeight: 700 }}>{r.fit_lof} ({r.fit_band})</td>
                    <td style={{ color: (r.aiv_lof ?? 0) >= 0.5 ? "#fb923c" : "#94a3b8" }}>{r.aiv_pwl_db ? `${r.aiv_pwl_db} dB / ${r.aiv_lof}` : "—"}</td>
                    <td>{r.fip_lockin_risk ? `LOCK-IN (${r.fip_quarter_wave_hz} Hz)` : "Low"}</td>
                    <td style={{ color: r.tw_viv_risk ? "#f87171" : "#94a3b8" }}>{r.tw_freq_ratio ? `${r.tw_freq_ratio} ${r.tw_viv_risk ? "FAIL" : "OK"}` : "—"}</td>
                    <td>
                      <button
                        onClick={() => escalateToBuilder(r)}
                        style={{ padding: "4px 10px", background: r.escalate_to_cfd ? "#dc2626" : "#475569", color: "#fff", border: "none", borderRadius: 5, cursor: "pointer" }}
                      >
                        {r.recommended_module === "thermowell_viv_fsi"
                          ? "Run VIV FSI"
                          : r.recommended_module === "deadleg_fip_les"
                          ? "Run FIP LES"
                          : "Run Elbow DES"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      )}

      {tab === "builder" && (
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Parameterized OpenFOAM / preCICE Case Builder</h2>
            <div style={{ display: "flex", gap: 8 }}>
              <select value={caseType} onChange={(e) => setCaseType(e.target.value as CaseType)} style={{ padding: 7, borderRadius: 6, fontWeight: 600 }}>
                <option value="elbow_fit_des">Elbow FIT (OpenFOAM kOmegaSSTIDDES)</option>
                <option value="deadleg_fip_les">Dead-Leg FIP (Compressible LES rhoPimpleFoam)</option>
                <option value="thermowell_viv_fsi">Thermowell VIV (OpenFOAM + preCICE + CalculiX FSI)</option>
                <option value="stl_spool_des">Arbitrary Multi-Bend Spool (STL + snappyHexMesh DES)</option>
              </select>
              {caseType === "elbow_fit_des" && (
                <label style={{ padding: "0.45rem 0.85rem", background: "#4f46e5", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>
                  Import 3D Piping XML
                  <input type="file" accept=".xml" onChange={handleXmlUpload} style={{ display: "none" }} />
                </label>
              )}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: 12, marginTop: 14 }}>
            <label>Line ID<input value={lineId} onChange={(e) => setLineId(e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Pipe ID (m)<input type="number" step="0.001" value={pipeIdM} onChange={(e) => setPipeIdM(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Density (kg/m&sup3;)<input type="number" step="0.1" value={density} onChange={(e) => setDensity(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Viscosity (Pa&middot;s)<input type="number" step="1e-6" value={viscosity} onChange={(e) => setViscosity(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Inlet Velocity (m/s)<input type="number" step="0.5" value={velocity} onChange={(e) => setVelocity(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Duration (s)<input type="number" step="0.5" value={simDuration} onChange={(e) => setSimDuration(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>

            {caseType === "elbow_fit_des" && (
              <>
                <label>Bend Radius (xD)<input type="number" step="0.5" value={bendRadiusD} onChange={(e) => setBendRadiusD(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>FEA Node ID<input type="number" value={nodeId} onChange={(e) => setNodeId(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Plant Z-Rotation (deg)<input type="number" step="5" value={rzDeg} onChange={(e) => setRzDeg(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
              </>
            )}

            {caseType === "deadleg_fip_les" && (
              <>
                <label>Stub Length (m)<input type="number" step="0.05" value={dlBranchLen} onChange={(e) => setDlBranchLen(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Stub ID (m)<input type="number" step="0.005" value={dlBranchId} onChange={(e) => setDlBranchId(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Sound Speed (m/s)<input type="number" step="5" value={dlSoundSpeed} onChange={(e) => setDlSoundSpeed(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Tee Edge Geometry
                  <select value={dlEdge} onChange={(e) => setDlEdge(e.target.value as "sharp" | "chamfered")} style={{ width: "100%", padding: 6 }}>
                    <option value="sharp">Sharp Edge (Baseline)</option>
                    <option value="chamfered">Chamfered Edge (Mitigated)</option>
                  </select>
                </label>
              </>
            )}

            {caseType === "thermowell_viv_fsi" && (
              <>
                <label>Insertion Length (m)<input type="number" step="0.01" value={twLen} onChange={(e) => setTwLen(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Root OD (m)<input type="number" step="0.001" value={twRootOd} onChange={(e) => setTwRootOd(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Tip OD (m)<input type="number" step="0.001" value={twTipOd} onChange={(e) => setTwTipOd(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
              </>
            )}
          </div>

          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8, fontSize: 13 }}>
            {caseType === "elbow_fit_des" && (
              <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input type="checkbox" checked={runPrecursor} onChange={(e) => setRunPrecursor(e.target.checked)} />
                <span>Run steady-state simpleFoam (kOmegaSST) RANS precursor before transient DES</span>
              </label>
            )}
            <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input type="checkbox" checked={dryRun} onChange={(e) => setDryRun(e.target.checked)} />
              <span>Dry-Run Verification Mode (generates full real OpenFOAM/preCICE case bundle + benchmark signals in ~4s)</span>
            </label>
          </div>

          <Pipe3DPreview caseType={caseType} pipeIdM={pipeIdM} bendRadiusD={bendRadiusD} branchLenM={dlBranchLen} twLenM={twLen} />

          <button
            onClick={launchJob}
            style={{ marginTop: 16, padding: "0.7rem 1.4rem", background: "#16a34a", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontWeight: 700 }}
          >
            Launch Solver Job
          </button>
        </section>
      )}

      {tab === "monitor" && (
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Live Solver Telemetry {jobId ? `— ${jobId}` : ""}</h2>
            <div style={{ display: "flex", gap: 8 }}>
              {jobsList.length > 0 && (
                <select value={jobId || ""} onChange={(e) => setJobId(e.target.value)} style={{ padding: 6, borderRadius: 6 }}>
                  <option value="" disabled>Select Past Job ({jobsList.length})</option>
                  {jobsList.map((j) => (
                    <option key={j.job_id} value={j.job_id}>
                      {j.job_id} ({j.case_type}) [{j.stage}]
                    </option>
                  ))}
                </select>
              )}
              {jobId && latest?.stage === "RUNNING_SOLVER" && (
                <button
                  onClick={() => fetch(`${API_BASE}/jobs/${jobId}/cancel`, { method: "POST", headers: authHeaders() })}
                  style={{ padding: "6px 12px", background: "#dc2626", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" }}
                >
                  Cancel Job
                </button>
              )}
            </div>
          </div>
          {latest ? (
            <>
              <p>Stage: <strong>{latest.stage}</strong> | Progress: <strong>{latest.progress_pct}%</strong></p>
              <div style={{ width: "100%", height: 10, background: "#0f172a", borderRadius: 6, overflow: "hidden", marginBottom: 16 }}>
                <div style={{ width: `${latest.progress_pct}%`, height: "100%", background: "#38bdf8", transition: "width 0.2s" }} />
              </div>
              <InteractiveChart
                title="Max Courant Number vs Simulation Time"
                xValues={history.map((h) => h.telemetry?.sim_time_s ?? 0)}
                yValues={history.map((h) => h.telemetry?.co_max ?? 0)}
                xLabel="Simulation Time (s)"
                yLabel="Co_max"
              />
              {latest.stage === "COMPLETED" && (
                <button
                  onClick={() => setTab("exports")}
                  style={{ marginTop: 14, padding: "0.6rem 1.2rem", background: "#0284c7", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontWeight: 600 }}
                >
                  Inspect Results &amp; Download Packages &rarr;
                </button>
              )}
            </>
          ) : (
            <p style={{ color: "#94a3b8" }}>No active job selected. Launch one from the CFD/FSI Case Builder.</p>
          )}
        </section>
      )}

      {tab === "exports" && (
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Analysis Results &amp; Download Packages</h2>
            {jobId && (
              <a href={exportUrl("case_bundle_zip")} style={{ padding: "8px 14px", background: "#f59e0b", color: "#0f172a", borderRadius: 6, textDecoration: "none", fontWeight: 700, fontSize: 13 }}>
                Download Full OpenFOAM/preCICE Case (.zip)
              </a>
            )}
          </div>

          {jobId && bend0 && (
            <div style={{ marginTop: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, padding: 12, background: "#0f172a", borderRadius: 8, marginBottom: 14 }}>
                <label style={{ fontSize: 12 }}>Burn-in Trim (s): <strong>{burnIn}</strong>
                  <input type="range" min={0} max={Math.max(0.5, simDuration - 0.5)} step={0.05} value={burnIn} onChange={(e) => setBurnIn(+e.target.value)} style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 12 }}>Low-Pass Cutoff (Hz): <strong>{cutoffHz}</strong>
                  <input type="range" min={30} max={190} step={5} value={cutoffHz} onChange={(e) => setCutoffHz(+e.target.value)} style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 12 }}>Plant Z-Rotation (deg): <strong>{rzDeg}&deg;</strong>
                  <input type="range" min={-180} max={180} step={15} value={rzDeg} onChange={(e) => setRzDeg(+e.target.value)} style={{ width: "100%" }} />
                </label>
                <div style={{ display: "flex", alignItems: "center" }}>
                  <button onClick={reprocessLoads} disabled={reprocBusy} style={{ width: "100%", padding: "8px 10px", background: "#0284c7", color: "#fff", border: "none", borderRadius: 6, fontWeight: 700, cursor: "pointer" }}>
                    {reprocBusy ? "Re-Processing..." : "Re-Process Loads"}
                  </button>
                </div>
              </div>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
                <a href={exportUrl("calculix")} style={{ padding: "8px 12px", background: "#0284c7", color: "#fff", borderRadius: 6, textDecoration: "none" }}>CalculiX (.inp)</a>
                <a href={exportUrl("caesar_csv")} style={{ padding: "8px 12px", background: "#0f766e", color: "#fff", borderRadius: 6, textDecoration: "none" }}>CAESAR II CSV</a>
                <a href={exportUrl("neutral_xml")} style={{ padding: "8px 12px", background: "#4f46e5", color: "#fff", borderRadius: 6, textDecoration: "none" }}>Neutral XML</a>
                <a href={exportUrl("psd_json")} style={{ padding: "8px 12px", background: "#334155", color: "#fff", borderRadius: 6, textDecoration: "none" }}>PSD JSON</a>
              </div>
              <div style={{ display: "flex", gap: 8, marginBottom: 10, alignItems: "center" }}>
                {(["fx", "fy", "fz"] as const).map((ax) => (
                  <button key={ax} onClick={() => setPsdAxis(ax)} style={{ padding: "4px 10px", background: psdAxis === ax ? "#16a34a" : "#334155", color: "#fff", border: "none", borderRadius: 5, cursor: "pointer" }}>
                    {ax.toUpperCase()}
                  </button>
                ))}
                <span style={{ fontSize: 13 }}>
                  Momentum Check: <strong style={{ color: bend0.momentum_check.sign_convention_ok ? "#4ade80" : "#f87171" }}>{bend0.momentum_check.sign_convention_ok ? "PASSED" : "FAILED"}</strong> | Peak = {bend0.axes[psdAxis].peak_freq_hz} Hz | RMS = {bend0.axes[psdAxis].rms_n} N
                </span>
              </div>
              <InteractiveChart
                title={`ELB_01 Plant ${psdAxis.toUpperCase()} Welch PSD`}
                xValues={bend0.axes[psdAxis].freq_hz}
                yValues={bend0.axes[psdAxis].psd_n2_hz}
                xLabel="Frequency (Hz)"
                yLabel="PSD (N²/Hz)"
                color="#4ade80"
                allowLogToggle
              />
            </div>
          )}

          {jobId && reportData?.case_type === "deadleg_fip_les" && (
            <div style={{ marginTop: 14 }}>
              <p>
                Edge: <strong>{reportData.junction_edge}</strong> | Expected f1: <strong>{reportData.expected_quarter_wave_hz} Hz</strong> | Measured Peak: <strong>{reportData.measured_peak_freq_hz} Hz</strong> | SPL: <strong>{reportData.spl_db} dB</strong> (P_rms = {reportData.p_rms_pa} Pa)
              </p>
              <p style={{ color: reportData.lockin_confirmed ? "#f87171" : "#4ade80", fontWeight: 600 }}>{reportData.mitigation_guidance}</p>
              <a href={exportUrl("fip_spl_json")} style={{ display: "inline-block", marginBottom: 12, padding: "8px 12px", background: "#0284c7", color: "#fff", borderRadius: 6, textDecoration: "none" }}>
                Download FIP SPL Report JSON
              </a>
              <InteractiveChart
                title="Dead-Leg Closed-Cap Acoustic Pressure PSD"
                xValues={reportData.spectrum.freq_hz}
                yValues={reportData.spectrum.psd_pa2_hz}
                xLabel="Frequency (Hz)"
                yLabel="PSD (Pa²/Hz)"
                color="#f59e0b"
                allowLogToggle
              />
            </div>
          )}

          {jobId && reportData?.case_type === "thermowell_viv_fsi" && (
            <div style={{ marginTop: 14 }}>
              <p>
                Tip Peak: <strong>{reportData.tip_peak_disp_mm} mm</strong> (A/D = {reportData.a_over_d}) | Dominant Freq: <strong>{reportData.dominant_response_hz} Hz</strong> | Root Stress: <strong>{reportData.root_dynamic_stress_mpa} MPa</strong> | Fatigue SF: <strong>{reportData.fatigue_safety_factor}</strong>
              </p>
              <p style={{ color: reportData.passed_fatigue ? "#4ade80" : "#f87171", fontWeight: 600 }}>{reportData.verdict}</p>
              <a href={exportUrl("viv_report_json")} style={{ display: "inline-block", marginBottom: 12, padding: "8px 12px", background: "#0284c7", color: "#fff", borderRadius: 6, textDecoration: "none" }}>
                Download Thermowell VIV Fatigue Report JSON
              </a>
              <InteractiveChart
                title="Thermowell Tip Displacement PSD (mm²/Hz)"
                xValues={reportData.spectrum.freq_hz}
                yValues={reportData.spectrum.psd_mm2_hz}
                xLabel="Frequency (Hz)"
                yLabel="PSD (mm²/Hz)"
                color="#a78bfa"
                allowLogToggle
              />
            </div>
          )}

          {!reportData && <p style={{ color: "#94a3b8", marginTop: 14 }}>Complete a job (or Dry-Run) to view interactive Plotly charts and download FEA/CFD packages.</p>}
        </section>
      )}
    </main>
  );
}
