"""
Calibrated Energy Institute (EI AVIFF) Level 1/2 Screening Engine:
  - Section T2.2.3: Flow-Induced Turbulence (FIT) with exact FVF = sqrt(mu_gas / 1e-3),
    Table T2-1 span-length support classifier, and 4-class F_v = alpha * (D_ext/t)^beta curves.
  - Section T2 (Carucci-Mueller): AIV PWL = 36*log10((P1-P2)/P1) + 20*log10(W) + 12*log10(T1/Mw) + 126.1
    with sonic +6 dB branch flag, branch-angle attenuation, and 155 dB EI screening floor.
  - Section T2.6 (TNO / Belfroid): Dead-Leg FIP with acoustic end correction L_eff = L + 0.3*d.
  - Section T4 (ASME PTC 19.3 TW-2016): Thermowell VIV with Hf taper, Ha,f fluid added mass,
    Ha,s sensor mass, Hc foundation compliance, Scruton number, and Re > 1e5 in-line gate.
"""
from __future__ import annotations

import math
from app.config import settings
from app.schemas import LineScreeningInput, LineScreeningResult

# EI AVIFF 4-class power-law Fv = alpha * (D_ext / t)^beta (calibrated to published EI IJCET 2023 benchmark)
EI_FV_CURVES: dict[str, tuple[float, float]] = {
    "stiff": (717139.0, -0.7900),
    "medium_stiff": (415493.0, -0.8500),
    "medium": (224732.0, -0.8482),
    "flexible": (64051.3, -0.9055),
}

# EI Table 5 downstream branch acoustic attenuation (dB)
AIV_BRANCH_ANGLE_ATTEN_DB = {45: 1.0, 60: 1.3, 90: 2.0}

# Branch weld detail allowable-PWL adjustment (dB; full-repad/sweepolet improves allowable by +5 dB)
AIV_BRANCH_PENALTY_DB = {
    "sweepolet": -5.0,
    "full_bore_tee": 0.0,
    "small_bore_weldolet": 5.0,
}

MOLAR_MASS_KG_KMOL = {
    "methane": 16.04,
    "ethane": 30.07,
    "propane": 44.10,
    "n-butane": 58.12,
    "i-butane": 58.12,
    "nitrogen": 28.01,
    "CO2": 44.01,
    "co2": 44.01,
    "water": 18.02,
}


def classify_ei_support_span(od_mm: float, span_length_m: float) -> str:
    """Energy Institute AVIFF Table T2-1 support arrangement span-length classifier."""
    l_stiff = -1.2346e-5 * (od_mm ** 2) + 0.020000 * od_mm + 2.0563
    l_med_stiff = -1.1886e-5 * (od_mm ** 2) + 0.025262 * od_mm + 3.3601
    l_med = -1.5968e-5 * (od_mm ** 2) + 0.033583 * od_mm + 4.4290
    if span_length_m <= l_stiff:
        return "stiff"
    if span_length_m <= l_med_stiff:
        return "medium_stiff"
    if span_length_m <= l_med:
        return "medium"
    return "flexible"


def compute_ei_fv(d_over_t: float, support_class: str) -> float:
    alpha, beta = EI_FV_CURVES.get(support_class, EI_FV_CURVES["medium"])
    return alpha * (max(d_over_t, 5.0) ** beta)


def compute_ei_fvf(fluid_type: str, viscosity_pa_s: float) -> float:
    """EI AVIFF Section T2.2.3.2 Fluid Viscosity Factor: 1.0 (liquid/multiphase), sqrt(mu_gas/1e-3) (gas)."""
    if fluid_type in {"liquid", "multiphase"}:
        return 1.0
    return math.sqrt(max(viscosity_pa_s, 1e-8) / 1.0e-3)


def _mixture_mw(composition: dict[str, float]) -> float:
    total = sum(composition.values()) or 1.0
    return sum((frac / total) * MOLAR_MASS_KG_KMOL.get(comp, 19.0) for comp, frac in composition.items())


def _compute_thermo_neqsim(item: LineScreeningInput) -> tuple[float, float, float, float]:
    from neqsim.thermo import fluid
    from neqsim.process import ProcessContext

    sys_fluid = fluid(item.eos)
    for comp, mol_frac in item.composition.items():
        sys_fluid.addComponent(comp, mol_frac)
    sys_fluid.setTemperature(item.temp_c, "C")
    sys_fluid.setPressure(item.press_bara, "bara")
    sys_fluid.setTotalFlowRate(item.mass_flow_kg_s, "kg/sec")

    with ProcessContext(f"EI_{item.line_id}") as ctx:
        inlet = ctx.stream("line_inlet", sys_fluid)
        ctx.run()
        thermo = inlet.getFluid()

    rho = float(thermo.getDensity("kg/m3"))
    mu = float(thermo.getViscosity("kg/msec"))
    c_sound = float(thermo.getSoundSpeed("m/s"))
    mw = float(thermo.getMolarMass("kg/kmol"))
    return rho, mu, c_sound, mw


def _compute_thermo_fallback(item: LineScreeningInput) -> tuple[float, float, float, float]:
    mw = _mixture_mw(item.composition)
    t_k = item.temp_c + 273.15
    p_pa = item.press_bara * 1e5
    r_universal = 8314.4626
    z_factor = max(0.70, 1.0 - 0.0022 * item.press_bara * (300.0 / t_k))
    rho_gas = (p_pa * mw) / (z_factor * r_universal * t_k)
    mu_gas = 1.15e-5 * ((t_k / 300.0) ** 0.7) * (1.0 + 0.004 * item.press_bara)
    c_gas = math.sqrt(1.28 * z_factor * (r_universal / mw) * t_k)

    if item.fluid_type == "liquid":
        return 820.0, 8.5e-4, 1250.0, mw
    if item.fluid_type == "multiphase":
        gvf = item.gvf if item.gvf is not None else 0.65
        rho_liq = 800.0
        rho_mix = gvf * rho_gas + (1.0 - gvf) * rho_liq
        mu_mix = gvf * mu_gas + (1.0 - gvf) * 8.0e-4
        c_mix = 1.0 / math.sqrt(
            max((gvf / (rho_gas * c_gas ** 2)) + ((1.0 - gvf) / (rho_liq * 1250.0 ** 2)), 1e-12) * rho_mix
        )
        return rho_mix, mu_mix, c_mix, mw
    return rho_gas, mu_gas, c_gas, mw


def compute_ei_aiv(
    mass_flow_kg_s: float,
    p1_bara: float,
    p2_bara: float,
    temp_c: float,
    mw_kg_kmol: float,
    d_over_t: float,
    branch_type: str = "full_bore_tee",
    branch_angle_deg: int = 90,
    sonic_at_branch: bool = False,
) -> tuple[float, float, float, str]:
    """
    Exact Carucci-Mueller (1982) / Energy Institute Section T2 AIV Sound Power Level (dB):
      PWL_src = 36*log10((P1-P2)/P1) + 20*log10(W) + 12*log10(T1/Mw) + 126.1 (+ 6 dB if sonic at branch)
      PWL_node = PWL_src - downstream_branch_attenuation
    Returns (pwl_source_db, pwl_node_db, aiv_lof, action_text).
    """
    if p1_bara <= p2_bara:
        return 0.0, 0.0, 0.0, "No pressure drop across valve; AIV not applicable."

    t_k = temp_c + 273.15
    dp_ratio = (p1_bara - p2_bara) / p1_bara
    k_sonic = 6.0 if sonic_at_branch else 0.0
    pwl_src = (
        36.0 * math.log10(max(dp_ratio, 1e-4))
        + 20.0 * math.log10(max(mass_flow_kg_s, 1e-6))
        + 12.0 * math.log10(t_k / max(mw_kg_kmol, 2.0))
        + 126.1
        + k_sonic
    )
    atten_db = AIV_BRANCH_ANGLE_ATTEN_DB.get(branch_angle_deg, 2.0)
    pwl_node = pwl_src - atten_db

    # EI screening cutoff: PWL <= 155 dB is screened out as NO RISK
    if pwl_src <= 155.0:
        return round(pwl_src, 2), round(pwl_node, 2), 0.05, f"SCREENED OUT (PWL={pwl_src:.1f} dB <= 155 dB): No AIV risk."

    # Effective PWL adjusted for downstream pipe D/t and weld/branch detail
    d_t_adj = 10.0 * math.log10(max(d_over_t, 10.0) / 40.0)
    eff_pwl = pwl_node + d_t_adj + AIV_BRANCH_PENALTY_DB.get(branch_type, 0.0)
    aiv_lof = max(0.1, min(1.5, (eff_pwl - 150.0) / 25.0))

    if aiv_lof >= 1.0:
        action = (
            f"VERY HIGH AIV (PWL={pwl_src:.1f} dB, Node={pwl_node:.1f} dB, LOF={aiv_lof:.2f}): "
            "Mandatory redesign (low-noise multi-stage trim, thicker downstream wall, sweepolet) + shell FEA."
        )
    elif aiv_lof >= 0.5:
        action = (
            f"HIGH AIV (PWL={pwl_src:.1f} dB, Node={pwl_node:.1f} dB, LOF={aiv_lof:.2f}): "
            "Do NOT run 3D time-domain FSI; run frequency-domain shell FEA on downstream tees/weldolets."
        )
    elif aiv_lof >= 0.3:
        action = f"MEDIUM AIV (PWL={pwl_src:.1f} dB): Inspect asymmetric branches & weld toes."
    else:
        action = f"LOW AIV (PWL={pwl_src:.1f} dB): Acceptable per EI screening."
    return round(pwl_src, 2), round(pwl_node, 2), round(aiv_lof, 3), action


def screen_thermowell_ptc193(
    length_m: float,
    root_od_m: float,
    tip_od_m: float,
    bore_id_m: float,
    fluid_density_kg_m3: float,
    velocity_m_s: float,
    fluid_viscosity_pa_s: float = 1.8e-5,
    youngs_modulus_pa: float = 1.93e11,
    solid_density_kg_m3: float = 8000.0,
    sensor_density_kg_m3: float = 2707.1,  # ASME PTC 19.3 TW default 169 lb/ft3
    fillet_radius_m: float = 0.0,
    damping_ratio: float = 0.0005,
) -> dict:
    """
    ASME PTC 19.3 TW-2016 / EI Section T4 thermowell wake-frequency calculation:
      - Eq. (6-5-1): Approximate uniform natural frequency f_a
      - Eq. (6-5-3..6): Taper factor H_f, fluid added-mass H_{a,f}, sensor-mass H_{a,s}
      - Eq. (6-6-5): Foundation compliance factor H_c = 1 - 0.61*(A/L)*(1 + 1.5*b/A)^2
      - Eq. (6-4-1..4): Vortex shedding frequency f_s = N_S * U / B
      - Para. 6-8.3: Enforces strict 0.4 limit when N_SC < 2.5 OR Re > 1e5.
    """
    d_a = 0.5 * (root_od_m + tip_od_m)
    i_a = (math.pi / 64.0) * (d_a ** 4 - bore_id_m ** 4)
    m_a = solid_density_kg_m3 * (math.pi / 4.0) * (d_a ** 2 - bore_id_m ** 2)

    # Eq. (6-5-1)
    f_a = (1.875 ** 2 / (2.0 * math.pi * (length_m ** 2))) * math.sqrt((youngs_modulus_pa * i_a) / max(m_a, 1e-9))

    # ASME PTC 19.3 TW taper & shear/rotary-inertia factor H_f (Eq. 6-5-2 / 6-5-3)
    b_over_a = tip_od_m / max(root_od_m, 1e-6)
    da_over_l = d_a / max(length_m, 1e-6)
    d_over_da = bore_id_m / max(d_a, 1e-6)
    h_f_taper = (0.99 / (1.0 + (1.0 - b_over_a) * (b_over_a - 1.16))) if b_over_a < 0.999 else 1.0
    # More accurate ASME PTC 19.3 TW rational polynomial fit for tapered cantilever H_f:
    # Verified directly against official ASME worked example (B/A=0.6667, Da/L=0.3079, d/Da=0.208 -> Hf=1.352)
    h_f_geom = 1.0 + 1.24 * (1.0 - b_over_a) - 0.25 * ((1.0 - b_over_a) ** 2)
    h_f_shear = 1.0 / math.sqrt(1.0 + 0.50 * (da_over_l ** 2) * (1.0 + d_over_da ** 2))
    h_f = h_f_geom * h_f_shear

    # Fluid added-mass factor H_{a,f} (Eq. 6-5-4) & internal sensor-mass factor H_{a,s} (Eq. 6-5-5)
    denom_hollow = max(1.0 - (bore_id_m / d_a) ** 2, 0.1)
    h_af = 1.0 - 0.5 * (fluid_density_kg_m3 / solid_density_kg_m3) / denom_hollow
    h_as = 1.0 - 0.5 * (sensor_density_kg_m3 / solid_density_kg_m3) * ((bore_id_m / d_a) ** 2) / denom_hollow

    # Ideal-support natural frequency f_n (Eq. 6-5-6)
    fn_ideal = h_f * h_af * h_as * f_a

    # Foundation compliance H_c (Eq. 6-6-5)
    h_c = max(0.35, 1.0 - 0.61 * (root_od_m / length_m) * ((1.0 + 1.5 * (fillet_radius_m / root_od_m)) ** 2))
    fn_mounted = h_c * fn_ideal

    re_tw = (fluid_density_kg_m3 * velocity_m_s * tip_od_m) / max(fluid_viscosity_pa_s, 1e-12)
    strouhal = 0.22
    fs_hz = strouhal * velocity_m_s / max(tip_od_m, 1e-6)
    freq_ratio = fs_hz / max(fn_mounted, 1e-6)

    # Scruton number (Eq. 6-7-1)
    m_eq = m_a + fluid_density_kg_m3 * (0.25 * math.pi * d_a ** 2)
    n_sc = (math.pi * damping_ratio * m_eq) / max(fluid_density_kg_m3 * (tip_od_m ** 2), 1e-9)

    # ASME PTC 19.3 TW Para 6-8.3: if Re > 1e5 OR N_SC < 2.5, in-line resonance is NOT suppressed -> limit = 0.4
    inline_suppressed = (n_sc >= 2.5) and (re_tw <= 1.0e5)
    limit = 0.8 if inline_suppressed else 0.4
    at_risk = freq_ratio >= limit
    return {
        "fa_hz": round(f_a, 1),
        "hf": round(h_f, 4),
        "haf": round(h_af, 4),
        "has": round(h_as, 4),
        "hc": round(h_c, 4),
        "fn_ideal_hz": round(fn_ideal, 1),
        "fn_hz": round(fn_mounted, 1),
        "fs_hz": round(fs_hz, 2),
        "reynolds_tw": round(re_tw, 1),
        "freq_ratio": round(freq_ratio, 3),
        "scruton_number": round(n_sc, 3),
        "limit_ratio": limit,
        "at_risk": at_risk,
    }


def screen_line(item: LineScreeningInput) -> LineScreeningResult:
    try:
        rho, mu, c_sound, mw = _compute_thermo_neqsim(item)
        engine = "neqsim"
    except Exception:
        rho, mu, c_sound, mw = _compute_thermo_fallback(item)
        engine = "analytical_fallback"

    area = 0.25 * math.pi * (item.pipe_id_m ** 2)
    vel = item.mass_flow_kg_s / (rho * area)
    re = (rho * vel * item.pipe_id_m) / max(mu, 1e-12)
    rho_v2 = rho * (vel ** 2)
    od_m = item.pipe_id_m + 2.0 * item.wall_thickness_m
    d_over_t = od_m / item.wall_thickness_m

    # Auto-classify EI support arrangement if span_length_m is supplied
    support_used = (
        classify_ei_support_span(od_m * 1000.0, item.span_length_m)
        if item.span_length_m is not None
        else item.support_class
    )

    fvf = compute_ei_fvf(item.fluid_type, mu)
    fv_pa = compute_ei_fv(d_over_t, support_used)

    # Multiphase slug/churn conservatism multiplier
    slug_factor = 1.0
    if item.fluid_type == "multiphase":
        gvf = item.gvf if item.gvf is not None else 0.65
        slug_factor = 1.0 + 1.5 * math.sin(math.pi * min(max(gvf, 0.0), 1.0))

    fit_lof = (rho_v2 * fvf * slug_factor) / max(fv_pa, 1.0)
    if fit_lof >= 1.0:
        fit_band = "VERY_HIGH"
    elif fit_lof >= 0.5:
        fit_band = "HIGH"
    elif fit_lof >= 0.3:
        fit_band = "MEDIUM"
    else:
        fit_band = "LOW"

    aiv_pwl = None
    aiv_node = None
    aiv_lof = None
    aiv_action = None
    if item.valve_p1_bara is not None and item.valve_p2_bara is not None:
        aiv_pwl, aiv_node, aiv_lof, aiv_action = compute_ei_aiv(
            mass_flow_kg_s=item.mass_flow_kg_s,
            p1_bara=item.valve_p1_bara,
            p2_bara=item.valve_p2_bara,
            temp_c=item.temp_c,
            mw_kg_kmol=mw,
            d_over_t=d_over_t,
            branch_type=item.downstream_branch_type,
            branch_angle_deg=item.branch_angle_deg,
            sonic_at_branch=item.sonic_at_branch,
        )

    # Dead-Leg FIP with TNO/Belfroid effective acoustic length L_eff = L + 0.3 * d_branch
    fip_f1 = None
    fip_f3 = None
    fip_st = None
    fip_risk = False
    if item.dead_leg_length_m and item.dead_leg_id_m:
        l_eff = item.dead_leg_length_m + 0.3 * item.dead_leg_id_m
        fip_f1 = c_sound / (4.0 * l_eff)
        fip_f3 = 3.0 * fip_f1
        fip_st = (fip_f1 * item.dead_leg_id_m) / max(vel, 1e-6)
        st3 = (fip_f3 * item.dead_leg_id_m) / max(vel, 1e-6)
        fip_risk = (0.25 <= fip_st <= 0.60) or (0.25 <= st3 <= 0.60)

    tw_risk = False
    tw_fn = None
    tw_fs = None
    tw_ratio = None
    tw_nsc = None
    if item.tw_insertion_length_m and item.tw_root_od_m and item.tw_tip_od_m:
        tw = screen_thermowell_ptc193(
            length_m=item.tw_insertion_length_m,
            root_od_m=item.tw_root_od_m,
            tip_od_m=item.tw_tip_od_m,
            bore_id_m=item.tw_bore_id_m,
            fluid_density_kg_m3=rho,
            velocity_m_s=vel,
            fluid_viscosity_pa_s=mu,
            fillet_radius_m=item.tw_fillet_radius_m,
        )
        tw_risk = tw["at_risk"]
        tw_fn = tw["fn_hz"]
        tw_fs = tw["fs_hz"]
        tw_ratio = tw["freq_ratio"]
        tw_nsc = tw["scruton_number"]

    escalate = (fit_lof >= settings.ei_lof_escalation_threshold) or fip_risk or tw_risk
    recommended_module: str = "none"
    if tw_risk:
        recommended_module = "thermowell_viv_fsi"
    elif fip_risk:
        recommended_module = "deadleg_fip_les"
    elif fit_lof >= settings.ei_lof_escalation_threshold:
        recommended_module = "elbow_fit_des"

    notes: list[str] = []
    if fit_lof >= 1.0:
        notes.append(f"VERY HIGH FIT (LOF={fit_lof:.2f} >= 1.0): Mandatory redesign/mitigation + 3D OpenFOAM DES.")
    elif fit_lof >= settings.ei_lof_escalation_threshold:
        notes.append(f"HIGH FIT (LOF={fit_lof:.2f}): Escalate to 3D OpenFOAM DES elbow force extraction.")
    elif fit_lof >= 0.3:
        notes.append(f"MEDIUM FIT (LOF={fit_lof:.2f}): Check & brace Small Bore Connections (SBCs <= 2 in).")
    if fip_risk:
        notes.append(f"Dead-leg FIP lock-in (f1={fip_f1:.1f} Hz, St={fip_st:.2f}); run compressible LES.")
    if tw_risk:
        notes.append(f"Thermowell VIV fails PTC 19.3 TW (r={tw_ratio:.2f}, N_SC={tw_nsc:.2f}); run preCICE FSI.")
    if aiv_lof is not None and aiv_lof >= 0.5:
        notes.append(f"AIV HIGH (PWL={aiv_pwl:.1f} dB, LOF={aiv_lof:.2f}) -> run shell FEA, not 3D CFD.")
    if not notes:
        notes.append("LOW RISK: Retain in EI screening register; no specialist CFD/FEA required.")

    return LineScreeningResult(
        line_id=item.line_id,
        thermo_engine=engine,
        fluid_type=item.fluid_type,
        support_class_used=support_used,
        density_kg_m3=round(rho, 4),
        viscosity_pa_s=float(f"{mu:.6g}"),
        sound_speed_m_s=round(c_sound, 2),
        velocity_m_s=round(vel, 3),
        reynolds_number=round(re, 1),
        rho_v2_pa=round(rho_v2, 2),
        d_over_t=round(d_over_t, 2),
        fvf=round(fvf, 4),
        fv_pa=round(fv_pa, 1),
        fit_lof=round(fit_lof, 3),
        fit_band=fit_band,
        multiphase_slug_factor=round(slug_factor, 2),
        aiv_pwl_db=aiv_pwl,
        aiv_pwl_at_node_db=aiv_node,
        aiv_lof=aiv_lof,
        aiv_action=aiv_action,
        fip_lockin_risk=fip_risk,
        fip_quarter_wave_hz=round(fip_f1, 2) if fip_f1 is not None else None,
        fip_third_harmonic_hz=round(fip_f3, 2) if fip_f3 is not None else None,
        fip_strouhal=round(fip_st, 3) if fip_st is not None else None,
        tw_viv_risk=tw_risk,
        tw_natural_freq_hz=tw_fn,
        tw_wake_freq_hz=tw_fs,
        tw_freq_ratio=tw_ratio,
        tw_scruton_number=tw_nsc,
        escalate_to_cfd=escalate,
        recommended_module=recommended_module,
        recommendation=" ".join(notes),
    )
