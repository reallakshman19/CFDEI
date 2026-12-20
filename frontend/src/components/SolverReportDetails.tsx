import { InteractiveChart } from "./InteractiveChart";

export function SolverReportDetails({jobId,reportData,download}:{jobId:string|null;reportData:any;download:(format:string)=>void}) {
  return <>
          {jobId && reportData?.case_type === "deadleg_fip_les" && (
            <div style={{ marginTop: 14 }}>
              <p>
                Edge: <strong>{reportData.junction_edge}</strong> | Expected f1: <strong>{reportData.expected_quarter_wave_hz} Hz</strong> | Measured Peak: <strong>{reportData.measured_peak_freq_hz ?? "unresolved"} Hz</strong> | SPL: <strong>{reportData.spl_db ?? "unresolved"} dB</strong> (P_rms = {reportData.p_rms_pa} Pa)
              </p>
              <p style={{ color: "#f59e0b", fontWeight: 600 }}>{reportData.mitigation_guidance}</p>
              {reportData.probe_coherence && <div><p>Pressure probe coherence: {reportData.probe_coherence.status} {reportData.probe_coherence.reason??"(diagnostic only; not lock-in proof)"}.</p>{reportData.probe_coherence.pairs?.map((p:any,i:number)=><p key={i}>Probe {p.reference_probe} to {p.other_probe}: {p.coherence?.toFixed(3)??"unresolved"} at {p.frequency_hz?.toFixed(1)??"—"} Hz, phase {p.phase_deg?.toFixed(1)??"—"}°.</p>)}</div>}
              {reportData.window_diagnostics && <div style={{border:"1px solid #334155",borderRadius:6,padding:10,marginBottom:12}}>
                <strong>Retained pressure-window diagnostics</strong>
                <p>First / second half RMS: {reportData.window_diagnostics.first_half.rms_pa.toFixed(2)} / {reportData.window_diagnostics.second_half.rms_pa.toFixed(2)} Pa; mean shift: {reportData.window_diagnostics.mean_shift_pa.toFixed(2)} Pa.</p>
                <p>Nominal-band peak: {reportData.window_diagnostics.full.nominal_band_peak_hz?.toFixed(2) ?? "unresolved"} Hz; band energy: {reportData.window_diagnostics.full.nominal_band_energy_fraction == null ? "unresolved" : (100*reportData.window_diagnostics.full.nominal_band_energy_fraction).toFixed(1)+"%"}; low-frequency energy: {reportData.window_diagnostics.full.low_frequency_energy_fraction == null ? "unresolved" : (100*reportData.window_diagnostics.full.low_frequency_energy_fraction).toFixed(1)+"%"}.</p>
                <p>Linear-detrended RMS: {reportData.window_diagnostics.full.linear_detrended_rms_pa.toFixed(2)} Pa (diagnostic only). Primary SPL unchanged.</p>
              </div>}
              <p>{reportData.geometry==="circular_intersecting_cylinders"?"Circular sharp saddle (polygonal mesh)":"Square area-equivalent tee"}; ideal gas. Not a plant clearance or AIV sound-power result.</p>
              <button onClick={()=>download("fip_spl_json")} style={{ display: "inline-block", marginBottom: 12, padding: "8px 12px", background: "#0284c7", color: "#fff", borderRadius: 6, textDecoration: "none" }}>
                Download FIP SPL Report JSON
              </button>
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
                Observed resultant tip peak: <strong>{reportData.observed_peak_tip_resultant_mm?.toPrecision(5) ?? "unresolved"} mm</strong> | Native transverse RMS: <strong>{reportData.native_window_rms_uy_mm?.toPrecision(5) ?? "unresolved"} mm</strong> | Dominant response: <strong>{reportData.dominant_response_hz ?? "unresolved"} Hz</strong> | Root stress proxy: <strong>{reportData.root_dynamic_stress_mpa?.toPrecision(5) ?? "unresolved"} MPa</strong>
              </p>
              <p style={{ color: reportData.passed_fatigue === true ? "#4ade80" : reportData.passed_fatigue === false ? "#f87171" : "#fbbf24", fontWeight: 600 }}>{reportData.verdict}</p>
              <button onClick={()=>download("viv_report_json")} style={{ display: "inline-block", marginBottom: 12, padding: "8px 12px", background: "#0284c7", color: "#fff", borderRadius: 6, textDecoration: "none" }}>
                Download Thermowell VIV Fatigue Report JSON
              </button>
              {reportData.coupling_observations && <p>Accepted coupling windows: <strong>{reportData.coupling_observations.windows}</strong>; fluid peak force {reportData.coupling_observations.fluid_peak_force_n.toPrecision(5)} N; mapped net-force residual {reportData.coupling_observations.net_force_residual_n.toPrecision(5)} N (printed precision). Solid work {reportData.coupling_observations.solid_work_j?.toPrecision(5) ?? "not observed"} J; full work balance unresolved.</p>}
              {reportData.coupling_observations?.tip_response&&<p>Accepted tip response: {reportData.coupling_observations.tip_response.status}; spectral spacing {reportData.coupling_observations.tip_response.frequency_bin_hz?.toPrecision(5)??"unresolved"} Hz; {reportData.coupling_observations.tip_response.axes?.map((a:any)=>a.axis.toUpperCase()+" "+(a.dominant_response_hz?.toPrecision(5)??"—")+" Hz").join(", ")}. Forced peaks are not wet modal frequencies.</p>}
              {reportData.coupling_observations?.nodal_observations?.direct_fluid_face_work&&<p>Direct native face work: {reportData.coupling_observations.nodal_observations.direct_fluid_face_work.fluid_face_work_j?.toPrecision(5)??"not exported"} J; energy conservation remains unverified.</p>}
              {reportData.coupling_observations?.nodal_observations?.fluid_face_work_estimate&&<p>Reconstructed fluid face work: {reportData.coupling_observations.nodal_observations.fluid_face_work_estimate.fluid_face_work_j?.toPrecision(5)??"unresolved"} J; relative solid/fluid difference {reportData.coupling_observations.nodal_observations.fluid_face_work_estimate.relative_solid_fluid_work_difference==null?"unresolved":(100*reportData.coupling_observations.nodal_observations.fluid_face_work_estimate.relative_solid_fluid_work_difference).toFixed(2)+"%"}. Geometric estimate, not native measured work conservation.</p>}
              {reportData.response_time_history && <InteractiveChart title="Native transverse tip displacement" xValues={reportData.response_time_history.time_s} yValues={reportData.response_time_history.axes_mm.uy_m} xLabel="Time (s)" yLabel="Displacement (mm)" color="#a78bfa"/>}
              {reportData.spectrum ? <InteractiveChart
                title="Thermowell Tip Displacement PSD (mm²/Hz)"
                xValues={reportData.spectrum.freq_hz}
                yValues={reportData.spectrum.psd_mm2_hz}
                xLabel="Frequency (Hz)"
                yLabel="PSD (mm²/Hz)"
                color="#a78bfa"
                allowLogToggle
              /> : <p>Response spectrum unresolved: {reportData.spectrum_reason ?? "No supported record"}</p>}
            </div>
          )}

  </>;
}
