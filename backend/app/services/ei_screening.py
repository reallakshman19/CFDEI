"""Screening orchestration. Diagnostics and unknowns are never plant clearance."""
from __future__ import annotations
import hashlib
import json
import math
from app.config import settings
from app.schemas import LineScreeningInput, LineScreeningResult
from app.services.fit_screening import classify_ei_support_span, compute_ei_fv, compute_ei_fvf, compute_ei_advanced_fv
from app.services.fip_screening import screen_fip
from app.services.aiv_screening import compute_ei_aiv
from app.services.tw_screening import screen_thermowell_ptc193
from app.services.fluid_properties import resolve_fluid


def screen_line(item: LineScreeningInput) -> LineScreeningResult:
    od_mm=(item.pipe_id_m+2*item.wall_thickness_m)*1000
    dt=od_mm/(item.wall_thickness_m*1000)
    raw=item.model_dump(mode="json")
    input_hash=hashlib.sha256(json.dumps(raw,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    warnings=["EI coefficient transcription requires controlled edition confirmation; not plant clearance."]
    result=LineScreeningResult(line_id=item.line_id,fluid_type=item.fluid_type,
        thermo_engine="unavailable",d_over_t=dt,assessment_status="INCOMPLETE",
        warnings=warnings,input_data=item,input_sha256=input_hash,
        methodology_revision="P1-EI2008-PTC2016-provisional",recommendation="Review engineering inputs.")
    state=None
    try:
        if item.fluid_type is None:
            raise ValueError("Fluid phase not supplied")
        state=resolve_fluid(item)
        result.thermo_engine=state.source
        result.fluid_provenance=state.provenance
        result.density_kg_m3=state.density
        result.viscosity_pa_s=state.viscosity
        result.sound_speed_m_s=state.sound_speed
        result.molar_mass_kg_kmol=state.molar_mass
        mass_flow=state.actual_mass_flow_kg_s if state.actual_mass_flow_kg_s is not None else item.mass_flow_kg_s
        area=math.pi*item.pipe_id_m**2/4
        velocity=item.fit_velocity_m_s
        if mass_flow is None and velocity is None:
            raise ValueError("Mass flow or velocity not supplied")
        implied=mass_flow/(state.density*area) if mass_flow is not None else None
        if implied is not None and velocity is not None and not math.isclose(implied,velocity,rel_tol=1e-4,abs_tol=1e-12):
            if item.fit_flow_basis is None:
                raise ValueError("Conflicting mass flow/velocity: select governing flow basis")
            result.warnings.append(f"Conflicting flow entries: {item.fit_flow_basis} governs.")
        result.velocity_m_s=velocity if velocity is not None and (implied is None or item.fit_flow_basis=="velocity") else implied
        if state.viscosity is not None:
            result.reynolds_number=state.density*result.velocity_m_s*item.pipe_id_m/state.viscosity
        result.rho_v2_pa=state.density*result.velocity_m_s**2
        result.fvf=compute_ei_fvf(item.fluid_type,state.viscosity)
    except Exception as exc:
        result.warnings.append(f"Fluid/flow unavailable: {type(exc).__name__}: {exc}")
    try:
        support=(classify_ei_support_span(od_mm,item.span_length_m) if item.span_length_m is not None else item.support_class)
        if support is None:
            raise ValueError("Support class or span not supplied")
        result.support_class_used=support
        result.fv_pa=compute_ei_fv(dt,support,od_mm)
        if result.rho_v2_pa is not None and result.fvf is not None:
            lof=result.rho_v2_pa*result.fvf/result.fv_pa
            result.fit_standard_lof=lof
            result.fit_governing_basis="standard"
            fn=item.fit_natural_frequency_hz
            if support=="flexible" and lof>=1 and fn is not None and 1<fn<=3:
                result.fit_advanced_fv_pa=compute_ei_advanced_fv(dt,od_mm,fn)
                result.fit_advanced_lof=result.rho_v2_pa*result.fvf/result.fit_advanced_fv_pa
                lof=result.fit_advanced_lof
                result.fit_governing_basis="advanced"
            elif support=="flexible" and lof>=1:
                result.warnings.append("Advanced FIT not applied: frequency >1 and <=3 Hz required.")
            result.fit_lof=lof
            result.fit_band="VERY_HIGH" if lof>=1 else "HIGH" if lof>=.5 else "MEDIUM" if lof>=.3 else "LOW"
            result.assessment_status="PROVISIONAL"
    except ValueError as exc:
        result.warnings.append(f"FIT unassessed: {exc}")
    if item.fluid_type=="multiphase":
        result.warnings.append("Homogeneous momentum-flux only; severe slug/churn excitation not resolved. GVF alone is not a load multiplier.")
    if item.valve_p1_bara is not None or item.valve_p2_bara is not None:
        result.aiv_review_required=True
        try:
            if item.fluid_type!="gas" or state is None or None in (item.mass_flow_kg_s,item.valve_p1_bara,item.valve_p2_bara,item.temp_c,state.molar_mass):
                raise ValueError("Gas device flow, temperature, molecular weight and both absolute pressures required")
            result.aiv_pwl_db,result.aiv_pwl_at_node_db,result.aiv_lof,result.aiv_action=compute_ei_aiv(
                item.mass_flow_kg_s,item.valve_p1_bara,item.valve_p2_bara,item.temp_c,state.molar_mass,dt,
                item.downstream_branch_type,item.branch_angle_deg,item.sonic_at_branch,
                item.aiv_attenuation_db,item.aiv_other_node_sources_db)
            result.warnings.append(result.aiv_action)
        except ValueError as exc:
            result.warnings.append(f"AIV unassessed: {exc}")
    if item.dead_leg_length_m is not None or item.dead_leg_id_m is not None:
        if state is not None and state.sound_speed is not None and result.velocity_m_s is not None and item.dead_leg_length_m and item.dead_leg_id_m:
            # Historical ideal quarter-wave diagnostic is retained separately.
            f=state.sound_speed/(4*item.dead_leg_length_m)
            result.fip_quarter_wave_hz=f
            result.fip_third_harmonic_hz=3*f
            if item.fluid_type=="gas" and state.viscosity is not None:
                try:
                    fip=screen_fip(state.density,result.velocity_m_s,state.viscosity,state.sound_speed,
                                   item.pipe_id_m,item.dead_leg_id_m,item.dead_leg_length_m)
                    result.fip_screening_lof=fip["lof"]
                    result.fip_ei_acoustic_hz=fip["acoustic_hz"]
                    result.fip_excitation_hz=fip["excitation_hz"]
                    result.fip_frequency_ratio=fip["frequency_ratio"]
                    result.fip_critical_diameter_m=fip["critical_diameter_m"]
                    result.fip_strouhal=fip["strouhal"]
                    result.fip_review_required=fip["lof"]>=1
                    result.warnings.append("EI T2.6 simple gas sidebranch screening. Frequency ratio/LOF does not establish physical lock-in.")
                except ValueError as exc:
                    result.warnings.append(f"FIP screen unavailable: {exc}")
            else:
                result.warnings.append("Ideal acoustic diagnostic only; EI gas-sidebranch screen not applicable.")
        else:
            result.warnings.append("FIP unassessed: actual fluid state and both branch dimensions required.")
    tw_values=(item.tw_insertion_length_m,item.tw_root_od_m,item.tw_tip_od_m,item.tw_bore_id_m,
               item.tw_youngs_modulus_pa,item.tw_solid_density_kg_m3,item.tw_sensor_density_kg_m3,
               item.tw_fillet_radius_m,item.tw_damping_ratio,item.tw_mounting)
    if any(v is not None for v in tw_values):
        try:
            if any(v is None for v in tw_values) or state is None or state.viscosity is None or result.velocity_m_s is None:
                raise ValueError("Actual geometry, material, sensor density, damping, mounting and fluid data required")
            tw=screen_thermowell_ptc193(item.tw_insertion_length_m,item.tw_root_od_m,item.tw_tip_od_m,item.tw_bore_id_m,
                state.density,result.velocity_m_s,state.viscosity,item.tw_youngs_modulus_pa,item.tw_solid_density_kg_m3,
                item.tw_sensor_density_kg_m3,item.tw_fillet_radius_m,item.tw_damping_ratio,item.tw_step_length_m,item.tw_mounting)
            result.tw_natural_freq_hz=tw["fn_hz"]; result.tw_wake_freq_hz=tw["fs_hz"]
            result.tw_freq_ratio=tw["freq_ratio"]; result.tw_scruton_number=tw["scruton_number"]; result.tw_viv_risk=tw["at_risk"]
            result.warnings.append("Thermowell frequency criterion only; pressure, static and cyclic stress/fatigue not qualified.")
        except ValueError as exc:
            result.warnings.append(f"Thermowell unassessed: {exc}")
    if result.tw_viv_risk:
        result.recommended_module="thermowell_viv_fsi"
    elif result.fip_review_required:
        result.recommended_module="deadleg_fip_les"
    elif result.fit_lof is not None and result.fit_lof>=settings.ei_lof_escalation_threshold:
        result.recommended_module="elbow_fit_des"
    result.escalate_to_cfd=result.recommended_module!="none"
    result.recommendation="Review incomplete/provisional engineering assessment. " + (
        f"Suggested investigation: {result.recommended_module}." if result.escalate_to_cfd else "No qualified clearance.")
    return result
