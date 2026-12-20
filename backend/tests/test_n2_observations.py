import numpy as np
import pytest
from app.services.acoustic_diagnostics import pressure_window_diagnostics
from app.services.coupling_observations import observe_coupling
from app.services.thermowell_builder import build_thermowell_viv_case


def test_fsi_density_is_dimensioned(tmp_path):
    spec=dict(line_id="actual-input",case_type="thermowell_viv_fsi",pipe_id_m=.3334,density_kg_m3=998.,
              viscosity_pa_s=.001,inlet_velocity_m_s=3.,sim_duration_s=.05,target_fs_hz=2000.,
              thermowell_spec=dict(tip_thickness_m=.003))
    build_thermowell_viv_case(tmp_path,spec)
    text=(tmp_path/"Fluid/system/preciceDict").read_text()
    assert "rho rho [1 -3 0 0 0 0 0] 998.0;" in text
    assert "rhoInf" not in text
    nu=float(text.split("nu nu [0 2 -1 0 0 0 0] ")[1].split(";")[0])
    assert nu==pytest.approx(.001/998,rel=1e-10)


def test_exact_nominal_pressure_tone():
    t=np.arange(2000)/2000
    d=pressure_window_diagnostics(12*np.sin(2*np.pi*400*t),2000,400,800)
    assert d["full"]["nominal_band_peak_hz"]==pytest.approx(400,abs=2)
    assert d["full"]["rms_pa"]==pytest.approx(12/np.sqrt(2),rel=1e-8)
    assert d["full"]["nominal_band_energy_fraction"]>.99
    assert abs(d["half_rms_change_pct"])<1e-8


def test_drift_does_not_become_quarter_wave():
    t=np.arange(2000)/2000
    d=pressure_window_diagnostics(200*t+np.sin(2*np.pi*400*t),2000,400,800)
    assert d["full"]["global_peak_hz"]<10
    assert d["full"]["linear_detrended_rms_pa"]<1
    assert d["mean_shift_pa"]==pytest.approx(100,rel=1e-3)
    assert d["full"]["nominal_band_energy_fraction"]<.01


def test_unresolved_nominal_band_below_cutoff():
    y=np.sin(2*np.pi*400*np.arange(200)/2000)
    d=pressure_window_diagnostics(y,2000,400,350)
    assert not d["full"]["nominal_band_resolved"]
    assert d["full"]["nominal_band_peak_hz"] is None


def _write_frames(tmp_path,indices):
    fluid=tmp_path/"fluid";solid=tmp_path/"solid"
    for p in (fluid,solid):(p/"precice-exports").mkdir(parents=True)
    for i in indices:
        suffix="init" if not i else f"dt{i}"
        f=4*i
        (fluid/"precice-exports"/f"Fluid-Force-Fluid.{suffix}.csv").write_text(
            f"PosX;PosY;PosZ;Rank;ForceX;ForceY;ForceZ\n0;0;0;0;{f};0;0\n")
        (solid/"precice-exports"/f"Solid-Mesh-Solid.{suffix}.csv").write_text(
            f"PosX;PosY;PosZ;Rank;ForceX;ForceY;ForceZ;DisplacementX;DisplacementY;DisplacementZ\n"
            f"0;0;0;0;{f/2};0;0;{i*.1};0;0\n1;0;0;0;{f/2};0;0;{i*.1};0;0\n")
    return fluid,solid


def test_coupling_nodal_work_and_force_conservation_oracle(tmp_path):
    # Linear load 0 -> 8 N and displacement 0 -> .2 m: .8 J.
    d=observe_coupling(*_write_frames(tmp_path,[0,1,2]))
    assert d["status"]=="OBSERVED" and d["windows"]==2
    assert d["max_force_residual_n"]==pytest.approx(0)
    assert d["solid_work_j"]==pytest.approx(.8)
    assert d["fluid_work_j"] is None and not d["work_balance_verified"]


def test_missing_window_is_unresolved(tmp_path):
    d=observe_coupling(*_write_frames(tmp_path,[0,2]))
    assert d["status"]=="UNRESOLVED"
    assert "Missing" in d["reason"]


def test_duplicate_position_is_unresolved(tmp_path):
    f,s=_write_frames(tmp_path,[0,1])
    file=s/"precice-exports/Solid-Mesh-Solid.dt1.csv"
    file.write_text(file.read_text().replace("1;0;0;0;2.0", "0;0;0;0;2.0"))
    assert observe_coupling(f,s)["status"]=="UNRESOLVED"


def test_actual_precice_accepted_window_contract(tmp_path):
    from app.services.coupling_observations import accepted_force_history
    # First two rows copied from the actual v2512 coarse native run 50586236737.
    f=tmp_path/"Fluid";s=tmp_path/"Solid";f.mkdir();s.mkdir()
    (f/"precice-Fluid-watchintegral-NetForce.log").write_text(
        "Time Force0 Force1 Force2\n0 0 0 0\n"
        "6.12244898e-05 2.30860098e+03 2.38506620e-04 -3.61165406e+01\n"
        "1.22448980e-04 -1.12947155e+03 8.50215696e-04 2.12436964e+01\n")
    log=s/"precice-Solid-iterations.log"
    header="TimeWindow TotalIterations Iterations Convergence QNColumns DeletedQNColumns DroppedQNColumns\n"
    log.write_text(header+"1 6 6 1 4 1 0\n2 11 5 1 8 0 0\n")
    a=accepted_force_history(f,s)
    assert a.shape==(3,4) and a[1,1]==pytest.approx(2308.60098)
    # An unaccepted or missing window must never become an accepted force row.
    for text in ("1 6 6 1 4 1 0\n2 11 5 0 8 0 0\n","1 6 6 1 4 1 0\n"):
        log.write_text(header+text)
        with pytest.raises(ValueError,match="accepted coupling window"):
            accepted_force_history(f,s)
