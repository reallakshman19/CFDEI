"""Actual geometry/deck construction and cross-spectrum falsifiers; not CFD runs."""
import math
from pathlib import Path
import re
import sys

import numpy as np
import pytest
from pydantic import ValidationError

from app.schemas import DeadLegSpec
from app.services.acoustic_diagnostics import pressure_probe_coherence
from app.services.deadleg_builder import build_deadleg_fip_case
from app.services.fip_post import read_deadleg_probes
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from run_p3c_convergence import fixture

def test_generated_parametric_decks(tmp_path):
    for length in (.18,.22,.30):
        for velocity in (5,10,15):
            for level,cpd in (("coarse",6),("medium",8),("fine",10)):
                spec,period=fixture("circular-tee",level,velocity=velocity,branch_length=length,
                    retained_periods=12,burn_periods=6,sample_rate=4000,cutoff=1600,
                    probe_fractions=[.15,.5,.85])
                spec["dead_leg_spec"].update(geometry="circular_saddle",circular_cells_per_diameter=cpd)
                root=tmp_path/f"L{length}-U{velocity}-{level}";root.mkdir()
                meta=build_deadleg_fip_case(root,spec,2)
                assert spec["inlet_velocity_m_s"]==velocity
                assert math.isclose(spec["sim_duration_s"]-spec["burn_in_s"],12*period)
                assert math.isclose(meta["expected_quarter_wave_hz"],1/period,abs_tol=.005)
                points=meta["pressure_probe_xyz"]
                assert len(points)==4
                assert all(0.06<p[1]<.06+length for p in points)
                assert np.allclose([p[1] for p in points[1:]],[.06+f*length for f in [.15,.5,.85]])
                deck=(root/"system/controlDict").read_text()
                native=re.search(r"probeLocations\s*\((.*?)\);",deck,re.S).group(1)
                assert len(re.findall(r"\([^()]+\)",native))==4
                assert meta["mesh_orientation_qa"]["cells_per_diameter"]==cpd

@pytest.mark.parametrize("bad",[[.15,.15],[0],[-.1],[.98],[1],[float("nan")]])
def test_invalid_probe_locations(bad):
    with pytest.raises(ValidationError): DeadLegSpec(pressure_probe_fractions=bad)

def test_original_fixture_no_extra_probes(tmp_path):
    spec,_=fixture("tee","coarse")
    meta=build_deadleg_fip_case(tmp_path,spec,2)
    assert len(meta["pressure_probe_xyz"])==1
    assert DeadLegSpec().pressure_probe_fractions is None

def test_coherence_requires_multiple_observed_probes_and_windows():
    t=np.arange(2000)/4000
    y=np.sin(2*np.pi*200*t)
    assert pressure_probe_coherence(y[:,None],4000,200,1600)["status"]=="UNRESOLVED"
    assert pressure_probe_coherence(np.column_stack((y[:20],y[:20])),4000,200,1600)["status"]=="UNRESOLVED"
    assert pressure_probe_coherence(np.column_stack((y,y)),4000,200,100)["status"]=="UNRESOLVED"

def test_cross_spectrum_controlled_phase_oracle_not_native_evidence():
    t=np.arange(2000)/4000
    a=np.sin(2*np.pi*200*t);b=np.sin(2*np.pi*200*t+np.pi/3)
    result=pressure_probe_coherence(np.column_stack((a,b,np.zeros_like(a))),4000,200,1600)
    p,q=result["pairs"]
    assert p["coherence"]>.999 and abs(p["phase_deg"]-60)<.001
    assert q["status"]=="UNRESOLVED"


def test_native_pressure_probe_columns_and_restart_order(tmp_path):
    root = tmp_path / "postProcessing" / "deadlegProbes"
    original = root / "0"
    restart = root / "1"
    original.mkdir(parents=True)
    restart.mkdir()
    (original / "p").write_text("# Time 0 1 2 3\n0 100 101 102 103\n1 200 201 202 203\n")
    (restart / "p").write_text("# Time 0 1 2 3\n1 300 301 302 303\n2 400 401 402 403\n")
    spec = {"dead_leg_spec": {"pressure_probe_fractions": [.15, .5, .85]}}
    np.testing.assert_array_equal(read_deadleg_probes(tmp_path, spec), [
        [0, 100, 101, 102, 103],
        [1, 300, 301, 302, 303],
        [2, 400, 401, 402, 403],
    ])

    (restart / "p").write_text("1 300 301\n2 400 401\n")
    with pytest.raises(ValueError, match="Expected 4 scalar"):
        read_deadleg_probes(tmp_path, spec)


def test_dry_run_pressure_probe_remains_cap_only(tmp_path):
    segment = tmp_path / "postProcessing" / "deadlegProbes" / "0"
    segment.mkdir(parents=True)
    (segment / "p").write_text("0 100\n1 200\n")
    spec = {"dry_run": True, "dead_leg_spec": {"pressure_probe_fractions": [.15, .5, .85]}}
    np.testing.assert_array_equal(read_deadleg_probes(tmp_path, spec), [[0, 100], [1, 200]])
