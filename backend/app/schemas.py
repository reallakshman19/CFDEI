from typing import Literal
from pydantic import BaseModel, Field


class LineScreeningInput(BaseModel):
    line_id: str = Field(..., examples=["12-PG-1042-A1A"])
    fluid_type: Literal["gas", "liquid", "multiphase"] = "gas"
    composition: dict[str, float] = Field(
        default_factory=lambda: {"methane": 0.90, "ethane": 0.07, "propane": 0.03}
    )
    temp_c: float = Field(..., examples=[45.0])
    press_bara: float = Field(..., gt=0, examples=[65.0])
    mass_flow_kg_s: float = Field(..., gt=0, examples=[75.0])
    pipe_id_m: float = Field(..., gt=0, examples=[0.3048])
    wall_thickness_m: float = Field(..., gt=0, examples=[0.0103])
    # All 4 Energy Institute AVIFF Table T2-1 support classes (or auto-classify via span_length_m)
    support_class: Literal["stiff", "medium_stiff", "medium", "flexible"] = "medium"
    span_length_m: float | None = Field(default=None, gt=0)
    # Optional multiphase gas void fraction (0 < gvf < 1)
    gvf: float | None = Field(default=None, ge=0.0, le=1.0)
    # Optional dead-leg FIP inputs
    dead_leg_length_m: float | None = Field(default=None, gt=0)
    dead_leg_id_m: float | None = Field(default=None, gt=0)
    # Optional AIV pressure-reducing device inputs (Carucci-Mueller / EI Section T2)
    valve_p1_bara: float | None = Field(default=None, gt=0)
    valve_p2_bara: float | None = Field(default=None, gt=0)
    sonic_at_branch: bool = False
    branch_angle_deg: Literal[45, 60, 90] = 90
    downstream_branch_type: Literal["full_bore_tee", "small_bore_weldolet", "sweepolet"] = "small_bore_weldolet"
    # Optional Thermowell VIV inputs (ASME PTC 19.3 TW-2016 / EI Section T4)
    tw_insertion_length_m: float | None = Field(default=None, gt=0)
    tw_root_od_m: float | None = Field(default=None, gt=0)
    tw_tip_od_m: float | None = Field(default=None, gt=0)
    tw_bore_id_m: float = Field(default=0.0066, gt=0)
    tw_fillet_radius_m: float = Field(default=0.0, ge=0.0)
    eos: Literal["srk", "pr"] = "srk"


class LineScreeningResult(BaseModel):
    line_id: str
    thermo_engine: Literal["neqsim", "analytical_fallback"]
    fluid_type: str
    support_class_used: str
    density_kg_m3: float
    viscosity_pa_s: float
    sound_speed_m_s: float
    velocity_m_s: float
    reynolds_number: float
    rho_v2_pa: float
    d_over_t: float
    fvf: float
    fv_pa: float
    fit_lof: float
    fit_band: Literal["LOW", "MEDIUM", "HIGH", "VERY_HIGH"]
    multiphase_slug_factor: float = 1.0
    aiv_pwl_db: float | None = None
    aiv_pwl_at_node_db: float | None = None
    aiv_lof: float | None = None
    aiv_action: str | None = None
    fip_lockin_risk: bool
    fip_quarter_wave_hz: float | None = None
    fip_third_harmonic_hz: float | None = None
    fip_strouhal: float | None = None
    tw_viv_risk: bool = False
    tw_natural_freq_hz: float | None = None
    tw_wake_freq_hz: float | None = None
    tw_freq_ratio: float | None = None
    tw_scruton_number: float | None = None
    escalate_to_cfd: bool
    recommended_module: Literal["none", "elbow_fit_des", "deadleg_fip_les", "thermowell_viv_fsi", "stl_spool_des"]
    recommendation: str


class BendPatchSpec(BaseModel):
    bend_id: str = Field(..., examples=["ELB_01"])
    patch_name: str = Field(default="elbow_01_wall")
    node_id: int = Field(default=1050)
    cof_r: tuple[float, float, float] = (0.0, 0.0, 0.0)


class RotationAnglesDeg(BaseModel):
    rx_deg: float = 0.0
    ry_deg: float = 0.0
    rz_deg: float = 0.0


class DeadLegSpec(BaseModel):
    branch_id_m: float = Field(default=0.102, gt=0)
    branch_length_m: float = Field(default=1.40, gt=0)
    junction_edge: Literal["sharp", "chamfered"] = "sharp"
    chamfer_radius_m: float = Field(default=0.015, ge=0.0)
    sound_speed_m_s: float = Field(default=415.0, gt=50.0)
    operating_pressure_pa: float = Field(default=6.5e6, gt=1e4)
    operating_temp_k: float = Field(default=318.15, gt=100.0)
    molar_mass_kg_kmol: float = Field(default=18.2, gt=2.0)
    enable_libacoustics: bool = False


class ThermowellSpec(BaseModel):
    insertion_length_m: float = Field(default=0.24, gt=0.02)
    root_od_m: float = Field(default=0.026, gt=0.008)
    tip_od_m: float = Field(default=0.016, gt=0.006)
    bore_id_m: float = Field(default=0.0066, gt=0.002)
    fillet_radius_m: float = Field(default=0.0, ge=0.0)
    youngs_modulus_pa: float = Field(default=1.93e11, gt=1e9)
    poisson_ratio: float = Field(default=0.30, gt=0.0, lt=0.5)
    solid_density_kg_m3: float = Field(default=8000.0, gt=500.0)
    endurance_limit_mpa: float = Field(default=165.0, gt=10.0)
    structural_damping_ratio: float = Field(default=0.0005, gt=0.0, lt=0.2)


class StlSpoolSpec(BaseModel):
    stl_filename: str = Field(default="spool.stl")
    n_prism_layers: int = Field(default=5, ge=1, le=15)
    first_layer_thickness_m: float = Field(default=0.0005, gt=1e-6)
    expansion_ratio: float = Field(default=1.2, gt=1.0, le=1.5)
    location_in_mesh: tuple[float, float, float] = (0.0, 0.0, 0.0)


class DesJobCreateRequest(BaseModel):
    line_id: str = Field(..., examples=["12-PG-1042-A1A"])
    case_type: Literal["elbow_fit_des", "deadleg_fip_les", "thermowell_viv_fsi", "stl_spool_des"] = "elbow_fit_des"
    pipe_id_m: float = Field(..., gt=0, examples=[0.3048])
    bend_radius_d: float = Field(default=1.5, gt=0.5, le=10.0)
    upstream_len_d: float = Field(default=5.0, ge=2.0, le=20.0)
    downstream_len_d: float = Field(default=10.0, ge=3.0, le=30.0)
    density_kg_m3: float = Field(..., gt=0, examples=[48.5])
    viscosity_pa_s: float = Field(..., gt=0, examples=[1.45e-5])
    inlet_velocity_m_s: float = Field(..., gt=0, examples=[22.0])
    sim_duration_s: float = Field(default=2.0, gt=0.05)
    burn_in_s: float = Field(default=0.4, ge=0.0)
    target_fs_hz: float = Field(default=400.0, ge=50.0)
    lowpass_cutoff_hz: float = Field(default=180.0, ge=10.0)
    run_precursor_rans: bool = Field(default=True)
    plant_rotation_deg: RotationAnglesDeg = Field(default_factory=RotationAnglesDeg)
    dead_leg_spec: DeadLegSpec | None = None
    thermowell_spec: ThermowellSpec | None = None
    stl_spool_spec: StlSpoolSpec | None = None
    dry_run: bool = Field(default=False)
    bends: list[BendPatchSpec] = Field(
        default_factory=lambda: [
            BendPatchSpec(bend_id="ELB_01", patch_name="elbow_01_wall", node_id=1050)
        ]
    )


class ReprocessRequest(BaseModel):
    burn_in_s: float = Field(..., ge=0.0)
    lowpass_cutoff_hz: float = Field(default=180.0, ge=10.0)
    target_fs_hz: float = Field(default=400.0, ge=50.0)
    plant_rotation_deg: RotationAnglesDeg = Field(default_factory=RotationAnglesDeg)


class JobStatusResponse(BaseModel):
    job_id: str
    line_id: str | None = None
    case_type: str | None = None
    celery_state: str
    stage: str
    progress_pct: float
    latest_telemetry: dict | None = None
    artifacts: dict | None = None


class LoginRequest(BaseModel):
    username: str
    password: str
