# P3 — source-grounded support graphics and restraint review

**Base:** P2 candidate `84633accc94d3d9a5ba11b77a824d22fcbb3f263`.
**Scope:** desktop static browser; no new numerical solver, solver-default change,
backend modification, mobile qualification, native run or deployment.

## Source and separation

The supplied graphic mapping protocol kit was checked against SHA-256
`fd9d4126ab19292f46b6808827daf2ee55d395b8a1b9d941fd37927da988f28e`.
The current coordinate policy, adapter basis and architecture protocol take
precedence over older examples (Y-up and unclamped spacing). The TypeScript
implementation is independent; no kit files or private archives are committed.
Real UXML qualification uses the public 3D_Converters receiver at
`e9a4d6435b65b82a540c14cddf46aeeea669c25e`,
`tests/fixtures/uxml-cii/WT01_C2.uxml`, SHA-256
`1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c`.

* The source adapter retains primary and additional restraint rows independently.
  Exactly one accepted, certain host with physical OD and straight tangent is
  required. No nearest-neighbour, nominal size or global-axis fallback.
* Source reaction sign is explicit; blocked motion is the opposite for a
  qualified one-way direction. Unknown or unsigned records are warnings.
* Global Z is world up. Engineering near-vertical classification (within 1°)
  is separate from the visual vertical cutoff (absolute dot product > 0.92).
* Gap/stiffness preserve absent, null, zero, sentinel, explicit units and
  conflicting/uninterpretable values; spring rate is a distinct source field.
  Additional rows do not inherit primary quantities.
* REST, HOLDDOWN, GUIDE, ANCHOR, axial/limit stops, signed axes, bilateral axes,
  spring can/hanger and unresolved records compile into independent graphic
  primitives. Radial contact uses OD/2 plus physical gap; axial contact omits
  OD/2. Opposed axial display separation is 10× gap clamped to 0.25–2 OD, with
  post-contact lane displacement (at least 2/3 OD). Physical and display
  positions remain separate; unavailable physical clearance has no physical tip.
  End-on projection and view zoom never change the source geometry. Generic
  spring mounting uses a can display convention with an explicit warning.

## Desktop workflow

FIT Geometry and Supports has linked selection and source row inspection,
plan/elevation/isometric SVG and display controls. Other local engineering
mechanisms share the read-only draft reference, not active restraints.
An explicit source-grounded engineering review checks unique host, current
revision, selected orthogonal motion direction, stated quantity admissibility,
equivalent bilateral engagement and justification. Source springs cannot become
fixed constraints; zero rate means free. An exported review is a versioned
record, not an active P4 boundary condition. Nonlinear contact/friction,
preload, thermal engagement, gaps and graphical lane offsets are not solved.
Editing draft physical gap/stiffness invalidates prior review and applied FIT
geometry binding; a changed decision fingerprint suppresses the review receipt in the same render, before effect cleanup. View-only controls don't. Original UXML remains byte exact.
No engineering assumptions are inferred from glyphs.

## Qualification gate

* Pure graphics/engineering tests: nine groups (frames, support families,
  projection, contact and lane geometry, sign, units and record scope,
  ambiguity, out-of-plane, zero stiffness and stale-revision guards).
* Desktop static browser: pinned real fixture (11 supports, 12 rows);
  linked select, independent explicit source review, view-only preservation,
  quantity override invalidation, FIP/TW shared reference, save/restore exact
  bytes, explicit inch gap/ambiguous host, and separately labelled synthetic
  SVG gallery. API requests blocked.
* The hosted Pages verification workflow runs P3 together with the existing
  P0/P1/P2, numerical, mechanism, native-deck-preflight, legacy, offline/update
  and rollback tests. Review actual workflow conclusion and replay artifacts
  before accepting the candidate; deployment remains separately authorized.

P4 must separately implement and validate the straight pipe-span modal solver,
with explicit operating scenario, selected transverse restraints and mass.
