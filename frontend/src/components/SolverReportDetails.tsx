import { InteractiveChart } from "./InteractiveChart";

export function SolverReportDetails({jobId,reportData,download}:{jobId:string|null;reportData:any;download:(format:string)=>void}) {
  return <>
          {jobId && reportData?.case_type === "deadleg_fip_les" && (
            <div style={{ marginTop: 14 }}>
              <p>
                Edge: <strong>{reportData.junction_edge}</strong> | Expected f1: <strong>{reportData.expected_quarter_wave_hz} Hz</strong> | Measured Peak: <strong>{reportData.measured_peak_freq_hz ?? "unresolved"} Hz</strong> | SPL: <strong>{reportData.spl_db ?? "unresolved"} dB</strong> (P_rms = {reportData.p_rms_pa} Pa)
              </p>
              <p style={{ color: "#f59e0b", fontWeight: 600 }}>{reportData.mitigation_guidance}</p>
              {reportData.window_diagnostics && <div style={{border:"1px solid #334155",borderRadius:6,padding:10,marginBottom:12}}>
                <strong>Retained pressure-window diagnostics</strong>
                <p>First / second half RMS: {reportData.window_diagnostics.first_half.rms_pa.toFixed(2)} / {reportData.window_diagnostics.second_half.rms_pa.toFixed(2)} Pa; mean shift: {reportData.window_diagnostics.mean_shift_pa.toFixed(2)} Pa.</p>
                <p>Nominal-band peak: {reportData.window_diagnostics.full.nominal_band_peak_hz?.toFixed(2) ?? "unresolved"} Hz; band energy: {reportData.window_diagnostics.full.nominal_band_energy_fraction == null ? "unresolved" : (100*reportData.window_diagnostics.full.nominal_band_energy_fraction).toFixed(1)+"%"}; low-frequency energy: {reportData.window_diagnostics.full.low_frequency_energy_fraction == null ? "unresolved" : (100*reportData.window_diagnostics.full.low_frequency_energy_fraction).toFixed(1)+"%"}.</p>
                <p>Linear-detrended RMS: {reportData.window_diagnostics.full.linear_detrended_rms_pa.toFixed(2)} Pa (diagnostic only). Primary SPL unchanged.</p>
              </div>}
              <p>Square area-equivalent tee; ideal gas. Not a plant clearance or AIV sound-power result.</p>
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
                Tip Peak: <strong>{reportData.tip_peak_disp_mm} mm</strong> (A/D = {reportData.a_over_d}) | Dominant Freq: <strong>{reportData.dominant_response_hz} Hz</strong> | Root Stress Proxy: <strong>{reportData.root_dynamic_stress_mpa} MPa</strong> | Proxy SF (not clearance): <strong>{reportData.fatigue_safety_factor}</strong>
              </p>
              <p style={{ color: reportData.passed_fatigue === true ? "#4ade80" : reportData.passed_fatigue === false ? "#f87171" : "#fbbf24", fontWeight: 600 }}>{reportData.verdict}</p>
              <button onClick={()=>download("viv_report_json")} style={{ display: "inline-block", marginBottom: 12, padding: "8px 12px", background: "#0284c7", color: "#fff", borderRadius: 6, textDecoration: "none" }}>
                Download Thermowell VIV Fatigue Report JSON
              </button>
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

  </>;
}
