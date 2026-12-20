import pytest
import json
import xml.parsers.expat
from pathlib import Path

from app.auth import create_access_token, verify_access_token
from app.schemas import LineScreeningInput
from app.services.deadleg_builder import build_deadleg_fip_case
from app.services.ei_screening import screen_line
from app.services.fip_post import analyze_deadleg_fip, synthesize_deadleg_probe_p
from app.services.importers import parse_line_list_file
from app.services.openfoam_builder import build_openfoam_case
from app.services.post_processor import export_fea_packages, synthesize_benchmark_force_dat
from app.services.snappy_builder import build_stl_snappy_case
from app.services.thermowell_builder import build_thermowell_viv_case
from app.services.viv_post import analyze_thermowell_viv, synthesize_viv_displacement


def test_missing_fluid_and_tw_inputs_are_unassessed():
    item=LineScreeningInput(line_id="MISSING",fluid_type="multiphase",temp_c=60,
        press_bara=42,mass_flow_kg_s=115,pipe_id_m=.381,wall_thickness_m=.0111,
        gvf=.68,support_class="medium")
    result=screen_line(item)
    assert result.fit_lof is None and result.assessment_status=="INCOMPLETE"
    assert not result.escalate_to_cfd
    assert "Fluid/flow unavailable" in " ".join(result.warnings)


def test_deadleg_fip_builder_and_synthetic_chamfer_signal_regression(tmp_path: Path):
    base_spec = {
        "line_id": "12-PG-1042-A1A",
        "case_type": "deadleg_fip_les",
        "pipe_id_m": 0.3048,
        "density_kg_m3": 48.5,
        "viscosity_pa_s": 1.45e-5,
        "inlet_velocity_m_s": 22.0,
        "sim_duration_s": 1.0,
        "burn_in_s": 0.2,
        "target_fs_hz": 400.0,
        "dead_leg_spec": {
            "branch_id_m": 0.102,
            "branch_length_m": 1.40,
            "junction_edge": "sharp",
            "sound_speed_m_s": 415.0,
            "enable_libacoustics": True,
        },
    }
    build_deadleg_fip_case(tmp_path / "sharp", base_spec, mpi_procs=4)
    synthesize_deadleg_probe_p(tmp_path / "sharp", base_spec)
    sharp_rep = analyze_deadleg_fip(tmp_path / "sharp", base_spec)["summary"]

    chamf_spec = json.loads(json.dumps(base_spec))
    chamf_spec["dead_leg_spec"]["junction_edge"] = "chamfered"
    build_deadleg_fip_case(tmp_path / "chamfered", chamf_spec, mpi_procs=4)
    synthesize_deadleg_probe_p(tmp_path / "chamfered", chamf_spec)
    chamf_rep = analyze_deadleg_fip(tmp_path / "chamfered", chamf_spec)["summary"]
    assert sharp_rep["spl_db"] > chamf_rep["spl_db"] + 6.0


def test_thermowell_viv_precice_fsi_and_stl_snappy(tmp_path: Path):
    spec = {
        "line_id": "14-HG-4105-A1A",
        "case_type": "thermowell_viv_fsi",
        "dry_run": True,
        "pipe_id_m": 0.3334,
        "density_kg_m3": 52.0,
        "viscosity_pa_s": 1.4e-5,
        "inlet_velocity_m_s": 24.0,
        "sim_duration_s": 0.5,
        "burn_in_s": 0.1,
        "target_fs_hz": 400.0,
        "thermowell_spec": {"insertion_length_m": 0.24, "root_od_m": 0.026, "tip_od_m": 0.016, "bore_id_m": 0.0066, "tip_thickness_m":0.003},
    }
    build_thermowell_viv_case(tmp_path / "tw", spec, mpi_procs=4)
    xml.parsers.expat.ParserCreate().Parse((tmp_path / "tw" / "precice-config.xml").read_text(encoding="utf-8"), True)
    synthesize_viv_displacement(tmp_path / "tw", spec)
    rep = analyze_thermowell_viv(tmp_path / "tw", spec)["summary"]
    assert rep["root_dynamic_stress_mpa"] > 0.0

    stl_bytes = b"solid s\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid s\n"
    with pytest.raises(ValueError, match="three-dimensional|two-manifold"):
        build_stl_snappy_case(tmp_path / "stl", spec, stl_bytes=stl_bytes)


def test_importers_and_jwt():
    csv_bytes = (
        b"Line_ID,Fluid_Type,Temp_C,Press_bara,MassFlow_kg_s,Pipe_ID_mm,Wall_Thickness_mm,GVF,TW_Length_mm,TW_Root_OD_mm,TW_Tip_OD_mm\n"
        b"12-PG-1042-A1A,multiphase,45,65,82,304.8,9.5,0.65,240,26,16\n"
    )
    items = parse_line_list_file("lines.csv", csv_bytes)
    assert items[0].gvf == 0.65 and items[0].tw_insertion_length_m == 0.24
    tok = create_access_token("engineer")
    assert verify_access_token(tok)["sub"] == "engineer"
