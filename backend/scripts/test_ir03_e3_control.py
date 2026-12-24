"""Independent math contracts, no native solver claim."""
import math
import numpy as np
from run_p3c_convergence import prescribed_inlet,synchronous_pressure,exact_window,fixture,measure

bc,source=prescribed_inlet(10.,400.,.15)
assert source["table_rows"]==7681 and "uniformValue table" in bc and source["amplitude_m_s"]==.1
x=np.linspace(0,.15,10001)
y=100+2*np.sin(2*np.pi*400*x)+3*np.cos(2*np.pi*400*x)
raw=np.column_stack((x,y))
r=synchronous_pressure(raw,400,.025,.15)
for window in r:
    assert abs(window["amplitude_pa"][0]-math.sqrt(13))<.002
    assert abs(window["phase_deg"][0]-math.degrees(math.atan2(3,2)))<.02
w=exact_window(raw,.03712,.14)
assert w[0,0]==.03712 and w[-1,0]==.14
for args in ((raw,-1,.14),(raw,.03,1)):
    try:exact_window(*args)
    except ValueError:pass
    else:raise AssertionError("Out-of-range history accepted")
try:synchronous_pressure(raw[::128],400,.025,.15)
except ValueError:pass
else:raise AssertionError("Insufficient source sampling accepted")
spec={"target_fs_hz":2000.,"lowpass_cutoff_hz":800.,"burn_in_s":.025,"sim_duration_s":.14}
a=measure(raw,spec,match_window=True)
assert a["analysis_window_s"][0]==.025 and a["analysis_window_s"][1]<=.14
assert abs(a["native_unfiltered_rms"][0]-math.sqrt(13/2))<.01
print("E3 pure exact-window, timestep source and phase controls PASS; no native execution claimed")
