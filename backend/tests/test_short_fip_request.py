"""Physical short-cycle FIP request validation; no solver output is synthesized."""
import pytest
from app.schemas import DesJobCreateRequest


def request(length=.22):
    period=4*length/347.2
    return dict(line_id="FIP-short-cycle",case_type="deadleg_fip_les",pipe_id_m=.12,
                density_kg_m3=1.1766,viscosity_pa_s=1.85e-5,inlet_velocity_m_s=10,
                sim_duration_s=18*period,burn_in_s=6*period,target_fs_hz=4000,
                lowpass_cutoff_hz=1600,dead_leg_spec=dict(branch_id_m=.055,branch_length_m=length,
                    geometry="circular_saddle",pressure_probe_fractions=[.15,.5,.85],
                    sound_speed_m_s=347.2,operating_pressure_pa=101325,operating_temp_k=300,
                    molar_mass_kg_kmol=28.97))


@pytest.mark.parametrize("length",[.18,.22,.30])
def test_valid_18_cycle_fip(length):
    spec=DesJobCreateRequest.model_validate(request(length))
    assert spec.sim_duration_s-spec.burn_in_s==pytest.approx(12*4*length/347.2)


@pytest.mark.parametrize("invalid",[{"sim_duration_s":0},{"burn_in_s":.1},{"lowpass_cutoff_hz":2000}])
def test_invalid_fip_physics_controls(invalid):
    with pytest.raises(ValueError):DesJobCreateRequest.model_validate(request()|invalid)


def test_existing_fit_duration_limit_preserved():
    spec=request()|dict(case_type="elbow_fit_des",dead_leg_spec=None)
    with pytest.raises(ValueError):DesJobCreateRequest.model_validate(spec)
