import numpy as np
import pytest
from app.services.thermowell_solid import build_solid, _ccx_real20


@pytest.mark.parametrize("dt,duration", [
    (6.134969325153375e-5, .06), (1.2345678901234567e-8, .012345678901234567),
    (.0012345678901234567, .12345678901234567), (1e-6, 1e-3), (.01, .1),
])
def test_native_dynamic_card_numeric_fields_no_exponent_truncation(dt, duration):
    # Failed native 2026-12-20 run used 21-char .16g fields and read 6.13e-5 as 6.13.
    deck, _, _ = build_solid(.24,.026,.016,.0066,.003,193e9,.3,8000.,.5,dt,duration)
    card = deck.split("*DYNAMIC, ALPHA=-0.05\n", 1)[1].splitlines()[0]
    fields = card.split(",")
    assert len(fields) == 4
    assert all(len(x) <= 20 and "E" in x for x in fields)
    assert np.allclose([float(x) for x in fields], [dt,duration,dt*.1,dt], rtol=6e-15, atol=0)
    assert "DIRECT" not in deck  # do not change automatic time-increment policy


@pytest.mark.parametrize("duration", [.006, .08])
def test_coupled_clock_precision_without_relaxing_contract(duration):
    # Reproduce the actual hosted failure class for both existing durations,
    # sweeping integer windows (not changing the solver time-step selection).
    for n in range(1, 2001):
        dt = duration/n
        fields = [_ccx_real20(x) for x in (dt,duration,dt*.1,dt)]
        assert max(map(len,fields)) <= 20
        assert abs(n*float(fields[0])-float(fields[1])) <= 1e-15
