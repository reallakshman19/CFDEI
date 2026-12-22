from typing import Literal
from app.config import settings
from app.resource_security import IDENTIFIER, PATCH, STL_ID
from pydantic import BaseModel, ConfigDict, Field, model_validator


class SuppliedFluidProperties(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    density_kg_m3: float | None = Field(default=None, gt=0)
    viscosity_pa_s: float | None = Field(default=None, gt=0)
    sound_speed_m_s: float | None = Field(default=None, gt=0)
    molar_mass_kg_kmol: float | None = Field(default=None, gt=0)
    source: str | None = None


class PhaseFlow(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    phase: Literal["gas","oil","aqueous","liquid"]
    actual_volume_flow_m3_s: float = Field(gt=0)
    density_kg_m3: float = Field(gt=0)


class MultiphaseFlowBasis(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    phases: list[PhaseFlow] = Field(min_length=2)
    effective_viscosity_pa_s: float = Field(gt=0)
    effective_sound_speed_m_s: float = Field(gt=0)
    molar_mass_kg_kmol: float = Field(gt=0)
    source: str | None = None

    @model_validator(mode="after")
    def check_phase_set(self):
        kinds=[p.phase for p in self.phases]
        if len(set(kinds))!=len(kinds) or "gas" not in kinds or len(kinds)<2:
            raise ValueError("Explicit gas and distinct liquid phase flows required")
        return self


class LineScreeningInput(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    line_id: str = Field(min_length=1, max_length=128, pattern=r"^[^\r\n\x00-\x1f]+$")
    fluid_type: Literal["gas", "liquid", "multiphase"] | None = None
    composition: dict[str, float] | None = None
    fluid_properties: SuppliedFluidProperties | None = None
    multiphase_flow_basis: MultiphaseFlowBasis | None = None
    temp_c: float | None = Field(default=None, gt=-273.15)
    press_bara: float | None = Field(default=None, gt=0)
    mass_flow_kg_s: float | None = Field(default=None, ge=0)
    fit_velocity_m_s: float | None = Field(default=None, ge=0)
    fit_flow_basis: Literal["mass_flow","velocity"] | None = None
    fit_natural_frequency_hz: float | None = Field(default=None, gt=0)
    pipe_id_m: float = Field(gt=0)
    wall_thickness_m: float = Field(gt=0)
    support_class: Literal["stiff", "medium_stiff", "medium", "flexible"] | None = None
    span_length_m: float | None = Field(default=None, gt=0)
    gvf: float | None = Field(default=None, ge=0, le=1)
    dead_leg_length_m: float | None = Field(default=None, gt=0)
    dead_leg_id_m: float | None = Field(default=None, gt=0)
    valve_p1_bara: float | None = Field(default=None, gt=0)
    valve_p2_bara: float | None = Field(default=None, gt=0)
    sonic_at_branch: bool | None = None
    branch_angle_deg: Literal[45, 60, 90] | None = None
    downstream_branch_type: Literal["full_bore_tee", "small_bore_weldolet", "sweepolet"] | None = None
    aiv_attenuation_db: float | None = Field(default=None, ge=0)
    aiv_other_node_sources_db: list[float] = Field(default_factory=list)
    tw_insertion_length_m: float | None = Field(default=None, gt=0)
    tw_root_od_m: float | None = Field(default=None, gt=0)
    tw_tip_od_m: float | None = Field(default=None, gt=0)
    tw_bore_id_m: float | None = Field(default=None, gt=0)
    tw_fillet_radius_m: float | None = Field(default=None, ge=0)
    tw_youngs_modulus_pa: float | None = Field(default=None, gt=0)
    tw_solid_density_kg_m3: float | None = Field(default=None, gt=0)
    tw_sensor_density_kg_m3: float | None = Field(default=None, ge=0)
    tw_damping_ratio: float | None = Field(default=None, gt=0)
    tw_mounting: Literal["semi_infinite","threaded"] | None = None
    tw_step_length_m: float | None = Field(default=None, gt=0)
    eos: Literal["srk", "pr"] | None = None

    @model_validator(mode="after")
    def validate_geometry(self):
        if self.multiphase_flow_basis is not None:
            import math
            if self.fluid_type!="multiphase" or self.fluid_properties is not None:
                raise ValueError("Phase flow basis requires multiphase, without competing bulk properties")
            phases=self.multiphase_flow_basis.phases
            total=sum(p.actual_volume_flow_m3_s for p in phases)
            mass=sum(p.actual_volume_flow_m3_s*p.density_kg_m3 for p in phases)
            gvf=sum(p.actual_volume_flow_m3_s for p in phases if p.phase=="gas")/total
            if self.mass_flow_kg_s is not None and not math.isclose(self.mass_flow_kg_s,mass,rel_tol=1e-4):
                raise ValueError("Supplied mass flow conflicts with phase-flow balance")
            if self.gvf is not None and not math.isclose(self.gvf,gvf,rel_tol=1e-4):
                raise ValueError("Supplied GVF conflicts with phase-flow balance")
        if self.composition is not None:
            import math
            if not self.composition or any(not math.isfinite(v) or v < 0 for v in self.composition.values()) or not math.isclose(sum(self.composition.values()), 1, abs_tol=1e-6):
                raise ValueError("Composition must contain nonnegative mole fractions summing to 1")
        if self.tw_tip_od_m is not None:
            if self.tw_bore_id_m is not None and self.tw_bore_id_m >= self.tw_tip_od_m:
                raise ValueError("Thermowell bore must be smaller than tip")
            if self.tw_root_od_m is not None and self.tw_tip_od_m > self.tw_root_od_m:
                raise ValueError("Thermowell tip exceeds root diameter")
        if self.tw_step_length_m is not None and self.tw_insertion_length_m is not None and self.tw_step_length_m >= self.tw_insertion_length_m:
            raise ValueError("Reduced shank length must be less than insertion length")
        return self


class LineScreeningResult(BaseModel):
    line_id: str
    thermo_engine: Literal["neqsim", "supplied", "unavailable"]
    fluid_type: str | None
    support_class_used: str | None = None
    density_kg_m3: float | None = None
    viscosity_pa_s: float | None = None
    sound_speed_m_s: float | None = None
    molar_mass_kg_kmol: float | None = None
    velocity_m_s: float | None = None
    reynolds_number: float | None = None
    rho_v2_pa: float | None = None
    d_over_t: float
    fvf: float | None = None
    fv_pa: float | None = None
    fit_lof: float | None = None
    fit_standard_lof: float | None = None
    fit_advanced_fv_pa: float | None = None
    fit_advanced_lof: float | None = None
    fit_governing_basis: str | None = None
    fit_band: Literal["LOW", "MEDIUM", "HIGH", "VERY_HIGH", "UNASSESSED"] = "UNASSESSED"
    aiv_pwl_db: float | None = None
    aiv_pwl_at_node_db: float | None = None
    aiv_lof: float | None = None
    aiv_action: str | None = None
    aiv_review_required: bool = False
    fip_lockin_risk: bool = False
    fip_screening_lof: float | None = None
    fip_ei_acoustic_hz: float | None = None
    fip_excitation_hz: float | None = None
    fip_frequency_ratio: float | None = None
    fip_critical_diameter_m: float | None = None
    fip_review_required: bool = False
    fip_quarter_wave_hz: float | None = None
    fip_third_harmonic_hz: float | None = None
    fip_strouhal: float | None = None
    tw_viv_risk: bool = False
    tw_natural_freq_hz: float | None = None
    tw_wake_freq_hz: float | None = None
    tw_freq_ratio: float | None = None
    tw_scruton_number: float | None = None
    escalate_to_cfd: bool = False
    recommended_module: Literal["none", "elbow_fit_des", "deadleg_fip_les", "thermowell_viv_fsi", "stl_spool_des"] = "none"
    recommendation: str
    assessment_status: Literal["PROVISIONAL","INCOMPLETE"]
    warnings: list[str]
    input_data: LineScreeningInput
    input_sha256: str
    methodology_revision: str
    fluid_provenance: str | None = None


class BendPatchSpec(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    bend_id: str = Field(..., pattern=IDENTIFIER, examples=["ELB_01"])
    patch_name: str = Field(default="elbow_01_wall", pattern=PATCH)
    node_id: int = Field(default=1050, gt=0)
    cof_r: tuple[float, float, float] = (0.0, 0.0, 0.0)


class RotationAnglesDeg(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    rx_deg: float = 0.0
    ry_deg: float = 0.0
    rz_deg: float = 0.0


class DeadLegSpec(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    branch_id_m: float = Field(default=0.102, gt=0)
    branch_length_m: float = Field(default=1.40, gt=0)
    geometry: Literal["square_surrogate", "circular_saddle"] = "square_surrogate"
    circular_cells_per_diameter: int = Field(default=8, ge=4, le=40)
    junction_edge: Literal["sharp", "chamfered"] = "sharp"
    chamfer_radius_m: float = Field(default=0.015, ge=0.0)
    sound_speed_m_s: float = Field(default=415.0, gt=50.0)
    operating_pressure_pa: float = Field(default=6.5e6, gt=1e4)
    operating_temp_k: float = Field(default=318.15, gt=100.0)
    molar_mass_kg_kmol: float = Field(default=18.2, gt=2.0)
    enable_libacoustics: bool = False
    pressure_probe_fractions: list[float] | None = Field(default=None, max_length=8)

    @model_validator(mode="after")
    def check_probe_fractions(self):
        values=self.pressure_probe_fractions or []
        if len(set(values))!=len(values) or any(not 0<f<.98 for f in values):
            raise ValueError("Pressure probe fractions must be unique and between 0 and .98")
        return self


class ThermowellSpec(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    insertion_length_m: float = Field(default=0.24, gt=0.02)
    root_od_m: float = Field(default=0.026, gt=0.008)
    tip_od_m: float = Field(default=0.016, gt=0.006)
    bore_id_m: float = Field(default=0.0066, gt=0.002)
    tip_thickness_m: float = Field(default=0.003, gt=0.0)
    fillet_radius_m: float = Field(default=0.0, ge=0.0)
    youngs_modulus_pa: float = Field(default=1.93e11, gt=1e9)
    poisson_ratio: float = Field(default=0.30, gt=0.0, lt=0.5)
    solid_density_kg_m3: float = Field(default=8000.0, gt=500.0)
    endurance_limit_mpa: float = Field(default=165.0, gt=10.0)
    structural_damping_ratio: float = Field(default=0.0005, gt=0.0, lt=0.2)
    sensor_density_kg_m3: float = Field(default=2707.1, ge=0)
    solid_circumferential_sectors: int | None = Field(default=None, ge=8, le=128, multiple_of=4)
    solid_axial_cells: int | None = Field(default=None, ge=2, le=96)


    @model_validator(mode="after")
    def check_dimensions(self):
        if not 0 < self.tip_thickness_m < self.insertion_length_m:
            raise ValueError("Thermowell tip thickness must be smaller than insertion")
        if not 0 < self.bore_id_m < self.tip_od_m <= self.root_od_m:
            raise ValueError("Thermowell bore < tip <= root required")
        return self


class StlPortPlane(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    point: tuple[float,float,float]
    normal: tuple[float,float,float]


class StlSpoolSpec(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    stl_filename: str = Field(pattern=STL_ID)
    n_prism_layers: int = Field(default=5, ge=0, le=15)
    layer_grow_buffer: int = Field(default=0, ge=0, le=5)
    first_layer_thickness_m: float = Field(default=0.0005, gt=1e-6)
    expansion_ratio: float = Field(default=1.2, gt=1.0, le=1.5)
    location_in_mesh: tuple[float, float, float]
    inlet_region: str = "inlet"
    outlet_region: str = "outlet"
    inlet_plane: StlPortPlane | None = None
    outlet_plane: StlPortPlane | None = None
    cells_per_diameter: int = Field(default=12, ge=4, le=100)
    refinement_level: int = Field(default=1, ge=0, le=3)


class DesJobCreateRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
    line_id: str = Field(..., min_length=1, max_length=128, pattern=r"^[^\r\n\x00-\x1f]+$", examples=["12-PG-1042-A1A"])
    case_type: Literal["elbow_fit_des", "deadleg_fip_les", "thermowell_viv_fsi", "stl_spool_des"] = "elbow_fit_des"
    pipe_id_m: float = Field(..., gt=0, examples=[0.3048])
    bend_radius_d: float = Field(default=1.5, gt=0.5, le=10.0)
    upstream_len_d: float = Field(default=5.0, ge=2.0, le=20.0)
    downstream_len_d: float = Field(default=10.0, ge=3.0, le=30.0)
    density_kg_m3: float = Field(..., gt=0, examples=[48.5])
    viscosity_pa_s: float = Field(..., gt=0, examples=[1.45e-5])
    inlet_velocity_m_s: float = Field(..., gt=0, examples=[22.0])
    sim_duration_s: float = Field(default=2.0, gt=0)
    mesh_profile: Literal["coarse", "medium", "fine"] | None = None
    capture_interface_windows: bool = False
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
        min_length=1, max_length=64,
        default_factory=lambda: [
            BendPatchSpec(bend_id="ELB_01", patch_name="elbow_01_wall", node_id=1050)
        ]
    )

    @model_validator(mode="after")
    def validate_resources(self):
        if self.case_type in ("elbow_fit_des", "stl_spool_des") and self.sim_duration_s <= .05:
            raise ValueError("FIT/spool duration must exceed 0.05 s")
        if self.dead_leg_spec and self.dead_leg_spec.geometry == "circular_saddle" and self.dead_leg_spec.junction_edge != "sharp":
            raise ValueError("Circular saddle currently supports sharp junction only; select square surrogate for chamfer")
        if self.burn_in_s >= self.sim_duration_s or self.lowpass_cutoff_hz >= self.target_fs_hz / 2:
            raise ValueError("Burn-in must precede end time; cutoff below Nyquist")
        if self.sim_duration_s * self.target_fs_hz > settings.max_history_samples:
            raise ValueError("Requested history exceeds configured sample quota")
        if len({b.bend_id for b in self.bends}) != len(self.bends) or len({b.patch_name for b in self.bends}) != len(self.bends):
            raise ValueError("Bend IDs and patches must be unique")
        if self.case_type == "stl_spool_des" and self.stl_spool_spec is None:
            raise ValueError("Upload an STL before submitting a spool case")
        return self


class ReprocessRequest(BaseModel):
    model_config = ConfigDict(allow_inf_nan=False)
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
    mesh_profile: Literal["coarse", "medium", "fine"] | None = None
    qa_metrics: dict | None = None
    run_kind: str | None = None
    latest_telemetry: dict | None = None
    artifacts: dict | None = None


class LoginRequest(BaseModel):
    username: str
    password: str
