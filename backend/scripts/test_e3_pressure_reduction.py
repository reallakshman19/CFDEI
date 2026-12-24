"""Native scalar/multi-probe schema falsifiers and preserved public scalar contract."""
from pathlib import Path
from tempfile import TemporaryDirectory
import numpy as np
from app.services.signal_history import read_probe
from e3_pressure_reduction import read_native_probes
with TemporaryDirectory() as d:
    p=Path(d)/"p"
    a="# Probe 0 (0 0.2778 0)\n# Probe 1 (0 0.093 0)\n# Time 0 1\n0 101325 101326\n0.01 101327 101328\n"
    p.write_text(a); xyz=[[0,.2778,0],[0,.093,0]]
    r=read_native_probes(p,xyz);assert r.shape==(2,3) and r[1,2]==101328
    try:read_probe(p);raise AssertionError("public scalar reader accepted multiprobe")
    except ValueError:pass
    for invalid in [a.replace("# Time 0 1","# Time 1 0"),a.replace(".093",".1",1).replace("0.093","0.100"),a.replace("101328","NaN"),a.replace("101327 101328","101327"),a.replace("0.01 101327","0 101327"),a.replace("# Probe 1","# Probe 0")]:
        p.write_text(invalid)
        try:read_native_probes(p,xyz);raise AssertionError("invalid probe data passed");
        except ValueError:pass
    p.write_text("# Probe 0 (0 0.2778 0)\n# Time 0\n0 101325\n.01 101326\n")
    assert np.array_equal(read_probe(p),read_native_probes(p,xyz[:1]))
print("PASS: preserved scalar contract and exact multi-probe order, coordinates, finite columns, timestamp and duplicate-ID falsifiers")

# Deliberate falsifiers, separate from actual native histories.
from e3_pressure_reduction import experimental_probe_coherence
fs=2000.; nominal=347.2/(4*.22); t=np.arange(254)/fs
def tones(f,g=None):
    return np.column_stack([np.sin(2*np.pi*f*t),np.sin(2*np.pi*(f if g is None else g)*t+np.pi/5)])
for f in [310.,490.]:
    r=experimental_probe_coherence(tones(f),fs,nominal,800.)
    assert r["coarse_bin_diagnostic"]["pairs"][0]["coherence"]>.99
    assert r["coarse_bin_diagnostic"]["pairs"][0]["status"]=="COARSE_BIN_ONLY"
    assert r["status"]=="UNRESOLVED" and r["pairs"][0]["status"]=="UNRESOLVED"
    assert "coherence" not in r["pairs"][0]
    assert max(r["full_window_probe_band_power_fraction"])<.001
r=experimental_probe_coherence(tones(nominal),fs,nominal,800.)
assert r["status"]=="DIAGNOSTIC" and r["pairs"][0]["status"]=="BAND_DIAGNOSTIC"
assert r["pairs"][0]["coherence"]>.99 and abs(r["pairs"][0]["phase_deg"]-36)<.1
assert r["bin_width_hz"]<=.12*nominal and r["nonoverlap_segment_count"]>=3
for v in [tones(nominal,310),np.column_stack([np.sin(2*np.pi*nominal*t),np.zeros_like(t)]),tones(nominal)[:100]]:
    r=experimental_probe_coherence(v,fs,nominal,800.)
    assert r["status"]=="UNRESOLVED"
print("PASS: two off-band near-unity false positives withheld, on-band signed phase reproduced, mixed/zero/short support withheld.")
