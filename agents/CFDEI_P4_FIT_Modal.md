# P4 — bounded FIT pipe-span modal solver

Base: `bcfc7c2a614c4b6eada187b64381a1c336a6d624` (verified P3).
Owner-approved P4 only. Desktop static browser; no mobile qualification,
native execution, solver-default change, main merge or deployment.

## Contract and numerical method

`frontend/src/engineering/modal/pipeModes.ts` is an independent,
uniform circular Euler–Bernoulli beam in one selected transverse bending
direction. The solver assembles the standard cubic Hermite two-node beam
stiffness and consistent distributed mass; translation and rotation are
the two nodal DOFs. Coordinates are x/L, and the second DOF is L times
physical rotation. K is factored by EI/L³, M by total mass per length × L.
Section area and second moment use the physical OD and wall; dry mass is
metal density × annulus area, filled adds fluid density × physical bore
area. Conversion from the selected FIT SI/US geometry and canonical UXML
mm is explicit; the solver works in SI. No density or restraint defaults.

The symmetric generalized problem Kq = λMq is transformed with a
Cholesky factor K=LLᵀ into L⁻¹ M L⁻ᵀ. A bounded cyclic symmetric Jacobi
diagonalization selects the largest reciprocal eigenvalue; back-transform
and Rayleigh quotient verify the first positive bending eigenvalue.
The dimensional frequency is sqrt(λ EI/(m′ L⁴))/(2π). Free-DOF
normalized residual ||Kq−λMq||/(||Kq||+|λ| ||Mq||) must be ≤1e-6
at **every** level. The reciprocal eigenvalue and Rayleigh quotient must
agree within 1e-6. A maximum 60 symmetric sweeps is allowed, no unchecked
frequency is returned. Mesh includes every support station, begins with
8 elements allocated over station intervals, and bisects 8→16→32
(optionally 64). Maximum successive relative frequency change ≤1%.
Mode shape is normalized by maximum absolute transverse displacement,
not physical response amplitude.

A pin constrains translation, a clamp translation and rotation, a
bilateral spring adds explicit nonnegative N/m at its node; zero is free.
Rigid translation/rotation rank is checked before factorization, and
coincident/near-coincident stations, invalid physical dimensions,
unqualified axes, insufficient/ambiguous restraints, excessive spring
stiffness, nonpositive/singular matrices, convergence/residual failures
and out-of-envelope quantities are unassessed. Up to nine restraint rows,
eight station intervals; station separation ≥1e-4 L. Limits are numerical
prototype bounds, not standards/design limits. Short/thick spans (L/OD
<10) warn of omitted shear/3D effects. This does not solve curved or
branch topology, axial stress/load, pressure-induced effects, contact,
friction, spring preload, nonlinear engagement, damping, excitation,
amplitude, coupled fluid response or code compliance.

## Source, user choices and worker

The case owns a typed `ModalScenario` and `ModalReceipt` distinct from
scalar EI results. Manual geometry uses explicit tangent and transverse
direction. Geometry-backed scenarios require a current selected P2
straight span and exact source identity/revision/section. Eligible P3
rows are reviewed independently by `reviewEngineeringChoice` against
current host, station and plane; no glyph is a boundary condition.
Imported review data includes original row, source digest, equivalent
condition, stiffness, basis and selected direction. Manual supports are
explicitly declared independent assumptions. An edited scenario requires
fresh operating-equivalence confirmation. A separate browser worker
reports queued/running/progress/completed/unassessed/cancelled, with
unique run ID, exact scenario and revision, solve time, convergence,
residual and warnings. Terminating the worker releases the existing
offline update busy gate and discards late replies. No API or native
requests. Pages precache includes the second compiled modal worker.

**Apply frequency to FIT** is a separate confirmed action. The effective
FIT inputs use the selected current modal Hz instead of, but without
changing, the retained manual/measured Hz/rpm fields. Existing `fit.ts`
correlation and eligibility gate are unchanged (flexible support,
standard LOF ≥1, 1 < fn ≤3 Hz). A changed geometry/section/span or
restraint/plane/mass/material decision removes adoption immediately;
recalculate with retained manual frequency or run and adopt a new
scenario. View controls and physical SI/US conversion do not invalidate
current evidence. Results & exports retains modal basis, and JSON/CSV
record effective inputs, complete receipt/scenario and manual inputs.
Canonical case digest includes scenario/solver/effective inputs only
when adopted. Saved/imported forms retain editable fields; imported or
reload evidence is **not** automatically trusted/adopted. Re-run and
explicitly adopt. Case result navigation within the mounted workbench
retains current evidence. Other mechanisms remain on existing models.

## Qualification

Independent analytic formula f₁=β²/(2πL²) sqrt(EI/m′), 4 m, OD 0.100 m,
wall 0.005 m, E 200 GPa, steel 7850 kg/m³. Dry pinned β=π and
clamped-free β=1.875104068711961; filled water 1000 kg/m³.
Local 32-element first frequencies:
* dry pinned–pinned 16.66707493 Hz;
* dry clamped–free 5.93759225 Hz (both orientations);
* filled pinned–pinned 13.41731226 Hz.
8→16→32 dry pinned 16.66734791, 16.66709104, 16.66707493 Hz;
all within 1% of analytic at 16, and <1% change from 8→16.
Maximum residual among those checked: 9.84e-11. Zero spring matches
cantilever, stiff spring approximates pin, interior non-grid station is
present at every level. Tests cover 64 cap, rigid/co-transformed
directions, material/mass and station negatives, source/plane ambiguity,
stale review and SI/US. Six pure groups.

14 m synthetic filled FIT geometry (OD 168.3 mm, wall 7.11 mm, same
material/water, velocity 2 m/s, reviewed guides at endpoints):
analytic 1.791194013 Hz; 32-element 1.791194129 Hz, residual 1.57e-11.
Existing FIT standard LOF 1.526116292 VERY_HIGH; explicit modal adoption
governing LOF 0.912227074 HIGH. Measured 4.2 Hz is retained, never
deleted by adopt or invalidate. Desktop browser test checks actual
worker/cancel, source review and wrong-plane refusal, view and unit
invariance, export and result navigation, geometry/BC invalidation,
import/reload non-adoption and a manual dry case.
Real pinned UXML WT01_C2 anchor N3 on a 2.5 m vertical straight:
hypothetical isolated dry clamp-free assumption, **not whole-plant
boundary qualification**; first frequency 25.78019642 Hz versus
independent 25.78019620 Hz. First local desktop replay measured
394 ms wall, 150 ms solver, 5.9 ms interactive cancel feedback
(64-element workload, actual worker-start observation). These are cloud
workstation observations, not trial owner's PC guarantees. CI must
verify exact final candidate; online-to-offline modal worker replay is
added to the existing UXML cache test. Keep prior P0-P3 and all
mechanism/native-deck/offline/rollback gates intact. Existing large
bundle warning remains; no runtime swap.

Commands (frontend): `npm run build:pages`, `node --experimental-strip-types scripts/test-pipe-modes.mjs`,
`node --experimental-strip-types scripts/test-pipe-modes-browser.mjs`,
existing `scripts/test-uxml-offline.mjs` against Pages preview with
service workers enabled; workflow `.github/workflows/pages-build.yml`
records full results and browser artifacts.
