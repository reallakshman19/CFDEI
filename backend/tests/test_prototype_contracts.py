"""Prototype production contracts; physical validation is the separate native workflow."""
import pytest
from app.schemas import DesJobCreateRequest
from app.services.deadleg_builder import build_deadleg_fip_case
from app.services.mesh_profiles import resolve_profile
from app.services.thermowell_builder import build_thermowell_viv_case


def base(kind,**kwargs):
    return dict(line_id="prototype",case_type=kind,pipe_id_m=.3334,density_kg_m3=998.,
        viscosity_pa_s=.001,inlet_velocity_m_s=3.,sim_duration_s=.1,burn_in_s=.001,
        target_fs_hz=2000.,lowpass_cutoff_hz=800.,**kwargs)


def test_critical_mesh_profile_explicit_selection_and_legacy_default():
    assert resolve_profile({},"elbow") is None
    assert resolve_profile({"mesh_profile":"coarse"},"elbow")["n_core"]==4
    assert resolve_profile({"mesh_profile":"fine"},"tw-fluid")["n_axial"]==16
    with pytest.raises(ValueError):resolve_profile({"mesh_profile":"unverified"},"elbow")


@pytest.mark.parametrize("d",[.12,.3048])
def test_critical_circular_actual_geometry_and_probe(tmp_path,d):
    spec=base("deadleg_fip_les",mesh_profile="coarse",dead_leg_spec=dict(geometry="circular_saddle",
        branch_id_m=.45*d,branch_length_m=.22,junction_edge="sharp",sound_speed_m_s=347.2,
        molar_mass_kg_kmol=28.97,operating_temp_k=300.,operating_pressure_pa=101325.))
    spec["pipe_id_m"]=d
    meta=build_deadleg_fip_case(tmp_path,spec,1)
    q=meta["mesh_orientation_qa"]
    assert q["geometry"]=="circular_intersecting_cylinders" and q["cells_per_diameter"]==6
    assert q["cap_probe_xyz"][1]==pytest.approx(d/2+.22*.99)
    assert str(q["cap_probe_xyz"][1]) in (tmp_path/"system/controlDict").read_text()
    assert f"box (-1e6 {d/2} -1e6)" in (tmp_path/"system/setFieldsDict").read_text()
    s=(tmp_path/"system/snappyHexMeshDict").read_text()
    for name in ("inlet","outlet","deadleg_cap","tee_junction_wall"):assert name in s
    assert q["stl_qa"]["bbox_max"][1]==pytest.approx(d/2+.22)


def test_critical_circular_chamfer_not_silently_misrepresented():
    with pytest.raises(ValueError,match="sharp"):
        DesJobCreateRequest(**base("deadleg_fip_les",dead_leg_spec=dict(geometry="circular_saddle",junction_edge="chamfered")))


@pytest.mark.parametrize("duration",[.006,.08])
def test_critical_coupling_clocks_and_native_watches(tmp_path,duration):
    spec=base("thermowell_viv_fsi",mesh_profile="coarse",capture_interface_windows=True,
        thermowell_spec=dict(insertion_length_m=.2,root_od_m=.024,tip_od_m=.024,bore_id_m=.008,tip_thickness_m=.003))
    spec["sim_duration_s"]=duration
    validated=DesJobCreateRequest(**spec)
    meta=build_thermowell_viv_case(tmp_path,validated.model_dump(),1)
    cfg=(tmp_path/"precice-config.xml").read_text()
    n=meta["planned_time_windows"]
    assert f'<max-time-windows value="{n}"' in cfg and '<max-time ' not in cfg
    assert cfg.count('<watch-integral name="NetForce"')==2 and cfg.count("<export:csv")==2
    assert n*meta["delta_t"]==pytest.approx(duration,abs=1e-16)
    dynamic=(tmp_path/"Solid/thermowell.inp").read_text().split("*DYNAMIC, ALPHA=-0.05\n")[1].splitlines()[0]
    dt,end,*_=map(float,dynamic.split(","))
    assert n*dt==pytest.approx(end,abs=1e-15)


def test_general_short_duration_only_thermowell():
    spec=base("thermowell_viv_fsi");spec["sim_duration_s"]=.006
    assert DesJobCreateRequest(**spec).sim_duration_s==.006
    spec["case_type"]="elbow_fit_des"
    with pytest.raises(ValueError,match="duration"):DesJobCreateRequest(**spec)


def test_general_interface_capture_is_explicit(tmp_path):
    spec=base("thermowell_viv_fsi",thermowell_spec=dict(tip_thickness_m=.003))
    meta=build_thermowell_viv_case(tmp_path,spec,1)
    cfg=(tmp_path/"precice-config.xml").read_text()
    assert cfg.count("watch-integral")==2 and "<export:csv" not in cfg
    assert meta["engineering_qualified"] is False
