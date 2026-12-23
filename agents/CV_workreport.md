# CFDEI CV-01–CV-10 — shared canvas and static engineering validation
Owner authorization: 2026-12-23 21:06 Muscat. Base `41b8d4fbefa242373716733d18109d87d073c6e1`. Draft only; no merge, deploy, release or solver-default change authorized. The 3D_Converters reference patterns are topology, explicit network mutations, canvas projection and layout/result/readiness projections; do not substitute another solver's numerical authority.

## Queue
- [x] CV-01 — case/run custody, stale-result separation and clean native transfer; method classification/benchmark validation record foundation.
- [ ] CV-02 — shared canvas and contextual inspection contract. Preserve layout/physics separation, exact field mapping and existing graph editing.
- [ ] CV-03 — FIT route, support and modal workspace.
- [ ] CV-04 — FIP and acoustic network.
- [ ] CV-05 — AIV source-to-assessment graph.
- [ ] CV-06 — TW and SBC.
- [ ] CV-07 — TRANS and CAV/FLASH.
- [ ] CV-08 — MECH/REC/RS prototype; explicit reference-only until solver and benchmark exist.
- [ ] CV-09 — diagnostics, register, results and native handoff.
- [ ] CV-10 — integrated desktop, offline and independent engineering acceptance.

## Required evidence for each phase
Identify actual method (empirical/analytical/FEA/FVM/LBM/measured/native), implementation revision, assumptions and scope. Provide loadable references with source basis, immutable input, expected quantity/units, actual worker output, signed error and tolerance, case/run/input digest, status and warnings. Record discrepancies and unknowns; no manufactured LOF, no assumed equivalence of 2D diagnostics to 3D CFD/FSI. Actual browser output, independent expectations and source custody; no qualified plant claim. No silent solver defaults. Preserve the current draft on recoverable problems.

## CV-01 — verified development checkpoint
**Root causes.** Exported scalar CSV already had case ID, but did not include immutable run identity and canonical input digest. Reconciliation attached old result and source hashes to new draft input. Connected screening transfer filled a subset of state setters, allowing prior builder geometry, mesh, run mode and material fields to bleed into the next line's request.

**Changes.** Scalar JSON and CSV pair by case/run/input SHA; separate explicit validation-record JSON from loaded reference and actual Worker result. Classify all 14 existing scalar/diagnostic methods by actual kernel, not a generic numerical model label. Current/historical result state and raw input/source separate from edited draft; bound prior receipt is not recalculated or relabelled. Native transfer resets previously retained values to existing example draft values and labels mapped/unmapped fields; request-specific review required for launch/runnable bundle, raw draft export retained and separate transfer evidence available. Numerical kernels unchanged.

**Actual checks:** production Pages build, legacy native Node regression 55/55, inventory numerical 9/9, benchmark catalogue and new CV01 numerical controls passed. Headless Chromium 158: 13 actual browser-local loadable references across 13 methods (all seven active screening families and six additional analytical/FEA/FVM methods), 43 comparison entries incl published-display diagnostics and explicit nulls, 46 downloads; no page errors. 13 reference records reproduced within declared scope, not a plant or standard qualification. Distinct cases of equal input retain equal SHA but distinct case/run IDs. Edited FIT draft velocity 35 m/s stays separate from historical raw receipt; stale result numeric delta guard retained. Synthetic mocked-screening transfer only: actual browser exports for LINE-B fresh vs after LINE-A edits were identical and required review. No native job launched. DFG full reference deferred to CV-09, not claimed. Actual Windows human trial not verified. [Consolidated record](../frontend/qualification/cv01/validation-record.json).

Reproduce: `cd frontend && npm ci && npm run build:pages`; `node --experimental-strip-types scripts/test-cv01-custody-numerics.mjs`; start Vite preview with base /CFDEI/ then `CFDEI_TEST_URL=http://127.0.0.1:4173/CFDEI/ node scripts/test-cv01-custody-browser.mjs` after installing Playwright and Chromium. Browser download source was unavailable; used Chromium 158 installed from the npm-distributed @sparticuz/chromium package as an external test executable, no production dependency.
