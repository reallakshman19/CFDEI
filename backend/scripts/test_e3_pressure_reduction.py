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
