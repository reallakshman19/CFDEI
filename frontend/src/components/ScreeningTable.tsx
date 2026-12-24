import {TW_METHOD_NOTE,serverThermowellLabel} from "../engineering/thermowellMethod";
export interface ScreeningInput {
  pipe_id_m: number;
  wall_thickness_m?: number;
  span_length_m?: number | null;
  support_class?: string | null;
  fit_natural_frequency_hz?: number | null;
  mass_flow_kg_s?: number | null;
  press_bara: number | null;
  temp_c: number | null;
  dead_leg_length_m: number | null;
  dead_leg_id_m: number | null;
  tw_insertion_length_m: number | null;
  tw_root_od_m: number | null;
  tw_tip_od_m: number | null;
  tw_bore_id_m: number | null;
  tw_fillet_radius_m: number | null;
  tw_youngs_modulus_pa: number | null;
  tw_solid_density_kg_m3: number | null;
  tw_damping_ratio: number | null;
  tw_sensor_density_kg_m3: number | null;
  tw_step_length_m: number | null;
  tw_mounting: string | null;
}

export interface ScreeningResult {
  line_id: string;
  fluid_type: string | null;
  fluid_provenance?: string | null;
  density_kg_m3: number | null;
  viscosity_pa_s: number | null;
  sound_speed_m_s: number | null;
  velocity_m_s: number | null;
  molar_mass_kg_kmol?: number | null;
  fit_lof: number | null;
  fit_standard_lof?: number | null;
  fit_advanced_lof?: number | null;
  fit_governing_basis?: string | null;
  fit_band: string;
  aiv_pwl_db: number | null;
  aiv_pwl_at_node_db?: number | null;
  aiv_review_required?: boolean;
  fip_lockin_risk: boolean;
  fip_screening_lof?: number | null;
  fip_frequency_ratio?: number | null;
  fip_quarter_wave_hz: number | null;
  tw_viv_risk: boolean;
  tw_freq_ratio: number | null;
  escalate_to_cfd: boolean;
  recommended_module: string;
  recommendation: string;
  assessment_status?: string;
  methodology_revision?: string;
  warnings?: string[];
  input_data?: ScreeningInput;
}

export function canTransfer(r: ScreeningResult) {
  const i=r.input_data;
  if (!i || !r.escalate_to_cfd || ![r.density_kg_m3,r.viscosity_pa_s,r.velocity_m_s,r.sound_speed_m_s].every(x=>x!=null && Number.isFinite(x))) return false;
  if (r.recommended_module==="deadleg_fip_les") return i.dead_leg_length_m!=null && i.dead_leg_id_m!=null && i.press_bara!=null && i.temp_c!=null && r.molar_mass_kg_kmol!=null;
  if (r.recommended_module==="thermowell_viv_fsi") return i.tw_step_length_m==null && i.tw_mounting==="semi_infinite" && [i.tw_insertion_length_m,i.tw_root_od_m,i.tw_tip_od_m,i.tw_bore_id_m,i.tw_fillet_radius_m,i.tw_youngs_modulus_pa,i.tw_solid_density_kg_m3,i.tw_sensor_density_kg_m3,i.tw_damping_ratio].every(x=>x!=null);
  return r.recommended_module==="elbow_fit_des";
}

export function ScreeningTable({rows,onTransfer,onLocal}:{rows:ScreeningResult[];onTransfer:(r:ScreeningResult)=>void;onLocal?:(r:ScreeningResult)=>void}) {
  const num=(x:number|null|undefined)=>x==null?"—":x.toFixed(3);
  return <div style={{overflowX:"auto"}}><style>{".screening-results th,.screening-results td{padding:8px;vertical-align:top}"}</style><table className="screening-results" style={{width:"100%",borderCollapse:"collapse",marginTop:16,fontSize:13}}>
    <thead><tr style={{borderBottom:"1px solid #475569",textAlign:"left"}}>
      {["Line ID","Phase","Unqualified FIT LOF","AIV (source / node dB)","FIP Dead-Leg","TW VIV (r)","Assessment / action"].map(x=><th key={x}>{x}</th>)}
    </tr></thead>
    <tbody>{rows.map(r=><tr key={r.line_id} style={{borderBottom:"1px solid #334155"}}>
      <td>{r.line_id}</td><td>{r.fluid_type??"Unspecified"}</td>
      <td style={{color:(r.fit_lof??0)>=.5?"#f87171":"#fbbf24"}}>{num(r.fit_lof)} ({r.fit_band})<small style={{display:"block"}}>Standard {num(r.fit_standard_lof)} · Advanced {num(r.fit_advanced_lof)}</small></td>
      <td>{num(r.aiv_pwl_db)} / {num(r.aiv_pwl_at_node_db)}{r.aiv_review_required?" · Review":""}</td>
      <td>{r.fip_screening_lof==null?"Unassessed":"Unqualified EI LOF "+num(r.fip_screening_lof)+" · ratio "+num(r.fip_frequency_ratio)}<small style={{display:"block"}}>Not physical lock-in</small></td>
      <td>{num(r.tw_freq_ratio)} {r.tw_freq_ratio==null?"Unassessed":<>{r.tw_viv_risk?"Risk":"Frequency only"}<small style={{display:"block"}} data-tw-method>{serverThermowellLabel(r.methodology_revision)}</small></>}</td>
      <td><strong style={{color:"#fbbf24"}}>{r.assessment_status??"LEGACY / UNVERIFIED"}</strong>
        <details><summary>Review details</summary><p>{r.recommendation}</p><ul>{(r.warnings??["Legacy output has no qualified provenance"]).map((w,k)=><li key={k}>{w}</li>)}</ul></details>
        {canTransfer(r)?<button onClick={()=>onTransfer(r)}>Open native case builder</button>:<span>Native launch needs actual case inputs. </span>}
        {onLocal&&r.input_data&&<button onClick={()=>onLocal(r)}>Open editable local draft</button>}
      </td>
    </tr>)}</tbody>
  </table>{rows.some(r=>r.tw_freq_ratio!=null)&&<p data-tw-method-note>{TW_METHOD_NOTE}</p>}</div>;
}
