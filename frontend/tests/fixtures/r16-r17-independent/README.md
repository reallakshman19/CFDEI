# Independent preparation of R16 liquid MOC and R17 momentum/reference controls

Status: **reference preparation only**. No change to CFDEI, production solver, engineering release, or plant qualification. All numbers are declared synthetic or exact mathematical controls. This package deliberately imports no CFDEI code and uses only Python's standard library. The reference implementation was written from characteristic equations before a future production candidate. The frozen analytic expectations and acceptance tolerances were recorded first in frozen_reference_expectations.json; PRE_IMPLEMENTATION_SHA256.txt witnesses the frozen file. A competent reviewer must still independently assess the assumptions and freeze/approve references for each later candidate. This is not an authority for EI/ASME/API formulas.

## Replay

From the package directory:
    sha256sum -c PRE_IMPLEMENTATION_SHA256.txt
    sha256sum -c SHA256SUMS
    python test_reference.py > replay_moc.json
    python test_slug_reference.py > replay_slug.json
    cmp replay_moc.json moc_reference_results.json
    cmp replay_slug.json slug_reference_results.json

No independent library dependency, native executable, online source or proprietary test needed. Always run production comparisons independently from this reference; never produce a candidate expectation by using candidate outputs.

## R16 derivation and gates

A lossless uniform fluid-pipe linear model with each pipe wave speed a > 0 explicitly prescribed. Edge flow Q is signed along declared start-to-end axis; node pressure P is absolute. Acoustic characteristic impedance Z = rho*a/A, with units Pa/(m³/s). Along dx/dt = +a, P+ZQ is constant; along dx/dt = -a, P-ZQ is constant. A uniform exact integer CFL=1 grid on each reach is required. For incoming characteristic C from each incident edge and node-outward Qout, Qout=(P-C)/Z regardless of stored edge orientation. Reservoir sets P. Junction sets sum Qout=0. Prescribed terminal valve outflow q_ext sets sum Qout+q_ext=0, giving P=(sum C/Z−q_ext)/sum (1/Z). This closure is mathematically independent of CFDEI. Initial pressure is uniform and flows must balance at junctions. At t=0, the prescribed event boundary applies using pre-event initial characteristics; a zero-time step is not incorrectly delayed by dt.

- R16-MOC-01: 100 m, rho=1000, a=1000, A=.01, Q=.01 m³/s fast closure. 1 MPa Joukowsky pressure increase. Reservoir arrival=.1s, return=.2s, valve absolute pressure 3 MPa before return then 1 MPa. Exact boundary pressure/flow and no artificial clipping. Two dt refinements.
- R16-MOC-02: same length and a; initial p=100 kPa and Pv=20 kPa, Q change=-.0009 m³/s over .01s. Mathematical pulse 90 kPa, linear reflected minimum 10 kPa (analytic only after invalidation), exact first threshold time .20944444444444446s. Actual reference stops at first sampled pressure below or at Pv+uncertainty, yields the earliest stationwise interpolated bracket crossing, retains diagnostic result and rejects physical load adoption. Three dt refinements. No claim that a one-phase trace represents physical post-crossing flow.
- R16-MOC-03: unequal impedance series. Z1=50 MPa/(m³/s), Z2=100 MPa/(m³/s). Incident pressure step 100 kPa. R=(Z2−Z1)/(Z2+Z1)=+1/3; T=1+R=4/3. Junction pressure step 133333.333 Pa, Q=.001333333 m³/s; upstream reflected pressure positive. Verify arrival .1s, half downstream arrival .14s, reflected upstream half-station by .15s. Check R²+T² Z1/Z2=1. Positive/negative signs from actual probes, not junction result alone.
- R16-MOC-04: unequal parallel-junction. Branch impedances Zb=100e6 and Zc=40e6, effective impedance 28.57142857e6. R=-.27272727, T=.72727273. Junction pressure step 72727.27 Pa, branches signed outward Q=.0007272727/.0018181818; trunk Q=.0025454545. Exact node pressure continuity and flow balance reconstructed directly from each stored edge array. Negative reflected upstream pressure, power balance R²+sum T² Zi/Zbranch=1, exact arrivals and dt refinement tested. Reversed trunk coordinate and reverse edge order changes numerical Q sign only, no physical result change.
- Adverse controls: absent Pv/declared liquid phase, initial saturation, no fractional CFL or silently resampled lengths. Stop on invalid phase pressure. No MOC vapor/uncertainty claim where P data missing.

Limits: deliberately bounded, linear, lossless, prescribed uniform fluid parameters. Does NOT model friction or elevation, varying geometry, vapor bubbles/column separation, pump, check-valve closure law, valve Cv(t), variable reservoir impedance, gas, structural dynamics, or associated actual reaction forces. A pressure step fixed boundary is a synthetic prescribed source; not a physical valve-opening prediction. Terminal flow is an imposed condition, not a vendor valve characteristic. For future production R16 additional pre-approved independent cases are needed: real valve Cv/open/close, slow closure versus independent analytical/MOC oracle, elevation/friction (explicit benchmark), pump rundown, check valve, mass conservation with storage for general grids, pressure/momentum loads at fittings with signed world-space vectors, independently sourced credible plant measurements, uncertainty review, and D4.2 source-authority reconciliation. Qualification of this mathematical reference alone confers no plant or standards authority.

## R17 derivation and gates

- R17-SLUG-01: fully occupied prescribed uniform 90° bend momentum only. Reaction on pipe = rho*A*U²*(ein−eout) with global flow-directed unit vectors. For rho=800, A=.01, speed=4: (+128,−128,0) N, magnitude 181.01933598 N. Opposite reaction on fluid. Straight through =0; rotation about Z transforms vector; reversal of equal-speed transport along the same elbow gives the same geometric force vector, as expected for momentum-turning. Spacing/speed=2.5s, no event dynamics inferred.
- R17-SLUG-02: pressure thrust relative to explicit common external reference: Pin*Ain*ein−Pout*Aout*eout. Synthetic 10/5 kPa gauge and same bore adds (100,−50,0) N to momentum, yielding simplified control-volume wall reaction (228,−178,0) N *only for declared rigid fully occupied steady CV with no gravity/acceleration/friction*. Not a force adoption rule or vibration history. Missing common datum rejected.
- R17-SLUG-03: explicitly prescribed rectangular occupancy intervals, time translated by path/speed. Overlap remains REVIEW_REQUIRED_NO_DOUBLE_COUNT with no generated force/history; no arithmetic addition of same physical fill. Unknown event source/duty/phase/holdup cannot be inferred. Independent oracle covers a simple timing/sign control, not transient multiphase physics. Production R17 still requires validated external multiphase pressure and occupancy histories, changing flow/pressure load vectors and dynamic structural response; no actual force prediction from these controls.

No default damping, DLF, pressure, operating or load assumptions transferred from the reference.
