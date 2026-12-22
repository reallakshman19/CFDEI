# P5 — integrated CFDEI desktop static pilot / release handover

**Scope and authorization:** owner-approved P5 implementation/qualification
only. Exact starting candidate 4b0c8aa6430e381c54a592b85a7e6b7bd33dd4b7
(P4 green [run 50968712912](https://github.com/reallakshman19/CFDEI/actions/runs/50968712912)).
Release branch dot/cfdei-p5-desktop-pilot. The final exact commit/tree,
static asset hashes, build version, rollback hashes and verification run
are sealed at CI runtime in browser-evidence/p5-pilot/pilot-release-receipt.json;
this report does not claim a pass before that exact hosted run succeeds.
Main is pinned to 95bd02b507a274ffb7000c064fa53892f54fc3af.
**Do not merge, deploy, change solver defaults, execute native jobs or
restart Windows without separate owner authorization.** A push to main
automatically runs the public Pages deployment.

Allowed changes: desktop integration/provenance UI, browser qualification
scripts, existing read-only verification workflow, work report/handover.
No changes to scalar/structural solver kernels, EI decisions, backend,
native worker or deployment workflow. The implementation spec and existing
H4/P0–P4 handovers govern scope. Private reference archives remain
outside Git; only public pinned and authored synthetic fixtures are used.

## Model and release boundaries

- FIT: scalar EI support screening and advanced frequency gate remain
  unchanged. UXML supplies a qualified straight span/physical section;
  the separate pipe-span modal Worker uses explicit reviewed operating
  restraints, one plane, material and dry/filled consistent mass.
  Apply verified frequency explicitly; stale model input is removed
  without erasing measured/manual inputs.
- FIP: EI pulsation, quarter-wave and 1D network; not pipe structural
  response. TW: independent EI and mounted thermowell beam/bore/mass
  calculation, not the pipe mode. Shared support graphics remain read-only.
  P5 adds a labelled **last FIT modal observation** within the shared
  support reference. It is session-local and geometry identity/revision/
  source digest checked. Even matching history is not a current FIP/TW
  scenario, does not populate their fields, and does not infer compatibility,
  excitation or response. Stale/unmatched evidence is identified, and
  cancelled/unassessed evidence supplies no frequency.
- AIV, TRANS, CAV/FLASH, SBC retain previous local models; MECH, REC, RS
  reference-only. FLOW2D, DFG2D and ACOUSTIC2D remain explicitly Advanced
  Diagnostics. OpenFOAM DES/LES and preCICE FSI remain connected native
  execution only, not validated here. STL can export an incomplete request
  but is not qualified without connected geometry/region mapping; the UI
  now states this independently of the disconnected launch reason.

## Reproduce the pilot (desktop 1440×900)

Use the release candidate's exact Pages /CFDEI/ path. For review without
publishing, check out the exact candidate branch, then from frontend:

    npm ci
    npm run build:pages
    npm run preview -- --base /CFDEI/ --host 127.0.0.1 --port 4173

Open the localhost URL printed by preview, normally
http://127.0.0.1:4173/CFDEI/. Use a desktop browser profile; this is
developer preview, not a deployed public site or an approved portable
first-load-offline package. Do not open via file://.
Pages first load needs connectivity, wait for offline-ready; normal
cached use thereafter can run without API/internet. Use browser
installation only through the browser's real install UI on the owner's PC.
The automated persistent profile checks installability and actual manifest
start URL offline after browser relaunch; OS taskbar/desktop shortcuts
are not measured. The manifest currently has no extra shortcut actions.

1. **Entry / benchmark.** Work on a case → FIT → Open a benchmark →
   EI08-FIT-SUPPORT-L1 → Load benchmark → Calculate locally.
   Expected classification: stiff. The benchmark comparison must pass.
2. **Real UXML.** Start a case (FIT), load reference, set velocity 5 m/s.
   Import public [WT01_C2.uxml](https://github.com/reallakshman19/3D_Converters/blob/e9a4d6435b65b82a540c14cddf46aeeea669c25e/tests/fixtures/uxml-cii/WT01_C2.uxml).
   Exact SHA-256 1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c.
   Expect 36 components, 69 anchors, 55 ports, 32 segments, 11 support
   records and 12 restraint rows. Inspect plan, elevation, isometric and
   distinct support rows. Select the initial qualified 750.8 mm straight
   span, explicitly adopt the scalar length, then Calculate. Physical
   OD 219.1 mm, wall 8.18 mm, ID 202.74 mm: LOF 0.651490678 and stiff.
   Legacy axes assumption is exposed. Four visual-corner elbows and
   three preexisting outlet receiver blockers remain flagged/excluded;
   no arbitrary geometry solver claim. Save case and geometry separately,
   export case JSON/CSV and original UXML. Original bytes stay exact.
3. **Failure case.** Clear liquid density in that same FIT form and
   Calculate: inline validation, focus on density, no current result.
   Restore saved case, recalculate. The replay includes
   failure-fit-missing-density.json (actual worker error).
4. **FIP.** FIP-record-4 benchmark EI LOF 1.00. New case → 1D acoustic
   network → reference → length 2 m, sound velocity 340 m/s. Quarter-wave
   340/(4×2) = 42.5 Hz. Shared real UXML read-only, no geometry field
   injection. Save, inspect Results & exports and export JSON/CSV; clear
   input then restore/import and recalculate.
5. **Thermowell.** TW-TT-001 benchmark EI LOF 0.29. New case →
   Thermowell beam FEM → reference → tip force −15 N, explicit fixed
   mounting and dry mass from reference. Uniform annulus L 0.2 m,
   OD 0.020 m, bore 0.006 m, E 200 GPa, density 7800 kg/m³: independent
   deflection −2.567274009×10⁻⁵ m and fundamental 369.795688 Hz.
   Verify signed deflection, separate beam result, saved/imported case,
   read-only shared support geometry. No pipe frequency substitution.
6. **Synthetic modal / advanced FIT.** Import replay artifact
   pilot-synthetic-14m.uxml, explicitly labelled authored fixture.
   Straight uniform L 14 m, OD .1683 m, wall .00711 m, two guide records
   at endpoints, velocity 2 m/s, water 1000 kg/m³. Apply length and
   calculate the standard EI result: VERY_HIGH, LOF 1.526116292.
   Open Pipe-span modal solver; E 2e11 Pa, metal density
   7850, filled water 1000, choose explicit +Y transverse plane.
   Select two source guides, pin translation, justify equivalent
   bilateral engagement, check the explicit operating-basis declaration;
   mesh 8/16/32. The wrong +Z direction is an unassessed, disabled run
   (separate failure export). Qualified +Y first frequency expected
   1.791194013 Hz (analytic); actual P4 32-element 1.791194129 Hz.
   Review residual and convergence, normalized shape, and limitations
   before Apply. Calculate after explicit Apply: HIGH, LOF 0.912227074.
   Exports record effective model input separately from retained
   manual/measured input; imported/reopened models require rerun and
   explicit adoption. Geometry/support/mass/material/plane edits invalidate
   model adoption. View-only changes do not. Cancel the optional 64-element
   workload; verify cancellation and retained inputs, not a late result.
7. **Observation.** After verified FIT modal run, open FIP and TW shared
   reference. Same UXML identity/revision may show recorded first FIT
   structural mode, separate from FIP acoustic frequency and TW beam
   frequency. No active model input transfers. Return to FIT to rerun and
   review an operating scenario.
8. **Other routes.** AIV, TRANS, CAV/FLASH, SBC benchmarks and all ten
   screening pages. MECH/REC/RS reference-only, no launch controls.
   Advanced Diagnostics only for 2D and DFG. Native builder: export
   editable FIT/FIP/TW preflight drafts, STL explicitly incomplete without
   connected upload. Compute monitor disconnected empty state and native
   results unavailable. No actual native job launched, no credentials
   or API calls in disconnected qualification.

The integrated replay uses actual browser controls rather than assigning
results through a test API. A separate normal persistent Chromium
profile verifies installability, scope and exact start URL, two browser
process launches, cold cached offline reopening, saved-case recovery
and unrelated storage preservation. No human operator was present;
manual usability/help-needs and owner-PC latency are **not verified**.
The walkthrough marks complex choices where an engineer needs domain
input (explicit restraint engagement, unsupported UXML diagnostics,
mass basis, and source-vs-screening frequency interpretation).
Do not present scripted screenshots as an owner acceptance decision.

## Verification and deliverables

Run from frontend with Node 24, locked dependencies, Playwright Chromium,
CFDEI_DESKTOP_ONLY=1, and CFDEI_UXML_SOURCE pointing to public
3D_Converters pinned commit e9a4d6435b65b82a540c14cddf46aeeea669c25e:

    npm run build:pages
    node --experimental-strip-types scripts/test-ei-mechanism-numerics.mjs
    node --experimental-strip-types scripts/test-uxml-import.mjs
    node --experimental-strip-types scripts/test-support-graphics.mjs
    node --experimental-strip-types scripts/test-pipe-modes.mjs
    node --experimental-strip-types scripts/test-prototype-browser.mjs
    node scripts/verify-offline-desktop.mjs
    node scripts/verify-pages-rollback.mjs 95bd02b507a274ffb7000c064fa53892f54fc3af rollback-pages
    # Against npm run preview: test-uxml-offline.mjs and test-pilot-install-profile.mjs

Hosted workflow also replays P0/P1/P2/P3/P4 browser gates, seven EI
mechanism benchmarks and three edited cases, all 54 numerical fixtures
and nine boundary checks, guided DFG cancellation, legacy/static
browser checks, native-deck generation (21 actual decks, 13 invalid
cases, 16 browser preflight comparisons; mocked connected receipts
separate), offline update and pre-H4 rollback. The P5 pilot adds 11
scripted steps, seven benchmark receipts, 11 local and 10 screening
views, five primary destinations, four native draft exports, independent
FIP/TW analytic comparison, failure receipts, separate structural
observation and a persistent desktop browser profile. See exact run
for actual results, not just expected counts.

### Local pre-CI observation (desktop cloud profile)

The first integrated replay passed 11 steps, all seven mechanism
benchmarks, 11 local views, 10 screening views, five primary destinations,
four native drafts (three qualified preflight drafts, one explicitly
incomplete STL draft), 25 JSON/CSV exports, zero API requests and zero
page errors. The screening batch assessed 25 frozen cases and reported
one unassessed. The subsequent candidate test also includes actual modal
cancellation and verifies no automatic adoption when returning to FIT.
The earlier P4 gate already exercised worker cancellation, BC invalidation
and import/reload safeguards. Actual final hosted counts come from the
sealed P5 receipt, not this first replay.

| Independent check | Expected | Local observed |
| --- | ---: | ---: |
| Actual UXML FIT LOF (stiff) | 0.651490678 | 0.651490678 |
| Edited FIP quarter wave (Hz) | 42.5 | 42.5 |
| Edited TW tip deflection (m) | -0.0000256727400894 | -0.0000256727400896 |
| Edited TW first dry mode (Hz) | 369.7956877 | 369.7957361 |
| Synthetic filled pipe first mode (Hz) | 1.791194013 | 1.791194129 |
| Synthetic FIT standard/applied LOF | 1.526116292 / 0.912227074 | 1.526116292 / 0.912227074 |

Current local results indicate scripted replay is usable without
network or operator intervention beyond explicit domain decisions.
32-element initial integrated run took 447 ms from click to completed
(148.5 ms worker); not an owner-PC timing. In the independent persistent
Chromium profile there were zero installability errors and two successful
browser launches; the saved velocity 4.2 m/s, unrelated storage and
offline FIT LOF 3.6357777 survived. This is not OS shortcut or human pilot
verification. Existing large-bundle warning remains; no solver/runtime
swap or optimization is undertaken.

Artifacts from the exact green Pages verification run:

- **cfdei-local-engineering-replay:** P0–P5 evidence, screenshots,
  p5-pilot/walkthrough.md, pilot-replay.json, reproducible success/failure
  case JSON/CSV, authored synthetic UXML, modal receipt, persistent
  profile and sealed candidate/rollback receipt with exact commit/build
  version and SHA-256 manifest.
- **cfdei-pages-static:** tested candidate Pages files (no deployment).
- **cfdei-pages-rollback-pre-h4:** old full static build **plus** the
  retirement Worker; distinct from candidate. A Git revert alone does
  not safely retire an existing scoped service worker. Use the documented
  H4 rollback process only on separate owner approval. Keep rollback
  Worker at same scoped URL, advise returning profile close/reopen,
  do not clear all browser storage.

Release requires fresh verification of unchanged main SHA, diff scope
(no backend/deploy workflow/default changes), exact successful run and
artifact receipt. Explicit owner approval for **both merge and public
Pages deployment effect** is required; P5 approval is not that approval.
P6 portable loopback, profiling or mesh-only/connected native adaptation
is conditional and not part of this pilot.
