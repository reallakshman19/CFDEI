import {plantWorkingCaseContext} from './workspace/plantCaseIdentity';
import type {BatchCase,BatchSource} from './engineering/plantBatch';
import {DesktopWorkspaceProvider} from './components/DesktopWorkspace';
import {ResultHubProvider,useResultHub} from './components/ResultHubContext';
import { OfflineDelivery, useOnlineStatus } from "./components/OfflineDelivery";
import type { StlInfo, SpoolInput } from "./components/StlSpoolControls";
import type { ReprocessInput } from "./components/ForceResults";
import { SAMPLE_LINES } from "./sampleLines";
import type {ScreeningResult} from "./components/ScreeningTable";
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {usePreparedCaseExport} from "./hooks/usePreparedCaseExport";
import { useJobTelemetry } from "./hooks/useJobTelemetry";
import { downloadArtifact, loadApiBase, request } from "./apiClient";
import { type LocalDraft,type LocalProject,resultCsv,meshCsv } from "./engineering/project";
import {LocalResult} from "./components/LocalResult";
import {CaseDecision,CaseProvenance} from "./components/CaseReviewSummary";
import {newCaseContext} from "./engineering/casePresentation";
import {profiles} from "./engineering/profiles";
import {evidenceCategory,methodBasis} from "./engineering/guidedCase";
import { MechanismWorkbench } from "./components/MechanismWorkbench";
import type {NativeBenchmark} from "./engineering/nativeBenchmarks";
import {saveJson,type ScreeningReceipt} from "./engineering/localScreeningBatch";
import {benchmarkInputs} from "./engineering/benchmarks";
import type {PlantSession} from "./components/PlantBatchPanel";
import {freshRegisterView} from "./workspace/plantRegisterView";
import type {ExpectedJob} from "./engineering/nativeBundle";
import type {LocalStl} from "./engineering/nativeLocalStl";
const FivPlantNavigator=lazy(()=>import("./components/FivPlantNavigator").then(m=>({default:m.FivPlantNavigator})));
const LocalScreeningBatch=lazy(()=>import("./components/LocalScreeningBatch").then(m=>({default:m.LocalScreeningBatch})));
const ScreeningMethodDirectory=lazy(()=>import("./components/ScreeningMethodDirectory").then(m=>({default:m.ScreeningMethodDirectory})));
// Native-case views render only after an STL, preflight or connected job exists;
// keeping them out of the first load protects the initial JavaScript budget.
// Both native benchmark controls and telemetry charts are unreachable in
// the initial browser-only calculation. Load them with their own view.
const ScreeningTable=lazy(()=>import("./components/ScreeningTable").then(m=>({default:m.ScreeningTable})));
const ApiConnection=lazy(()=>import("./components/ApiConnection").then(m=>({default:m.ApiConnection})));
const NativeBenchmarkPicker=lazy(()=>import("./components/NativeBenchmarkPicker").then(m=>({default:m.NativeBenchmarkPicker})));
const InteractiveChart=lazy(()=>import("./components/InteractiveChart").then(m=>({default:m.InteractiveChart})));
const StlPreview=lazy(()=>import("./components/StlPreview").then(m=>({default:m.StlPreview})));
const StlSpoolControls=lazy(()=>import("./components/StlSpoolControls").then(m=>({default:m.StlSpoolControls})));
const SolverReportDetails=lazy(()=>import("./components/SolverReportDetails").then(m=>({default:m.SolverReportDetails})));
const ForceResults=lazy(()=>import("./components/ForceResults").then(m=>({default:m.ForceResults})));
const NativeMeshPreflight=lazy(()=>import("./components/NativeMeshPreflight").then(m=>({default:m.NativeMeshPreflight})));
const MeshQaReceipt=lazy(()=>import("./components/NativeMeshPreflight").then(m=>({default:m.MeshQaReceipt})));
const NativeBundleExport=lazy(()=>import("./components/NativeBundleExport"));
const NativeBundleResults=lazy(()=>import("./components/NativeBundleResults"));
const PlantBatchPanel=lazy(()=>import("./components/PlantBatchPanel"));
const deferred=(node:ReactNode)=><Suspense fallback={<p>Loading native case view…</p>}>{node}</Suspense>;
type TabId = "screen" | "builder" | "monitor" | "exports" | "local";
type CaseType = "elbow_fit_des" | "deadleg_fip_les" | "thermowell_viv_fsi" | "stl_spool_des";
const ResultInventoryPanel=lazy(()=>import("./components/ResultInventoryPanel"));
export default function App(){return <ResultHubProvider><MainApp/></ResultHubProvider>}
function MainApp() {
  const {resetNavigation}=useResultHub();
  const online=useOnlineStatus();
  // Presentation opt-in only. Never changes a method, physical draft or solver default.
  const [desktopView,setDesktopView]=useState(()=>{try{return localStorage.getItem("cfdei-desktop-workspace")==="enabled"}catch{return false}});
  function toggleDesktopView(){setDesktopView(p=>{const next=!p;try{localStorage.setItem("cfdei-desktop-workspace",next?"enabled":"legacy")}catch{}return next})}

  // Session-scoped opt-in: a saved endpoint alone never enables network activity.
  const [nativeMode,setNativeMode]=useState(()=>{try{return sessionStorage.getItem("cfdei-native-mode")==="enabled";}catch{return false;}});
  const nativeModeRef=useRef(nativeMode);nativeModeRef.current=nativeMode;
  const [apiBase]=useState(loadApiBase);
  const [plantDraftError,setPlantDraftError]=useState("");
  const [apiStatus,setApiStatus]=useState(nativeMode?"Checking API":"Static workspace");
  const [error,setError]=useState<string|null>(null);
  const [stl,setStl]=useState<StlInfo|null>(null),[spoolInput,setSpoolInput]=useState<SpoolInput|null>(null);
  const [externalBuilder,setExternalBuilder]=useState(false),[externalExpected,setExternalExpected]=useState<ExpectedJob|null>(null);
  const [externalStl,setExternalStl]=useState<{file:File;buffer:ArrayBuffer;parsed:LocalStl;info:StlInfo}|null>(null),[externalSpool,setExternalSpool]=useState<SpoolInput|null>(null),[externalStlError,setExternalStlError]=useState(""),[externalStlReading,setExternalStlReading]=useState(false);
  const externalStlGeneration=useRef(0);
  async function readExternalStl(file:File){const id=++externalStlGeneration.current;setExternalStl(null);setExternalSpool(null);setExternalStlError("");setExternalStlReading(true);
    try{if(file.size>20*1024**2)throw Error("Local STL exceeds 20 MiB");const buffer=await file.arrayBuffer();const {inspectLocalStl}=await import("./engineering/nativeLocalStl");const parsed=inspectLocalStl(buffer);if(id===externalStlGeneration.current)setExternalStl({file,buffer,parsed,info:{filename:"local-fluid-volume.stl",original_name:file.name,triangles:parsed.triangles,format:parsed.format,solids:parsed.solids,centroid:parsed.centroid}});}
    catch(e){if(id===externalStlGeneration.current)setExternalStlError(String(e));}finally{if(id===externalStlGeneration.current)setExternalStlReading(false);}
  }
  const [stlFile,setStlFile]=useState<File|null>(null);
  const [tab, setTab] = useState<TabId>("local");
  const pendingRouteFocus=useRef<TabId|null>(null);
  useLayoutEffect(()=>{if(pendingRouteFocus.current!==tab)return;pendingRouteFocus.current=null;const target=document.getElementById("current-workspace");target?.focus({preventScroll:true});target?.scrollIntoView({block:"start"});},[tab]);
  useEffect(()=>{window.scrollTo(0,0);},[tab]);
  const focusLocalGeometry=useRef(false);
  const [localDraft,setLocalDraft]=useState<LocalDraft|null>(null),[localEntry,setLocalEntry]=useState(0),[localCase,setLocalCase]=useState<LocalProject|null>(null);
  const registerDraftRef=useRef<LocalDraft|null>(null);
  const preparedLocalExport=usePreparedCaseExport(tab==="exports"?localCase:null);
  useEffect(()=>{if(tab==="local"&&focusLocalGeometry.current){focusLocalGeometry.current=false;requestAnimationFrame(()=>document.getElementById("uxml-import")?.focus());}},[tab,localEntry]);
  const [connectionOpen,setConnectionOpen]=useState(nativeMode),[screenMethodsOpen,setScreenMethodsOpen]=useState(false);
  const [localBatchRows,setLocalBatchRows]=useState<ScreeningReceipt[]>([]);
  const [plantSession,setPlantSession]=useState<PlantSession|null>(null);
  const [activePlantSource,setActivePlantSource]=useState<{sha:string;index:number;caseId:string}|null>(null),[pendingPlantNext,setPendingPlantNext]=useState<number|null>(null);
  const [plantView,setPlantView]=useState(freshRegisterView);
  const [authRequired, setAuthRequired] = useState(false);
  const [token, setToken] = useState<string | null>(() => sessionStorage.getItem("ei_jwt_base")===loadApiBase()?sessionStorage.getItem("ei_jwt"):null);
  const backendReady=nativeMode&&online&&!!apiBase&&["Authenticated API","Sign in required","Isolated demo API"].includes(apiStatus)&&(!authRequired||!!token);
  const [username,setUsername]=useState(""),[password,setPassword]=useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [screenResults, setScreenResults] = useState<ScreeningResult[]>([]);
  const [batches,setBatches]=useState<any[]>([]),[jobsList,setJobsList]=useState<any[]>([]);
  const [screenBusy, setScreenBusy] = useState(false);
  // Builder State (supports all 3 physics modules)
  const [caseType, setCaseType] = useState<CaseType>("elbow_fit_des");
  const [nativeBenchmarkLoaded,setNativeBenchmarkLoaded]=useState("");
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
  const [meshProfile,setMeshProfile]=useState<""|"coarse"|"medium"|"fine">("");
  const [dlGeometry,setDlGeometry]=useState<"square_surrogate"|"circular_saddle">("square_surrogate");
  const [dlCells,setDlCells]=useState(8);
  const [captureWindows,setCaptureWindows]=useState(false);
  const [dlProbeFractions,setDlProbeFractions]=useState("");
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
  const [twSectors,setTwSectors]=useState("");const [twAxial,setTwAxial]=useState("");
  const [twMaterial,setTwMaterial]=useState({bore_id_m:.0066,fillet_radius_m:0,youngs_modulus_pa:1.93e11,solid_density_kg_m3:8000,poisson_ratio:.30,structural_damping_ratio:.0005,sensor_density_kg_m3:2707.1,endurance_limit_mpa:165});
  const [submittedMesh,setSubmittedMesh]=useState<{jobId:string;requestJson:string}|null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [reportState, setReportState] = useState<{jobId:string; data:any}|null>(null);
  const reportData=reportState?.jobId===jobId?reportState.data:null;
  const activeJobRef=useRef(jobId);activeJobRef.current=jobId;
  const { latest: telemetry, history, connected, error: telemetryError,lastUpdate } = useJobTelemetry(nativeMode?jobId:null, token, online&&nativeMode?apiBase:"");
  const latest=telemetry?.job_id===jobId?telemetry:null;
  const [cancelPending,setCancelPending]=useState<string|null>(null);
  const epoch=useRef(0);
  const call = async (route:string, options:RequestInit={}) => {
    if(!nativeModeRef.current)throw new Error("Native mode is disabled");
    const current=epoch.current;
    const result=await request(apiBase,route,token,options);
    if(current!==epoch.current)throw new Error("Connection changed");
    return result;
  };
  const download = (fmt:string) => {if(jobId&&backendReady&&latest?.stage==="COMPLETED"&&reportState?.jobId===jobId)void downloadArtifact(apiBase,jobId,fmt,token).catch(e=>setError(String(e)));};
  const resetConnection=(_base:string)=>{
    epoch.current++;sessionStorage.removeItem("ei_jwt");sessionStorage.removeItem("ei_jwt_base");
    // The connection control saved the selected base; reload clears all tenant-specific builder data.
    window.location.reload();
  };
  const refreshHistory = () => {
    if(!nativeModeRef.current||!apiBase||!online)return;
    const handle=(e:unknown)=>setError(String(e));
    void call("/screening/batches").then(r=>r.json()).then(setBatches).catch(handle);
    void call("/jobs").then(r=>r.json()).then(setJobsList).catch(handle);
  };
  useEffect(()=>{
    let active=true;
    if(!nativeMode){setApiStatus("Static workspace");return;}
    if(!apiBase){setApiStatus("Disconnected");return;}
    if(!online){setApiStatus("Offline");return;}
    const controller=new AbortController();
    void request(apiBase,"/health",null,{signal:controller.signal}).then(r=>r.json()).then(h=>{
      if(!active)return;
      setAuthRequired(Boolean(h.auth_enabled));setApiStatus(h.status==="ok"?(h.demo_mode?"Isolated demo API":h.auth_enabled&&!token?"Sign in required":"Authenticated API"):"API degraded");
      if(!h.auth_enabled||token)refreshHistory();
    }).catch(e=>{if(active){setApiStatus("API unavailable");setError(String(e));}});
    return()=>{active=false;controller.abort();};
  },[apiBase,token,online,nativeMode]);
  useEffect(()=>{
    setReportState(null);
    if(!nativeMode||!online||!jobId||latest?.stage!=="COMPLETED"||latest.job_id!==jobId)return;
    let active=true;
    const controller=new AbortController();
    refreshHistory();
    void call(`/jobs/${jobId}/report`,{signal:controller.signal}).then(r=>r.json()).then(d=>{if(active){if(d?.job_id&&d.job_id!==jobId)throw Error("Native report job ID does not match selected job");setReportState({jobId,data:d});}}).catch(e=>{if(active)setError(String(e));});
    return()=>{active=false;controller.abort();};
  },[jobId,latest?.stage,token,apiBase,online,nativeMode]);
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    if(!nativeModeRef.current)return;
    const loginEpoch=epoch.current;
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
    if(!nativeModeRef.current||loginEpoch!==epoch.current)return;
    sessionStorage.setItem("ei_jwt", data.access_token);sessionStorage.setItem("ei_jwt_base",apiBase);
    setToken(data.access_token); setPassword("");
    } catch(e){if(nativeModeRef.current&&loginEpoch===epoch.current)setAuthError(String(e));}
  }
  async function pollScreeningTask(taskId: string) {
    const started=epoch.current;
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, 350));
      if(started!==epoch.current||!nativeModeRef.current)throw Error("Native mode changed");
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
    if(!backendReady)return;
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
    if(!backendReady)return;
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
    if(!backendReady)return;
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
    const f=e.target.files?.[0];if(!f||!backendReady)return;setStl(null);
    try{setStl(null);setStlFile(null);setSpoolInput(null);const fd=new FormData();fd.append("file",f);setStl(await(await call("/topology/upload/stl",{method:"POST",body:fd})).json());setStlFile(f);}
    catch(err){setError(String(err));}
  }
  async function escalateToBuilder(row: ScreeningResult) {
    const {canTransfer}=await import("./components/ScreeningTable");
    setNativeBenchmarkLoaded("");
    if (!canTransfer(row) || !row.input_data) return;
    const input=row.input_data;
    if(input.press_bara!=null)setDlPressure(input.press_bara*1e5); if(input.temp_c!=null)setDlTemperature(input.temp_c+273.15);
    if(row.molar_mass_kg_kmol!=null)setDlMolarMass(row.molar_mass_kg_kmol);
    setLineId(row.line_id); setPipeIdM(input.pipe_id_m);
    setDensity(row.density_kg_m3!); setViscosity(row.viscosity_pa_s!);
    setVelocity(row.velocity_m_s!); setDlSoundSpeed(row.sound_speed_m_s!);
    if (row.recommended_module === "deadleg_fip_les") {
      setCaseType("deadleg_fip_les"); setDlBranchId(input.dead_leg_id_m!); setDlBranchLen(input.dead_leg_length_m!);
    } else if (row.recommended_module === "thermowell_viv_fsi") {
      setCaseType("thermowell_viv_fsi"); setTwLen(input.tw_insertion_length_m!); setTwRootOd(input.tw_root_od_m!); setTwTipOd(input.tw_tip_od_m!);
      setTwMaterial(m=>({...m,bore_id_m:input.tw_bore_id_m??m.bore_id_m,fillet_radius_m:input.tw_fillet_radius_m??m.fillet_radius_m,youngs_modulus_pa:input.tw_youngs_modulus_pa??m.youngs_modulus_pa,solid_density_kg_m3:input.tw_solid_density_kg_m3??m.solid_density_kg_m3,structural_damping_ratio:input.tw_damping_ratio??m.structural_damping_ratio,sensor_density_kg_m3:input.tw_sensor_density_kg_m3??m.sensor_density_kg_m3}));
    } else setCaseType("elbow_fit_des");
    setExternalBuilder(false);setTab("builder");
  }
  function openLocalDraft(row: ScreeningResult){
    const i=row.input_data;if(!i)return;
    const fields={density_kg_m3:row.density_kg_m3??undefined,viscosity_pa_s:row.viscosity_pa_s??undefined,velocity_m_s:row.velocity_m_s??undefined};
    if(row.recommended_module==="deadleg_fip_les"){
      setLocalDraft({method:"FIP_EI",inputs:{...fields,main_id_m:i.pipe_id_m,diameter_m:i.dead_leg_id_m??undefined,length_m:i.dead_leg_length_m??undefined,sound_m_s:row.sound_speed_m_s??undefined}});
    }else if(row.recommended_module==="thermowell_viv_fsi"){
      setLocalDraft({method:"TW",inputs:{...fields,length_m:i.tw_insertion_length_m??undefined,root_od_m:i.tw_root_od_m??undefined,tip_od_m:i.tw_tip_od_m??undefined,bore_m:i.tw_bore_id_m??undefined,young_pa:i.tw_youngs_modulus_pa??undefined,solid_density:i.tw_solid_density_kg_m3??undefined}});
    }else{
      setLocalDraft({method:"FIT",inputs:{...fields,units:"SI",phase:row.fluid_type??undefined,od_m:i.wall_thickness_m===undefined?undefined:i.pipe_id_m+2*i.wall_thickness_m,id_m:i.pipe_id_m,wall_m:i.wall_thickness_m,span_m:i.span_length_m??undefined,support:i.support_class??undefined,fn_hz:i.fit_natural_frequency_hz??undefined,mass_flow_kg_s:i.mass_flow_kg_s??undefined,source:row.fluid_provenance??undefined}});
    }
    resetNavigation();setLocalEntry(n=>n+1);setTab("local");
  }
  function loadNativeBenchmark(b:NativeBenchmark){
    setCaseType(b.kind);setLineId(b.id);setPipeIdM(b.pipeId);setDensity(b.density);setViscosity(b.viscosity);setVelocity(b.velocity);
    setSimDuration(b.duration);setBurnIn(b.burn);setTargetFs(b.fs);setCutoffHz(b.cutoff);setMeshProfile(b.mesh);
    setRunPrecursor(b.precursor);setDryRun(false);setNodeId(1050);setRzDeg(0);setCofR([0,0,0]);setCaptureWindows(b.kind==="thermowell_viv_fsi");setError(null);
    if(b.kind==="elbow_fit_des")setBendRadiusD(b.radius);
    if(b.kind==="deadleg_fip_les"){setDlGeometry(b.geometry);setDlCells(b.cells);setDlBranchLen(b.length);setDlBranchId(b.diameter);setDlEdge("sharp");setDlChamfer(0);setDlSoundSpeed(347.2);setDlPressure(101325);setDlTemperature(300);setDlMolarMass(28.97);setDlProbeFractions(b.probes);}
    if(b.kind==="thermowell_viv_fsi"){setTwLen(.2);setTwRootOd(.024);setTwTipOd(.024);setTwTipThickness(.003);setTwSectors(String(b.sectors));setTwAxial(String(b.axial));setTwMaterial({bore_id_m:.008,fillet_radius_m:0,youngs_modulus_pa:1.93e11,solid_density_kg_m3:8000,poisson_ratio:.3,structural_damping_ratio:.0005,sensor_density_kg_m3:2707.1,endurance_limit_mpa:165});}
    setNativeBenchmarkLoaded(b.label+" — "+b.source);
  }
  function nativeRequest(){const stlObj=externalBuilder?externalStl?.info:stl,spool=externalBuilder?externalSpool:spoolInput;return {
        line_id:lineId,case_type:caseType,
        pipe_id_m:pipeIdM,bend_radius_d:bendRadiusD,
        density_kg_m3:density,viscosity_pa_s:viscosity,
        inlet_velocity_m_s:velocity,sim_duration_s:simDuration,
        mesh_profile:caseType==="stl_spool_des"?null:meshProfile||null,
        capture_interface_windows:caseType==="thermowell_viv_fsi"&&captureWindows,
        burn_in_s:burnIn,target_fs_hz:targetFs,lowpass_cutoff_hz:cutoffHz,
        run_precursor_rans: runPrecursor,
        plant_rotation_deg: { rx_deg: 0, ry_deg: 0, rz_deg: rzDeg },
        dead_leg_spec:
          caseType === "deadleg_fip_les"
            ? {
                branch_id_m:dlBranchId,branch_length_m:dlBranchLen,
                pressure_probe_fractions:dlProbeFractions.trim()?dlProbeFractions.split(",").map(x=>Number(x.trim())):null,
                geometry:dlGeometry,circular_cells_per_diameter:dlCells,
                junction_edge: dlGeometry==="circular_saddle"?"sharp":dlEdge,
                sound_speed_m_s: dlSoundSpeed,
                operating_pressure_pa:dlPressure, operating_temp_k:dlTemperature,
                molar_mass_kg_kmol:dlMolarMass, chamfer_radius_m:dlChamfer,
              }
            : null,
        thermowell_spec:
          caseType === "thermowell_viv_fsi"
            ? {
                insertion_length_m:twLen,root_od_m:twRootOd,
                tip_od_m: twTipOd,
                tip_thickness_m:twTipThickness,
                solid_circumferential_sectors:twSectors?Number(twSectors):null,solid_axial_cells:twAxial?Number(twAxial):null,
                ...twMaterial,
              }
            : null,
        stl_spool_spec: caseType==="stl_spool_des" && stlObj && spool ? {stl_filename:stlObj.filename,...spool}:null,
        dry_run: dryRun,
        bends: [{ bend_id: "ELB_01", patch_name: caseType==="stl_spool_des"&&spool?spool.force_patch:"elbow_01_wall", node_id: nodeId, cof_r: cofR },
          ...(caseType==="stl_spool_des"&&spool?spool.additional_walls.map(b=>({...b,bend_id:"STL_"+b.patch_name.toUpperCase()})):[])],
      };}
  const currentRequest=nativeRequest();
  const requestJson=JSON.stringify(currentRequest);
  // Native geometry/mesh preflight is not part of the cold local calculation.
  // Retain the original synchronous evaluation once the module has loaded;
  // while loading (or on load failure) native job launch remains blocked.
  const [preflightModule,setPreflightModule]=useState<typeof import("./engineering/nativePreflight")|null>(null);
  const [preflightLoadError,setPreflightLoadError]=useState("");
  useEffect(()=>{
    if(tab!=="builder"||preflightModule)return;let current=true;setPreflightLoadError("");
    void import("./engineering/nativePreflight").then(m=>{if(current)setPreflightModule(m)}).catch(e=>{if(current)setPreflightLoadError(String(e))});
    return ()=>{current=false;};
  },[tab,preflightModule]);
  const preflight=tab==="builder"&&preflightModule?preflightModule.nativePreflight(currentRequest):null;
  async function launchJob() {
    setReportState(null);setError(null);
    if(caseType==="stl_spool_des"&&(!stl||!spoolInput)){setError("Define inlet, outlet, interior fluid point and any selected region mappings before launching STL.");return;}
    if(caseType==="stl_spool_des"&&spoolInput){
      const nodes=[nodeId,...spoolInput.additional_walls.map(b=>b.node_id)];
      if(new Set(nodes).size!==nodes.length){setError("Assign distinct FEA nodes to the selected wall regions.");return;}
    }
    if(!backendReady||!preflightModule||preflight?.issues.length)return;
    try {
    const res = await call(`/jobs/des`, {method:"POST",headers:{"Content-Type":"application/json"},body:requestJson});
    const data = await res.json();
    setJobId(data.job_id);
    setSubmittedMesh({jobId:data.job_id,requestJson});
    refreshHistory();
    setTab("monitor");
    }catch(e){setError(String(e));}
  }
  async function reprocessLoads(settings:ReprocessInput) {
    if (!jobId) return;
    const submittedJob=jobId;
    try {
      const data=await (await call(`/jobs/${encodeURIComponent(submittedJob)}/reprocess`,{
        method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(settings),
      })).json();
      if(activeJobRef.current===submittedJob){if(data?.job_id&&data.job_id!==submittedJob)throw Error("Reprocessed report job ID does not match selected job");setReportState({jobId:submittedJob,data});}
    }catch(e){if(activeJobRef.current===submittedJob)setError(String(e));}
  }
  function enableNative(){
    if(nativeModeRef.current)return;
    nativeModeRef.current=true;epoch.current++;
    try{sessionStorage.setItem("cfdei-native-mode","enabled");}catch{}
    setError(null);setApiStatus(apiBase?"Checking API":"Disconnected");setNativeMode(true);setConnectionOpen(true);
  }
  function disableNative(){
    // Stops local monitoring and admission only; an already submitted remote job is not cancelled.
    nativeModeRef.current=false;epoch.current++;
    try{sessionStorage.removeItem("cfdei-native-mode");}catch{}
    setNativeMode(false);setConnectionOpen(false);setError(null);setAuthError(null);setPassword("");setJobId(null);setReportState(null);setSubmittedMesh(null);setCancelPending(null);setBatches([]);setJobsList([]);setScreenResults([]);setScreenBusy(false);
    if(tab==="builder"||tab==="monitor")setTab("local");
  }
  function connectionSettings(){enableNative();setConnectionOpen(true);requestAnimationFrame(()=>{const target=document.getElementById("connection-settings");target?.scrollIntoView({block:"nearest"});target?.querySelector<HTMLInputElement>('input[type="text"]')?.focus({preventScroll:true});});}
  function routeWithFocus(next:TabId){pendingRouteFocus.current=next;setTab(next);}
  function openRegisterDraft(draft:LocalDraft){resetNavigation();setActivePlantSource(null);setPendingPlantNext(null);registerDraftRef.current=draft;setLocalDraft(draft);setLocalEntry(n=>n+1);routeWithFocus("local");}
  const plantOpenGeneration=useRef(0);
  async function openPlantCase(c:BatchCase,source:BatchSource,index?:number){
    if(!c.method||c.error)return;
    const generation=++plantOpenGeneration.current;setPlantDraftError("");
    // The compact navigator preserves exact source-row identity, but a
    // working draft never represents an original batch result or fluid adoption.
    let caseContext=newCaseContext(c.id);
    if(desktopView)try{caseContext=await plantWorkingCaseContext(c,source)}catch(error){setPlantDraftError(String(error));return}
    if(generation!==plantOpenGeneration.current)return;
    if(index!==undefined){const {queryRegister}=await import("./workspace/plantRegister");if(generation!==plantOpenGeneration.current)return;setPlantView(v=>{const rows=plantSession?.rows??[];let view=v,at=queryRegister(rows,view).findIndex(x=>x.index===index);if(at<0){view={...v,method:"FIT",status:"ALL",band:"ALL",query:""};at=queryRegister(rows,view).findIndex(x=>x.index===index)}return {...view,selected:index,offset:Math.max(0,Math.floor(at/50)*50),returnFocus:true}})}
    openRegisterDraft({method:c.method,inputs:c.inputs,caseContext,inputOrigin:`Local plant batch ${source.filename}${source.sheet?" / "+source.sheet:""} · row ${c.row} · ${c.id} · SHA256 ${source.sha256}${c.fluidRequest?" · Original manual fields only; recalculate and explicitly adopt pure-fluid properties":""}`});
    const sourceIndex=index??plantSession?.rows.findIndex(r=>r.case===c);if(desktopView&&sourceIndex!==undefined&&sourceIndex>=0&&c.method==="FIT")setActivePlantSource({sha:source.sha256,index:sourceIndex,caseId:caseContext.id});
  }

  // A source-row shortcut is available only when the original file and exact
  // working case are still bound. An edited or solved draft requires explicit
  // confirmation rather than quietly discarding work.
  const activePlant=desktopView&&plantSession&&activePlantSource?.sha===plantSession.plan.source.sha256&&localCase?.case_context?.id===activePlantSource.caseId&&localDraft?.caseContext?.id===activePlantSource.caseId?activePlantSource:null;
  const fitSourceRows=activePlant&&plantSession?plantSession.rows.map((r,index)=>({r,index})).filter(({r})=>r.case.method==='FIT'&&!r.case.error):[],sourcePosition=activePlant?fitSourceRows.findIndex(x=>x.index===activePlant.index):-1;
  const priorSource=fitSourceRows[sourcePosition-1],nextSource=fitSourceRows[sourcePosition+1];
  const editedPlantDraft=!!(localCase&&localDraft&&(localCase.result||localCase.geometry_binding||localCase.fluid_evidence||localCase.modal_evidence||localCase.catalog_provenance?.length||[...new Set([...Object.keys(localCase.inputs),...Object.keys(localDraft.inputs)])].some(k=>String(localCase.inputs[k]??"")!==String(localDraft.inputs[k]??""))));
  const openAdjacent=(index:number)=>{if(editedPlantDraft){setPendingPlantNext(index);return}const r=plantSession?.rows[index];if(r&&plantSession)void openPlantCase(r.case,plantSession.plan.source,index)};
  const quickPlantNav=activePlant&&plantSession&&sourcePosition>=0?<section className="local-actions uxg-plant-quick-nav" aria-label="FIV adjacent source cases"><small>{plantSession.rows[activePlant.index]?.case.lineId} · original source row {plantSession.rows[activePlant.index]?.case.row} · {sourcePosition+1}/{fitSourceRows.length}</small><button disabled={!priorSource} onClick={()=>{if(priorSource)openAdjacent(priorSource.index)}}>{priorSource?'Open previous FIT source case '+priorSource.r.case.id:'No previous source case'}</button><button disabled={!nextSource} onClick={()=>{if(nextSource)openAdjacent(nextSource.index)}}>{nextSource?'Open next FIT source case '+nextSource.r.case.id:'No next source case'}</button>{pendingPlantNext!==null&&<div role="alert"><p>Current working case has changed inputs or a result. Save/export it first if needed; opening a different original source row creates a fresh draft.</p><button onClick={()=>{const r=plantSession.rows[pendingPlantNext];if(r)void openPlantCase(r.case,plantSession.plan.source,pendingPlantNext)}}>Open selected original source row as fresh draft</button><button onClick={()=>setPendingPlantNext(null)}>Keep current working case</button></div>}</section>:null;
  function openNativeBuilder(){setExternalBuilder(false);enableNative();setTab("builder");if(!backendReady)setConnectionOpen(true);}
  function openLocalFit(){resetNavigation();focusLocalGeometry.current=true;try{sessionStorage.setItem("cfdei-mechanism","FIT");localStorage.setItem("cfdei-method/FIT","FIT");}catch{}setLocalDraft(null);setLocalEntry(n=>n+1);setTab("local");}
  function downloadLocal(filename:string,content:string,type:string){
    const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement("a");a.href=url;a.download=filename;a.hidden=true;document.body.append(a);try{a.click();}finally{a.remove();setTimeout(()=>URL.revokeObjectURL(url),15000);}
  }
  async function cancelNative(){
    if(!jobId||!backendReady||cancelPending===jobId)return;
    const id=jobId;setCancelPending(id);
    try{await call(`/jobs/${encodeURIComponent(id)}/cancel`,{method:"POST"});}
    catch(e){setCancelPending(null);setError(String(e));}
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
      aria-current={tab===id?"page":undefined}
      onClick={() => {if(id==="builder")setExternalBuilder(false);if(id!=="local"&&id!=="exports"){setLocalDraft(null);setLocalCase(null);}if((id==="builder"||id==="monitor")&&!backendReady)setConnectionOpen(true);setTab(id);if(id===tab)window.scrollTo(0,0);}}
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
  const nativeLaunchControls=<div className="native-launch-card"><p id="native-launch-reason" data-launch-reason role="status">{!backendReady?`Not ready to launch: ${apiStatus}. Export the editable request or open connection settings.` :!preflightModule?preflightLoadError?"Not ready to launch: native preflight failed to load. Reopen the builder to retry.":"Loading native geometry/mesh preflight…":preflight?.issues.length?"Not ready to launch: resolve geometry/mesh preflight issues.":caseType==="stl_spool_des"&&(!stl||!spoolInput)?"Not ready to launch: define STL and region mappings.":dryRun?"Ready: Synthetic fixture (no solver/mesh QA).":"Ready: Native worker (connected solver execution)."}</p><p className="native-run-intent" data-native-run-intent>{dryRun?"Selected intent: Synthetic regression; no solver or mesh QA.":"Selected intent: connected native solver; requires backend and preflight."}</p>
          {caseType==="stl_spool_des"&&(!stl||!spoolInput)&&<p data-stl-draft-state="incomplete">STL request export is an incomplete native draft (no qualified fluid volume or region mappings). A connected native upload and explicit mapping are required before launch.</p>}
          {!backendReady&&<button onClick={connectionSettings}>Open connection settings</button>}
          <div className="local-actions"><button onClick={()=>saveJson("cfdei-native-case.json",currentRequest)}>Export native case JSON</button>
          {(preflightModule||preflightLoadError)&&<button
            aria-describedby="native-launch-reason" disabled={!backendReady||!preflightModule||Boolean(preflight?.issues.length)||(caseType==="stl_spool_des"&&(!stl||!spoolInput))}
            onClick={launchJob}
            className="native-launch-button"
          >
            Launch Solver Job
          </button>}</div></div>;
  return (
    <main data-active-primary={tab} className={"desktop-shell"+(desktopView&&tab==="local"?" uxg-desktop":"")} style={{ fontFamily: "system-ui, sans-serif", maxWidth: 1380, margin: "0 auto", padding: "1rem" }}>
      <a className="workspace-skip" href="#current-workspace" onClick={e=>{e.preventDefault();const target=document.getElementById("current-workspace");target?.focus();target?.scrollIntoView({block:"start"});}}>Skip to current workspace</a>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 24 }}>CFDEI Piping Vibration Workbench</h1>
          <div style={{ color: "#94a3b8", fontSize: 13, marginTop: 4 }}>
            CFDEI desktop engineering · Local screening and models
          </div>
        </div>
        <div className="workspace-header-controls">
          <button type="button" className="uxg-toggle" aria-pressed={desktopView} onClick={toggleDesktopView}>{desktopView?"Legacy workspace layout":"Desktop model workspace"}</button><span data-workspace-mode={nativeMode?"native":"static"}>{nativeMode?"Native mode enabled · remote jobs continue if monitoring stops":"Static workspace · no API or login"}</span>
          <button className="workspace-mode-toggle" type="button" onClick={nativeMode?disableNative:enableNative}>{nativeMode?"Disable Native 3D Mode":"Enable Native 3D Mode"}</button>
          {nativeMode&&<span style={{ color: connected ? "#4ade80" : "#94a3b8" }}>
            Job monitoring: <strong>{connected ? "LIVE" : "IDLE"}</strong>
          </span>}
          {nativeMode&&token && (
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
      <nav className="primary-nav" aria-label="Primary navigation">
        {([["local","Work on a case"],["screen","Screening Register"],["builder","Native case builder"],["monitor","Compute monitor"],["exports","Results & exports"]] as const).filter(([id])=>nativeMode||id!=="builder"&&id!=="monitor").map(([id,label])=>tabBtn(id,label))}
      </nav>
      <div className="shell-services">
        {nativeMode&&<div id="connection-settings">{deferred(<ApiConnection base={apiBase} status={apiStatus} onChange={resetConnection} open={connectionOpen} onToggle={setConnectionOpen}>
          {authRequired&&!token&&<form onSubmit={handleLogin} style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"end"}}>
            <label>Username<input value={username} onChange={e=>setUsername(e.target.value)}/></label>
            <label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)}/></label>
            {authError&&<p role="alert">{authError}</p>}<button type="submit">Sign In</button>
          </form>}
        </ApiConnection>)}{authRequired&&!token&&<button onClick={connectionSettings}>Sign in to native backend</button>}</div>}
        <OfflineDelivery reloadBlocked={tab!=="local"}/>
      </div>
      {plantDraftError&&<p role="alert">{plantDraftError}</p>}
      {nativeMode&&(error||telemetryError) && <p role="alert" style={{color:"#f87171"}}>{error||telemetryError} <button onClick={()=>setError(null)}>Dismiss</button></p>}
      <div id="current-workspace" role="region" tabIndex={-1} aria-label="Current workspace" className="workspace-focus-target">
      <div hidden={tab!=="local"}><DesktopWorkspaceProvider value={desktopView}><MechanismWorkbench key={localEntry} scalarMounted={tab==="local"||tab==="exports"} draft={localDraft} temporaryDraft={Boolean(localDraft&&registerDraftRef.current===localDraft)} onCaseChange={setLocalCase}
        openNative={()=>{setLocalDraft(null);openNativeBuilder();}} openResults={()=>routeWithFocus("exports")} fitPlantQuickNav={quickPlantNav} fitPlantNavigator={desktopView?<Suspense fallback={<p role="status">Loading FIV plant navigator…</p>}><FivPlantNavigator session={plantSession} open={(c,s,index)=>{if(activePlant)openAdjacent(index);else void openPlantCase(c,s,index)}} openRegister={()=>routeWithFocus("screen")}/></Suspense>:undefined}/></DesktopWorkspaceProvider></div>
      {tab === "screen" && (
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>EI Screening Register</h2>
          </div>
          <Suspense fallback={<p>Loading local plant import tools…</p>}><PlantBatchPanel session={plantSession} setSession={setPlantSession} view={plantView} setView={setPlantView} open={(c,source)=>void openPlantCase(c,source)}/></Suspense>
          <Suspense fallback={<p>Loading local screening cases…</p>}><LocalScreeningBatch rows={localBatchRows} setRows={setLocalBatchRows} open={b=>openRegisterDraft({method:b.method,inputs:benchmarkInputs(b),benchmarkId:b.id})}/></Suspense>
          <details className="connected-section" open={screenMethodsOpen} onToggle={e=>setScreenMethodsOpen(e.currentTarget.open)}><summary>Screening methods and reference views</summary>{screenMethodsOpen&&<Suspense fallback={<p>Loading screening directory…</p>}><ScreeningMethodDirectory open={method=>openRegisterDraft({method,inputs:{},caseContext:newCaseContext(),inputOrigin:"Manual entry from screening method directory"})}/></Suspense>}</details>
          {nativeMode&&<section className="connected-section" aria-label="Connected screening"><h3>Connected screening and native transfers</h3>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <label style={{ padding: "0.5rem 0.9rem", background: "#334155", borderRadius: 6, cursor: "pointer", fontSize: 13 }}>
                Upload CSV / XLSX
                <input type="file" accept=".csv,.xlsx" disabled={!backendReady} onChange={handleCsvUpload} />
              </label>
              <button
                onClick={runSampleScreening}
                disabled={!backendReady||screenBusy}
                style={{ padding: "0.55rem 1rem", background: "#0ea5e9", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer", fontWeight: 600 }}
              >
                {screenBusy ? "Running NeqSim..." : "Run server sample batch"}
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
          <p style={{fontSize:12,color:"#cbd5e1"}}>Supply composition JSON and EOS, or entered fluid properties. FIT can calculate with the applicable density, flow and gas viscosity; other missing properties leave only the affected mechanisms unassessed. Save or open an editable local draft.</p>
          {!backendReady&&<p>Server batch and file import require a connected backend. The local reference batch below is fully available.</p>}

          {screenResults.length > 0 && deferred(<ScreeningTable rows={screenResults} onTransfer={escalateToBuilder} onLocal={openLocalDraft}/>)}
          </section>}
        </section>
      )}
      {(nativeMode||externalBuilder)&&tab === "builder" && (
        <section style={cardStyle} className={externalBuilder?"external-builder native-workspace":"native-workspace"} aria-label={externalBuilder?"External native job preparation":"Connected native case builder"}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>{externalBuilder?"External native job preparation · no server":"Native case builder · OpenFOAM / preCICE"}</h2>
            <div className="case-controls" style={{ display: "flex", flexWrap:"wrap", gap: 8, minWidth:0, maxWidth:"100%" }}>
              <select aria-label="Native case family" value={caseType} onChange={(e) => {setCaseType(e.target.value as CaseType);setNativeBenchmarkLoaded("");}} style={{ padding: 7, borderRadius: 6, fontWeight: 600 }}>
                <option value="elbow_fit_des">Elbow FIT (OpenFOAM kOmegaSSTIDDES)</option>
                <option value="deadleg_fip_les">Dead-Leg FIP (Compressible LES rhoPimpleFoam)</option>
                <option value="thermowell_viv_fsi">Thermowell VIV (OpenFOAM + preCICE + CalculiX FSI)</option>
                <option value="stl_spool_des">Arbitrary Multi-Bend Spool (STL + snappyHexMesh DES)</option>
              </select>
              {caseType==="stl_spool_des" && externalBuilder&&<label>Local fluid-volume STL<input aria-label="Select local fluid-volume STL" type="file" accept=".stl" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void readExternalStl(f);}}/>{externalStl&&<span>{externalStl.file.name}: {externalStl.info.triangles} triangles</span>}</label>}
              {caseType==="stl_spool_des" && !externalBuilder&&<label>Upload STL <input type="file" accept=".stl" disabled={!backendReady} onChange={handleStlUpload}/>{stl && <span>{stl.original_name}: {stl.triangles} triangles</span>}</label>}
              {caseType === "elbow_fit_des" && !externalBuilder&& (
                <label className="native-upload-label">
                  Connected legacy piping XML
                  <input type="file" accept=".xml" disabled={!backendReady} onChange={handleXmlUpload} />
                </label>
              )}
            </div>
          </div>
          {!externalBuilder&&!backendReady&&nativeLaunchControls}
          {caseType==="elbow_fit_des"&&<p><button onClick={openLocalFit}>Open browser FIT geometry &amp; supports</button> · {externalBuilder?"Browser UXML import is local to FIT. Native request is an explicit separate geometry assumption.":"Browser UXML import is local to FIT; legacy XML upload uses the connected backend."}</p>}
          {externalBuilder&&<p className="method-note">Review the line identifier, fluid inputs and geometry after switching families. Shared fields are retained, not automatically inferred from a different case.</p>}
          {deferred(<NativeBenchmarkPicker key={externalBuilder?caseType:"connected"} loaded={nativeBenchmarkLoaded} onLoad={loadNativeBenchmark} external={externalBuilder}/>)}
          {externalBuilder&&caseType==="stl_spool_des"&&externalStlReading&&<p role="status">Checking local STL surface…</p>}
          {externalBuilder&&caseType==="stl_spool_des"&&externalStlError&&<p role="alert" data-external-stl-error>{externalStlError}</p>}
          {externalBuilder&&caseType==="stl_spool_des"&&externalStl&&<><p data-external-stl-ready>Closed outward-oriented surface · {externalStl.parsed.volume_m3.toPrecision(8)} m³. Select physical caps and interior point; no mesh QA yet.</p>{deferred(<StlSpoolControls key={externalStlGeneration.current} info={externalStl.info} onChange={setExternalSpool}/>)}</>}
          {!externalBuilder&&caseType==="stl_spool_des"&&stl&&deferred(<StlSpoolControls key={stl.filename} info={stl} onChange={setSpoolInput}/>)}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: 12, marginTop: 14 }}>
            <label>Line ID<input value={lineId} onChange={(e) => {setLineId(e.target.value);}} style={{ width: "100%", padding: 6 }} /></label>
            <label>Pipe ID (m)<input type="number" step="0.001" value={pipeIdM} onChange={(e) => setPipeIdM(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Density (kg/m&sup3;)<input type="number" step="0.1" value={density} onChange={(e) => setDensity(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Viscosity (Pa&middot;s)<input type="number" step="1e-6" value={viscosity} onChange={(e) => setViscosity(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Inlet Velocity (m/s)<input type="number" step="0.5" value={velocity} onChange={(e) => setVelocity(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Duration (s)<input type="number" step="any" value={simDuration} onChange={(e) => setSimDuration(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Burn-in trim (s)<input type="number" min={0} step="any" max={simDuration} value={burnIn} onChange={(e) => setBurnIn(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
            <label>Output sampling (Hz)<input type="number" min={50} value={targetFs} onChange={e=>setTargetFs(+e.target.value)} style={{ width:"100%",padding:6 }}/></label>
            <label>Low-pass (Hz)<input type="number" min={10} max={targetFs/2} value={cutoffHz} onChange={e=>setCutoffHz(+e.target.value)} style={{ width:"100%",padding:6 }}/></label>
            {caseType!=="stl_spool_des" && <label>Mesh resolution<select aria-label="Mesh resolution" value={meshProfile} onChange={e=>setMeshProfile(e.target.value as typeof meshProfile)}><option value="">Existing builder mesh</option><option value="coarse">Coarse benchmark</option><option value="medium">Medium benchmark</option><option value="fine">Fine benchmark</option></select></label>}
            {caseType === "elbow_fit_des" && (
              <>
                <label>Bend Radius (xD)<input type="number" step="0.5" value={bendRadiusD} onChange={(e) => setBendRadiusD(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>FEA Node ID<input type="number" value={nodeId} onChange={(e) => setNodeId(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Plant Z-Rotation (deg)<input type="number" step="5" value={rzDeg} onChange={(e) => setRzDeg(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
              </>
            )}
            {caseType==="stl_spool_des"&&externalBuilder&&<>
              <label>Primary FEA node ID<input type="number" min={1} value={nodeId} onChange={e=>setNodeId(+e.target.value)}/></label>
              <label>Plant Z-Rotation (deg)<input type="number" step="any" value={rzDeg} onChange={e=>setRzDeg(+e.target.value)}/></label>
              {(["X","Y","Z"] as const).map((axis,i)=><label key={axis}>Primary force centre {axis} (m)<input type="number" step="any" value={cofR[i]} onChange={e=>setCofR(old=>old.map((v,j)=>j===i?+e.target.value:v) as [number,number,number])}/></label>)}
            </>}
            {caseType === "deadleg_fip_les" && (
              <>
                <label>Tee fluid geometry<select aria-label="Tee fluid geometry" value={dlGeometry} onChange={e=>{setDlGeometry(e.target.value as typeof dlGeometry);setDlEdge("sharp");}}><option value="square_surrogate">Area-equivalent square surrogate</option><option value="circular_saddle">Circular sharp saddle</option></select></label>
                {dlGeometry==="circular_saddle"&&!meshProfile&&<label>Background cells per diameter<input type="number" min={4} max={40} value={dlCells} onChange={e=>setDlCells(+e.target.value)}/></label>}
                <label>Stub Length (m)<input type="number" step="0.05" value={dlBranchLen} onChange={(e) => setDlBranchLen(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Stub ID (m)<input type="number" step="0.005" value={dlBranchId} onChange={(e) => setDlBranchId(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Additional pressure probe fractions (optional, 0–0.98)<input aria-label="Additional pressure probe fractions" value={dlProbeFractions} onChange={e=>setDlProbeFractions(e.target.value)} placeholder="e.g. 0.15, 0.5, 0.85" /></label>
                <label>Sound Speed (m/s)<input type="number" step="5" value={dlSoundSpeed} onChange={(e) => setDlSoundSpeed(+e.target.value)} style={{ width: "100%", padding: 6 }} /></label>
                <label>Pressure (Pa absolute)<input type="number" value={dlPressure} onChange={e=>setDlPressure(+e.target.value)} style={{width:"100%",padding:6}}/></label>
                <label>Temperature (K)<input type="number" value={dlTemperature} onChange={e=>setDlTemperature(+e.target.value)} style={{width:"100%",padding:6}}/></label>
                <label>Molar mass (kg/kmol)<input type="number" value={dlMolarMass} onChange={e=>setDlMolarMass(+e.target.value)} style={{width:"100%",padding:6}}/></label>
                {dlEdge==="chamfered" && <label>Chamfer (m)<input type="number" step=".001" value={dlChamfer} onChange={e=>setDlChamfer(+e.target.value)} style={{width:"100%",padding:6}}/></label>}
                <label>Tee Edge Geometry
                  <select disabled={dlGeometry==="circular_saddle"} value={dlEdge} onChange={(e) => setDlEdge(e.target.value as "sharp" | "chamfered")} style={{ width: "100%", padding: 6 }}>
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
                {([["bore_id_m","Bore ID (m)"],["fillet_radius_m","Fillet radius (m; prescreen only)"],["youngs_modulus_pa","Young’s modulus (Pa)"],["solid_density_kg_m3","Solid density (kg/m³)"],["poisson_ratio","Poisson ratio"],["structural_damping_ratio","Damping ratio"],["sensor_density_kg_m3","Sensor density (kg/m³; prescreen only)"],["endurance_limit_mpa","Endurance limit (MPa; proxy only)"]] as const).map(([key,label])=><label key={key}>{label}<input type="number" step="any" value={twMaterial[key]} onChange={e=>setTwMaterial(m=>({...m,[key]:+e.target.value}))}/></label>)}
                <label>Solid circumferential sectors (optional; original profile if blank)<input type="number" min={8} max={128} step={4} value={twSectors} onChange={e=>setTwSectors(e.target.value)}/></label>
                <label>Solid axial cells (optional)<input type="number" min={2} max={96} value={twAxial} onChange={e=>setTwAxial(e.target.value)}/></label>
                <label><input type="checkbox" checked={captureWindows} onChange={e=>setCaptureWindows(e.target.checked)}/> Capture every accepted interface window (large native CSV archive)</label>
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
          {caseType==="stl_spool_des"
            ?(externalBuilder?(externalStl?deferred(<StlPreview file={externalStl.file} info={externalStl.info}/>):<p>Select a local closed fluid-volume STL.</p>):(stl&&stlFile?deferred(<StlPreview file={stlFile} info={stl}/>):<p>Upload a fluid-volume STL to preview its actual geometry.</p>))
            :preflight&&deferred(<NativeMeshPreflight preflight={preflight}
              submitted={!externalBuilder&&latest?.job_id===submittedMesh?.jobId?latest:null}
              stale={!externalBuilder&&!!submittedMesh&&submittedMesh.requestJson!==requestJson}/>)}
          {!externalBuilder&&backendReady&&nativeLaunchControls}
          {externalBuilder?<Suspense fallback={<p>Loading external bundle tools…</p>}><NativeBundleExport request={currentRequest} stl={caseType==="stl_spool_des"?externalStl?.buffer:undefined} parsed={caseType==="stl_spool_des"?externalStl?.parsed:undefined} onExport={setExternalExpected} onResults={()=>setTab("exports")}/></Suspense>:null}
        </section>
      )}
      {nativeMode&&tab === "monitor" && (
        <section style={cardStyle} className="native-workspace" aria-label="Native compute monitor">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Native compute monitor {jobId ? `— ${jobId}` : ""}</h2>
            <div style={{ display: "flex", gap: 8 }}>
              {jobsList.length > 0 && (
                <select aria-label="Native job" value={jobId || ""} onChange={(e) => setJobId(e.target.value)} style={{ padding: 6, borderRadius: 6 }}>
                  <option value="" disabled>Select Past Job ({jobsList.length})</option>
                  {jobsList.map((j) => (
                    <option key={j.job_id} value={j.job_id}>
                      {j.job_id} ({j.case_type}) [{j.stage}]
                    </option>
                  ))}
                </select>
              )}
              {latest?.job_id===jobId&&deferred(<MeshQaReceipt frame={latest}/>)}
          {backendReady && jobId && latest && !["COMPLETED","FAILED","CANCELLED","CANCEL_REQUESTED","REPROCESSING"].includes(latest.stage) && (
                <button
                  disabled={cancelPending===jobId} onClick={()=>void cancelNative()}
                  style={{ padding: "6px 12px", background: "#dc2626", color: "#fff", border: "none", borderRadius: 6, cursor: "pointer" }}
                >
                  Cancel Job
                </button>
              )}
            </div>
          </div>
          {latest ? (
            <>
              <p>Source: <strong>{latest.run_kind==="SYNTHETIC_REGRESSION"?"Synthetic fixture":latest.run_kind==="LIVE_SOLVER"?"Native worker":"Source not reported"}</strong> · Run: {latest.run_kind} | Stage: <strong>{latest.stage}</strong> | Progress: <strong>{latest.progress_pct}%</strong></p>
              <p>Last update: {lastUpdate?new Date(lastUpdate).toLocaleTimeString():"Not received"} · {connected?"Live telemetry":"Persisted status / disconnected socket"}</p>
              {cancelPending===jobId&&!["CANCELLED","COMPLETED","FAILED"].includes(latest.stage)&&<p role="status">Cancel requested; waiting for terminal state.</p>}
              <progress className="native-progress" aria-label="Native job progress" value={Math.max(0,Math.min(100,latest.progress_pct))} max={100}/>
              {deferred(<InteractiveChart
                title="Max Courant Number vs Simulation Time"
                xValues={history.map((h) => h.telemetry?.sim_time_s ?? 0)}
                yValues={history.map((h) => h.telemetry?.co_max ?? 0)}
                xLabel="Simulation Time (s)"
                yLabel="Co_max"
              />)}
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
            <div><p>No active job selected · {apiStatus}. {jobId?"Waiting for telemetry.":"Choose a connected job or return to local engineering."}</p><button onClick={()=>setTab("local")}>Return to workbench</button> <button onClick={connectionSettings}>Open connection settings</button></div>
          )}
        </section>
      )}
      {tab === "exports" && (
        <section style={cardStyle}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0 }}>Results &amp; exports</h2>
            <button onClick={()=>{const section=document.getElementById("external-job-evidence");section?.scrollIntoView({block:"start"});section?.focus({preventScroll:true});}}>Review external job &amp; evidence</button>
          </div>
          <Suspense fallback={<p>Loading result inventory…</p>}><ResultInventoryPanel preserveView={desktopView} openCase={()=>routeWithFocus("local")} openScreen={()=>{setLocalDraft(null);setLocalCase(null);routeWithFocus("screen");}}/></Suspense>
          <section className="result-section" aria-label="Local result">
            <h3>Local result</h3>
            {localCase?<><p>{profiles[localCase.method].title} · {evidenceCategory[localCase.method]} · {methodBasis[localCase.method]}</p>
              <CaseDecision p={localCase}/><CaseProvenance p={localCase}/>
              {localCase.geometry_binding&&<p>UXML span {localCase.geometry_binding.span.segmentId} · revision {localCase.geometry_binding.span.geometryRevision} · {localCase.geometry_binding.stale?"Stale geometry":"Applied screening geometry"}</p>}
              {localCase.modal_evidence&&<p data-results-modal-basis>Pipe modal evidence · {localCase.modal_evidence.application==="active"?"Explicitly applied to FIT":localCase.modal_evidence.application==="stale"?"Not current / not applied":"Not applied"} · {localCase.modal_evidence.receipt.status} · {localCase.modal_evidence.receipt.solution?localCase.modal_evidence.receipt.solution.modeHz.toPrecision(7)+" Hz · ":""}{localCase.modal_evidence.receipt.scenario.massBasis.kind} · {localCase.modal_evidence.receipt.solverRevision} · run {localCase.modal_evidence.receipt.runId}</p>}
              {localCase.fluid_evidence&&<p data-results-fluid-basis>Explicit pure-fluid adoption · {localCase.fluid_evidence.receipt.input.fluid} · {localCase.fluid_evidence.receipt.input.T_K} K · {localCase.fluid_evidence.receipt.input.P_MPa_abs} MPa absolute · CoolProp {localCase.fluid_evidence.receipt.provenance.version}. Retained manual fields not used for the overlay; sample-qualified only, not plant-qualified.</p>}
              <p>{localCase.result?"Current calculation":"Inputs need calculation"} · {localCase.status} · {localCase.revision}</p>
              {localCase.result&&<LocalResult method={localCase.method} result={localCase.result}/>}
              <div className="local-actions"><button onClick={()=>routeWithFocus("local")}>Return to inputs</button><button disabled={!preparedLocalExport.value} onClick={()=>{if(preparedLocalExport.value)downloadLocal("cfdei-local-case.json",JSON.stringify(preparedLocalExport.value,null,2),"application/json");}}>Export local case JSON</button>{preparedLocalExport.error&&<span role="alert">Case JSON preparation failed: {preparedLocalExport.error}</span>}
                <button disabled={!localCase.result} onClick={()=>downloadLocal("cfdei-local-result.csv",resultCsv(localCase),"text/csv")}>Export local result CSV</button>
                {localCase.result?.mesh&&<button onClick={()=>downloadLocal("cfdei-local-mesh.csv",meshCsv(localCase.result!),"text/csv")}>Export local mesh CSV</button>}</div>
            </>:<p>No active local case. <button onClick={()=>setTab("local")}>Start or resume a case</button></p>}
          </section>
          <div id="external-job-evidence" tabIndex={-1}><Suspense fallback={<p>Loading external job tools…</p>}><NativeBundleResults expected={externalExpected} onExpected={setExternalExpected} onPrepare={()=>{setExternalBuilder(true);setTab("builder");}}/></Suspense></div>
          {nativeMode&&<section className="result-section" aria-label="Native packages"><h3>Native packages</h3>
          <p className="native-job-identity">{jobId?`Selected job: ${jobId} · ${latest?.stage??"Waiting for status"}`:"No connected job selected"} · {apiStatus}</p>
            {backendReady&&jobId&&latest?.stage==="COMPLETED"&&reportData && (
              <button onClick={()=>download("case_bundle_zip")} style={{ padding: "8px 14px", background: "#f59e0b", color: "#0f172a", borderRadius: 6, textDecoration: "none", fontWeight: 700, fontSize: 13 }}>
                Download Full OpenFOAM/preCICE Case (.zip)
              </button>
            )}
          {backendReady&&reportData?.run_kind && <p>Source: {reportData.run_kind==="SYNTHETIC_REGRESSION"?"Synthetic fixture":reportData.run_kind==="LIVE_SOLVER"?"Native worker":"Source not reported"} · <strong>{reportData.run_kind}</strong> — {reportData.run_kind==="SYNTHETIC_REGRESSION"?"Not a live solver result or plant qualification.":"Engineering qualification remains pending."}</p>}
          {backendReady&&latest?.stage==="COMPLETED"&&jobId && reportData?.bends && Object.keys(reportData.bends).length>0 &&
            deferred(<ForceResults key={jobId+":"+(reportData.export_revision??"original")} report={reportData} reprocess={reprocessLoads} download={download}/>)}
          {backendReady&&latest?.stage==="COMPLETED"&&deferred(<SolverReportDetails jobId={jobId} reportData={reportData} download={download}/>)}
          {(!reportData||!backendReady||latest?.stage!=="COMPLETED")&&<p>Native report packages require a completed connected job and current report. <button onClick={()=>setTab("monitor")}>Open compute monitor</button></p>}
          </section>}
        </section>
      )}
      </div>
    </main>
  );
}
