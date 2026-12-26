# G0 desktop authoring integration qualification

Pinned UI/geometry baseline: PR31 `d33626aff5a2fbd4fa5eff1e3f063e2fdee6d0d6`.
Prior audit baseline: PR30 `ff5525bdf4c65229c74a3ef9c9f59419da6ea610`.
No changes to vibration solver equations, default engineering thresholds, deploy workflow or main/rollback pins.

The prior ten independent audit replay vectors and their frozen observations are kept in `frontend/audit-falsifiers.mjs` and `tests/fixtures/g0/`; the replay requires exact equality to the archived output. A successful baseline replay is **not** a pass for the known engineering defects. The 21 independently generated reference seeds are proposed inputs for R01 onward, not approval of current solver physics.

G0 checks:
* Catalogue: 9,125 unique rows, exact 14 family inventories and positive source-field provenance; source hashing with an authorized `CFDEI_PST_NORMALIZED` directory. Independent mapping review remains held.
* Independent visual-corner 90° elbow: 500 mm tangent cutbacks, 785.398163 mm arc, 707.106781 mm chord; shared acoustic path uses the arc. CP support remains unresolved in structural review, and acoustic preview explicitly warns.
* Fix issue ownership in isolated groups: only remove issues with explicit and completely foreign owners; retain ambiguous, unrepresented and cross-group issues. Keep excluded node/component IDs and issue messages as derived scope provenance; original topology stays unchanged.
* Pin the legacy geometry catalogue row at PR30; reject a changed row locator or dimensions.
* Real SKETCH: use `CFDEI_SKETCH_SOURCE` and `CFDEI_SKETCH_SHA256`. Unavailable = HELD; explicitly supplied wrong path/hash = FAIL. No real fixture is copied into this repository.
* WT01 pinned fixture source `3D_Converters@e9a4d6435b65b82a540c14cddf46aeeea669c25e`, exact WT01 SHA256 `1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c`.
* Full inherited Pages desktop checks remain separate; this G0 work never seals a pilot release. Desktop browser-only workflows; no mobile scope.

Run from frontend (Node 24), with a fully built/served Pages bundle, Playwright, and the pinned public UXML fixture:
```
node --experimental-strip-types scripts/test-g0-independent.mjs
node scripts/run-g0-qualification.mjs
node scripts/run-g0-qualification.mjs --require-complete
```
Public suites may pass while the complete G0 gate is held. The final command fails when any public suite fails or any required fixture/review remains held. The receipt identifies the exact checkout, worker hashes, logs, and unresolved engineering findings. CI runs both the existing inherited-stage workflow and the independent G0 workflow; do not interpret a passing subset as full qualification.

The separate stdlib Python G0-07 control reconstructs all 2,040 source anchors, support stations, topology and nominal pipe/declared tee mass directly from the synthetic XML; no operating or installed support mass is inferred. Complete independent G0-05 operating-state/nozzle boundary review, catalogue source reconciliation and real SKETCH checks are deliberately held until applicable authorized evidence and independent review are supplied. Do not relax these criteria to match the candidate. Proceed to R01 only after a bounded development baseline is explicitly accepted. Engineering release is withheld until the P0 remediation gate and subsequent appropriate validation.
