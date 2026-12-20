import { StlPreview } from "./components/StlPreview";
import { StlSpoolControls, type StlInfo, type SpoolInput } from "./components/StlSpoolControls";
import { SolverReportDetails } from "./components/SolverReportDetails";
import { SAMPLE_LINES } from "./sampleLines";
import { ScreeningTable, canTransfer, type ScreeningResult, type ScreeningInput } from "./components/ScreeningTable";
import { useEffect, useRef, useState } from "react";
import { InteractiveChart } from "./components/InteractiveChart";
import { Pipe3DPreview } from "./components/Pipe3DPreview";
import { useJobTelemetry } from "./hooks/useJobTelemetry";
import { downloadArtifact, loadApiBase, request } from "./apiClient";
import { ApiConnection } from "./components/ApiConnection";
type TabId = "screen" | "builder" | "monitor" | "exports";
type CaseType = "elbow_fit_des" | "deadleg_fip_les" | "thermowell_viv_fsi" | "stl_spool_des";
export default function App() {
  const [apiBase]=useState(loadApiBase);
  const [apiStatus,setApiStatus]=useState("Checking API");
  const [error,setError]=useState<string|null>(null);
  const [stl,setStl]=useState<StlInfo|null>(null);
  const [spoolInput,setSpoolInput]=useState<SpoolInput|null>(null);
  const [selectedBend,setSelectedBend]=useState("");
  const [stlFile,setStlFile]=useState<File|null>(null);
  const [tab, setTab] = useState<TabId>("screen");
  const [authRequired, setAuthRequired] = useState(false);
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem("ei_jwt_base")===loadApiBase()?sessionStorage.getItem("ei_jwt"):null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [screenResults, setScreenResults] = useState<ScreeningResult[]>([]);
  const [batches, setBatches] = useState<any[]>([]);
  const [jobsList, setJobsList] = useState<any[]>([]);
  const [screenBusy, setScreenBusy] = useState(false);
  const [screenInput, setScreenInput] = useState<ScreeningInput | null>(null);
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
  const [targetFs, setTargetFs] = useState(400.0);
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
  const [dlPressure, setDlPressure] = useState(6.5e6);
  const [dlTemperature, setDlTemperature] = useState(318.15);
  const [dlMolarMass, setDlMolarMass] = useState(18.2);
  const [dlChamfer, setDlChamfer] = useState(0.015);
  // Thermowell VIV FSI fields
  const [twLen, setTwLen] = useState(0.24);
  const [twRootOd, setTwRootOd] = useState(0.026);
  const [twTipOd, setTwTipOd] = useState(0.016);
  const [twTipThickness,setTwTipThickness]=useState(.003);
  const [jobId, setJobId] = useState<string | null>(null);
  const [reportData, setReportData] = useState<any>(null);
  const [psdAxis, setPsdAxis] = useState<"fx" | "fy" | "fz">("fx");
  const [reprocBusy, setReprocBusy] = useState(false);
  const { latest, history, connected, error: telemetryError } = useJobTelemetry(jobId, token, apiBase);
  const epoch=useRef(0);
  const call = async (route:string, options:RequestInit={}) => {
    const current=epoch.current;
    const result=await request(apiBase,route,token,options);
    if(current!==epoch.current)throw new Error("Connection changed");
    return result;
  };
  const download = (fmt:string) => {if(jobId)void downloadArtifact(apiBase,jobId,fmt,token).catch(e=>setError(String(e)));};
  const resetConnection=(_base:string)=>{
    epoch.current++;sessionStorage.removeItem("ei_jwt");sessionStorage.removeItem("ei_jwt_base");
    // The connection control saved the selected base; reload clears all tenant-specific builder data.
    window.location.reload();
  };
  const refreshHistory = () => {
    if(!apiBase)return;
    const handle=(e:unknown)=>setError(String(e));
    void call("/screening/batches").then(r=>r.json()).then(setBatches).catch(handle);
    void call("/jobs").then(r=>r.json()).then(setJobsList).catch(handle);
  };
  useEffect(()=>{
    let active=true;
    if(!apiBase){setApiStatus("Disconnected");return;}
    const controller=new AbortController();
    void request(apiBase,"/health",null,{signal:controller.signal}).then(r=>r.json()).then(h=>{
      if(!active)return;
      setAuthRequired(Boolean(h.auth_enabled));setApiStatus(h.status==="ok"?(h.demo_mode?"Isolated demo API":"Authenticated API"):"API degraded");
      if(!h.auth_enabled||token)refreshHistory();
    }).catch(e=>{if(active){setApiStatus("API unavailable");setError(String(e));}});
    return()=>{active=false;controller.abort();};
  },[apiBase,token]);
  useEffect(()=>{
    setReportData(null);
    if(!jobId||latest?.stage!=="COMPLETED"||latest.job_id!==jobId)return;
    let active=true;
    const controller=new AbortController();
    refreshHistory();
    void call(`/jobs/${jobId}/report`,{signal:controller.signal}).then(r=>r.json()).then(d=>{if(active)setReportData(d);}).catch(e=>{if(active)setError(String(e));});
    return()=>{active=false;controller.abort();};
  },[jobId,latest?.stage,token,apiBase]);
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    try {
    const res = await request(apiBase,"/auth/token",null,{
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });
    if (!res.ok) {
      setAuthError("Invalid credentials");
      return;
    }
    const data = await res.json();
    sessionStorage.setItem("ei_jwt", data.access_token);sessionStorage.setItem("ei_jwt_base",apiBase);
    setToken(data.access_token); setPassword("");
    } catch(e){setAuthError(String(e));}
  }
  async function pollScreeningTask(taskId: string) {
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 350));
      const poll = await call(`/screening/ei/${taskId}`, {  });
      const payload = await poll.json();
      if (payload.status === "FAILURE") throw new Error("Screening failed");
      if (payload.status === "SUCCESS" && payload.results) {
        setScreenResults(payload.results);
        refreshHistory();
        return;
      }
    }
    throw new Error("Screening still running; check batch history.");
  }
  async function runSampleScreening() {
    setScreenBusy(true);
    try {
      const res = await call(`/screening/ei`, {
        method: "POST",
        headers: { "Content-Type": "application/json",  },
        body: JSON.stringify(SAMPLE_LINES),
      });
      const { task_id } = await res.json();
      await pollScreeningTask(task_id);
    } catch(e){setError(String(e));} finally {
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
      const res = await call(`/screening/upload/csv`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (data.task_id) await pollScreeningTask(data.task_id);
    } catch(e){setError(String(e));} finally {
      setScreenBusy(false);
    }
  }
  async function handleXmlUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    const fd = new FormData();
    fd.append("file", f);
    try {
    const res = await call(`/topology/upload/xml`, {
      method: "POST",
      body: fd,
    });
    const data = await res.json();
    const first = data?.lines?.[0];
    if (first) {
      setScreenInput(null);
      setLineId(first.line_id);
      setPipeIdM(first.pipe_id_m);
      setBendRadiusD(first.bend_radius_d);
      setRzDeg(first.plant_rotation_deg?.rz_deg ?? 0);
      if (first.bends?.[0]) {
        setNodeId(first.bends[0].node_id);
        setCofR(first.bends[0].cof_r);
      }
    }
    } catch(e){setError(String(e));}
  }
  async function handleStlUpload(e:React.ChangeEvent<HTMLInputElement>){
    const f=e.target.files?.[0];if(!f)return;setStl(null);
    try{setStl(null);setStlFile(null);setSpoolInput(null);const fd=new FormData();fd.append("file",f);setStl(await(await call("/topology/upload/stl",{method:"POST",body:fd})).json());setStlFile(f);}
    catch(err){setError(String(err));}
  }
  function escalateToBuilder(row: ScreeningResult) {
    if (!canTransfer(row) || !row.input_data) return;
    const input=row.input_data;
    setScreenInput(input);
    if(input.press_bara!=null)setDlPressure(input.press_bara*1e5); if(input.temp_c!=null)setDlTemperature(input.temp_c+273.15);
    if(row.molar_mass_kg_kmol!=null)setDlMolarMass(row.molar_mass_kg_kmol);
    setLineId(row.line_id); setPipeIdM(input.pipe_id_m);
    setDensity(row.density_kg_m3!); setViscosity(row.viscosity_pa_s!);
    setVelocity(row.velocity_m_s!); setDlSoundSpeed(row.sound_speed_m_s!);
    if (row.recommended_module === "deadleg_fip_les") {
      setCaseType("deadleg_fip_les"); setDlBranchId(input.dead_leg_id_m!); setDlBranchLen(input.dead_leg_length_m!);
    } else if (row.recommended_module === "thermowell_viv_fsi") {
      setCaseType("thermowell_viv_fsi"); setTwLen(input.tw_insertion_length_m!); setTwRootOd(input.tw_root_od_m!); setTwTipOd(input.tw_tip_od_m!);
    } else setCaseType("elbow_fit_des");
    setTab("builder");
  }
  async function launchJob() {
    setReportData(null);setError(null);
    if(caseType==="stl_spool_des"&&(!stl||!spoolInput)){setError("Define inlet, outlet, and an interior fluid point before launching STL.");return;}
    try {
    const res = await call(`/jobs/des`, {
      method: "POST",
      headers: { "Content-Type": "application/json",  },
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
        target_fs_hz: targetFs,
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
                operating_pressure_pa:dlPressure, operating_temp_k:dlTemperature,
                molar_mass_kg_kmol:dlMolarMass, chamfer_radius_m:dlChamfer,
              }
            : null,
        thermowell_spec:
          caseType === "thermowell_viv_fsi"
            ? {
                insertion_length_m: twLen,
                root_od_m: twRootOd,
                tip_od_m: twTipOd,
                tip_thickness_m:twTipThickness,
                ...(screenInput?.tw_bore_id_m != null ? {bore_id_m:screenInput.tw_bore_id_m,fillet_radius_m:screenInput.tw_fillet_radius_m,youngs_modulus_pa:screenInput.tw_youngs_modulus_pa,solid_density_kg_m3:screenInput.tw_solid_density_kg_m3,structural_damping_ratio:screenInput.tw_damping_ratio,sensor_density_kg_m3:screenInput.tw_sensor_density_kg_m3}:{}),
              }
            : null,
        stl_spool_spec: caseType==="stl_spool_des" && stl && spoolInput ? {stl_filename:stl.filename,...spoolInput}:null,
        dry_run: dryRun,
        bends: [{ bend_id: "ELB_01", patch_name: caseType==="stl_spool_des"&&spoolInput?spoolInput.force_patch:"elbow_01_wall", node_id: nodeId, cof_r: cofR }],
      }),
    });
    const data = await res.json();
    setJobId(data.job_id);
    refreshHistory();
    setTab("monitor");
    }catch(e){setError(String(e));}
  }
  async function reprocessLoads() {
    if (!jobId) return;
    setReprocBusy(true);
    try {
      const res = await call(`/jobs/${jobId}/reprocess`, {
        method: "POST",
        headers: { "Content-Type": "application/json",  },
        body: JSON.stringify({
          burn_in_s: burnIn,
          lowpass_cutoff_hz: cutoffHz,
          target_fs_hz: targetFs,
          plant_rotation_deg: { rx_deg: 0, ry_deg: 0, rz_deg: rzDeg },
        }),
      });
      if (res.ok) setReportData(await res.json());
    } catch(e){setError(String(e));} finally {
      setReprocBusy(false);
    }
  }
  if (authRequired && !token) {
    return (
      <main style={{ fontFamily: "system-ui, sans-serif", maxWidth: 400, margin: "6rem auto", padding: 24, background: "#1e293b", borderRadius: 12, border: "1px solid #334155" }}>
        <ApiConnection base={apiBase} status={apiStatus} onChange={resetConnection}/>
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
  const bendNames=Object.keys(reportData?.bends??{});
  const activeBend=bendNames.includes(selectedBend)?selectedBend:bendNames[0];
  const bend0=activeBend?reportData?.bends?.[activeBend]:null;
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
                resetConnection(apiBase);
              }}
              style={{ padding: "4px 10px", background: "#334155", color: "#fff", border: "none", borderRadius: 5, cursor: "pointer" }}
            >
              Sign Out
            </button>
          )}
        </div>
      </header>
      <ApiConnection base={apiBase} status={apiStatus} onChange={resetConnection}/>
      {(error||telemetryError) && <p role="alert" style={{color:"#f87171"}}>{error||telemetryError} <button onClick={()=>setError(null)}>Dismiss</button></p>}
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
                <input type="file" accept=".csv,.xlsx" onChange={handleCsvUpload} style={{ display: "none" }} />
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
                    call(`/screening/batches/${e.target.value}`, {  })
                      .then((r) => r.json())
                      .then((d) => setScreenResults(d.results || [])).catch(e=>setError(String(e)));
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
          <p style={{fontSize:12,color:"#cbd5e1"}}>Supply composition JSON and EOS, or sourced fluid properties (density kg/m³, viscosity Pa·s, sound speed m/s, molar mass kg/kmol and source). Missing values remain unassessed.</p>
          {screenResults.length > 0 && <ScreeningTable rows={screenResults} onTransfer={escalateToBuilder}/>}
        </section>
      )}
      {tab === "builder" && (
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Parameterized OpenFOAM / preCICE Case Builder</h2>
            <div className="case-controls" style={{ display: "flex", flexWrap:"wrap", gap: 8, minWidth:0, maxWidth:"100%" }}>
              <select value={caseType} onChange={(e) => {setScreenInput(null);setCaseType(e.target.value as CaseType);}} style={{ padding: 7, borderRadius: 6, fontWeight: 600 }}>
                <option value="elbow_fit_des">Elbow FIT (OpenFOAM kOmegaSSTIDDES)</option>
                <option value="deadleg_fip_les">Dead-Leg FIP (Compressible LES rhoPimpleFoam)</option>
                <option value="thermowell_viv_fsi">Thermowell VIV (OpenFOAM + preCICE + CalculiX FSI)</option>
                <option value="stl_spool_des">Arbitrary Multi-Bend Spool (STL + snappyHexMesh DES)</option>
              </select>
              {caseType==="stl_spool_des" && <label>Upload STL <input type="file" accept=".stl" onChange={handleStlUpload}/>{stl && <span>{stl.original_name}: {stl.triangles} triangles</span>}</label>}
              {caseType === "elbow_fit_des" && (
                <label style={{ padding: "0.45rem 0.85rem", background: "#4f46e5", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>
                  Import 3D Piping XML
                  <input type="file" accept=".xml" onChange={handleXmlUpload} style={{ display: "none" }} />
                </label>
              )}
            </div>
          </div>
          {caseType==="stl_spool_des"&&stl&&<StlSpoolControls key={stl.filename} info={stl} onChange={setSpoolInput}/>}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: 12, marginTop: 14 }}>
            <label>Line ID<input value={lineId} onChange={(e) => {setScreenInput(null);setLineId(e.target.value);}} style={{ width: "100%", padding: 6 }} /></label>
            <label>Pipe ID (m)<input type="number" step="0.001" value={pipeIdM} onChange={(e) => setPipeIdM(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Density (kg/m&sup3;)<input type="number" step="0.1" value={density} onChange={(e) => setDensity(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Viscosity (Pa&middot;s)<input type="number" step="1e-6" value={viscosity} onChange={(e) => setViscosity(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Inlet Velocity (m/s)<input type="number" step="0.5" value={velocity} onChange={(e) => setVelocity(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Duration (s)<input type="number" step="0.5" value={simDuration} onChange={(e) => setSimDuration(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Burn-in trim (s)<input type="number" min={0} step="0.01" max={simDuration} value={burnIn} onChange={(e) => setBurnIn(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Output sampling (Hz)<input type="number" min={50} value={targetFs} onChange={e=>setTargetFs(+e.target.value)} style={{ width:"100%",padding:6 }}/></label>
            <label>Low-pass (Hz)<input type="number" min={10} max={targetFs/2} value={cutoffHz} onChange={e=>setCutoffHz(+e.target.value)} style={{ width:"100%",padding:6 }}/></label>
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
                <label>Pressure (Pa absolute)<input type="number" value={dlPressure} onChange={e=>setDlPressure(+e.target.value)} style={{width:"100%",padding:6}}/></label>
                <label>Temperature (K)<input type="number" value={dlTemperature} onChange={e=>setDlTemperature(+e.target.value)} style={{width:"100%",padding:6}}/></label>
                <label>Molar mass (kg/kmol)<input type="number" value={dlMolarMass} onChange={e=>setDlMolarMass(+e.target.value)} style={{width:"100%",padding:6}}/></label>
                {dlEdge==="chamfered" && <label>Chamfer (m)<input type="number" step=".001" value={dlChamfer} onChange={e=>setDlChamfer(+e.target.value)} style={{width:"100%",padding:6}}/></label>}
                <label>Tee Edge Geometry
                  <select value={dlEdge} onChange={(e) => setDlEdge(e.target.value as "sharp" | "chamfered")} style={{ width: "100%", padding: 6 }}>
                    <option value="sharp">Sharp Edge (Baseline)</option>
                    <option value="chamfered">Chamfered Edge (candidate)</option>
                  </select>
                </label>
              </>
            )}
            {caseType === "thermowell_viv_fsi" && (
              <>
                <label>Insertion Length (m)<input type="number" step="0.01" value={twLen} onChange={(e) => setTwLen(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Root OD (m)<input type="number" step="0.001" value={twRootOd} onChange={(e) => setTwRootOd(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Closed tip thickness (m)<input type="number" step=".001" value={twTipThickness} onChange={e=>setTwTipThickness(+e.target.value)} style={{width:"100%",padding:6}}/></label>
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
              <span>Synthetic regression mode — generated signals; no solver or mesh QA performed</span>
            </label>
          </div>
          {caseType==="stl_spool_des" ? (stl&&stlFile?<StlPreview file={stlFile} info={stl}/>:<p>Upload a fluid-volume STL to preview its actual geometry.</p>) : <Pipe3DPreview caseType={caseType} pipeIdM={pipeIdM} bendRadiusD={bendRadiusD} branchLenM={dlBranchLen} twLenM={twLen} />}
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
              {jobId && latest && !["COMPLETED","FAILED","CANCELLED","CANCEL_REQUESTED","REPROCESSING"].includes(latest.stage) && (
                <button
                  onClick={() => void call(`/jobs/${jobId}/cancel`, {method:"POST"}).catch(e=>setError(String(e)))}
                  style={{ padding: "6px 12px", background: "#dc2626", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" }}
                >
                  Cancel Job
                </button>
              )}
            </div>
          </div>
          {latest ? (
            <>
              <p>Run: <strong>{latest.run_kind}</strong> | Stage: <strong>{latest.stage}</strong> | Progress: <strong>{latest.progress_pct}%</strong></p>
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
              <button onClick={()=>download("case_bundle_zip")} style={{ padding: "8px 14px", background: "#f59e0b", color: "#0f172a", borderRadius: 6, textDecoration: "none", fontWeight: 700, fontSize: 13 }}>
                Download Full OpenFOAM/preCICE Case (.zip)
              </button>
            )}
          </div>
          {reportData?.run_kind && <p><strong>{reportData.run_kind}</strong> — {reportData.run_kind==="SYNTHETIC_REGRESSION"?"Not a live solver result or plant qualification.":"Engineering qualification remains pending."}</p>}
          {jobId && bend0 && (
            <div style={{ marginTop: 14 }}>
              <label>Force integration region <select value={activeBend} onChange={e=>setSelectedBend(e.target.value)}>{bendNames.map(name=><option key={name}>{name}</option>)}</select></label>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, padding: 12, background: "#0f172a", borderRadius: 8, marginBottom: 14 }}>
                <label style={{ fontSize: 12 }}>Burn-in Trim (s): <strong>{burnIn}</strong>
                  <input type="range" min={0} max={Math.max(0.5, simDuration - 0.5)} step={0.05} value={burnIn} onChange={(e) => setBurnIn(+e.target.value)} style={{ width: "100%" }} />
                </label>
                <label style={{ fontSize: 12 }}>Low-Pass Cutoff (Hz): <strong>{cutoffHz}</strong>
                  <input type="range" min={10} max={Math.max(10,targetFs/2-1)} step={5} value={cutoffHz} onChange={(e) => setCutoffHz(+e.target.value)} style={{ width: "100%" }} />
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
                <button onClick={()=>download("calculix")} style={{ padding: "8px 12px", background: "#0284c7", color: "#fff", borderRadius: 6, textDecoration: "none" }}>CalculiX (.inp)</button>
                <button onClick={()=>download("caesar_csv")} style={{ padding: "8px 12px", background: "#0f766e", color: "#fff", borderRadius: 6, textDecoration: "none" }}>Neutral load CSV</button>
                <button onClick={()=>download("neutral_xml")} style={{ padding: "8px 12px", background: "#4f46e5", color: "#fff", borderRadius: 6, textDecoration: "none" }}>Neutral XML</button>
                <button onClick={()=>download("psd_json")} style={{ padding: "8px 12px", background: "#334155", color: "#fff", borderRadius: 6, textDecoration: "none" }}>PSD JSON</button>
              </div>
              <div style={{ display: "flex", gap: 8, marginBottom: 10, alignItems: "center" }}>
                {(["fx", "fy", "fz"] as const).map((ax) => (
                  <button key={ax} onClick={() => setPsdAxis(ax)} style={{ padding: "4px 10px", background: psdAxis === ax ? "#16a34a" : "#334155", color: "#fff", border: "none", borderRadius: 5, cursor: "pointer" }}>
                    {ax.toUpperCase()}
                  </button>
                ))}
                <span style={{ fontSize: 13 }}>
                  Inertial sign diagnostic (not a balance): <strong style={{ color: "#f59e0b" }}>{bend0.momentum_check.sign_convention_ok===null ? "not applicable" : bend0.momentum_check.sign_convention_ok ? "expected sign" : "different sign"}</strong> | Peak = {bend0.axes[psdAxis].peak_freq_hz ?? "unresolved"} Hz | RMS = {bend0.axes[psdAxis].rms_n} N
                </span>
              </div>
              <InteractiveChart
                title={`${activeBend} Plant ${psdAxis.toUpperCase()} Welch PSD`}
                xValues={bend0.axes[psdAxis].freq_hz}
                yValues={bend0.axes[psdAxis].psd_n2_hz}
                xLabel="Frequency (Hz)"
                yLabel="PSD (N²/Hz)"
                color="#4ade80"
                allowLogToggle
              />
            </div>
          )}
          <SolverReportDetails jobId={jobId} reportData={reportData} download={download}/>
          {!reportData && <p style={{ color: "#94a3b8", marginTop: 14 }}>Complete a job (or Dry-Run) to view interactive Plotly charts and download FEA/CFD packages.</p>}
        </section>
      )}
    </main>
  );
}
