# P0 — desktop draft, unit switch and DFG provenance

Authorized source: `af1285f6e483bbec764b3440573b89956efe6ac1` (clean checkout). Pre-H4 rollback baseline `95bd02b507a274ffb7000c064fa53892f54fc3af`. Branch `dot/cfdei-p0-desktop`. Allowed scope: LocalEngineeringWorkbench, FIT input conversion, project CSV, P0 desktop tests and the existing Pages verification workflow. No backend, solver-default, deploy, native execution, or mobile changes; no P1–P6 implementation.

## Changes and evidence

- Start a case opens a temporary workspace; no autosave overwrites an existing draft. Restore previous draft is explicit. Save prompts to replace an existing case, with Keep editing as the safe alternative. Existing legacy method and case storage keys are unchanged. Normal editing of existing drafts still autosaves. Temporary edits are intentionally not retained after leaving before Save; export is available. 
- DFG preview intent survives ordinary input edits, cancellation, JSON round trips, CSV, and reload. Reference preset/benchmark explicitly resets mode. A prior completed result shown after reload is recorded history, not a fresh result. Edited inputs invalidate prior calculation/fixture verdicts; the UI does not imply that a reference-mode manual run is an exact fixture.
- FIT conversion shares the pre-existing US-to-SI factors without changing calculation logic. All known dimensions, velocities, densities, viscosities and phase flows are converted; blanks, frequencies, source and uninterpreted fields are retained. Invalid or unrepresentable conversion fails atomically with field reason. Existing US-flagged file meaning is unchanged.
- Case JSON schema and input digest format unchanged. CSV gains a DFG case run_mode row; snapshot adds optional historical receipt/source.

## Repeatable acceptance

From frontend, Node 24, locked npm install, Playwright Chromium (1440×900, API blocked); production build warning remains pre-existing:

```sh
npm run build:pages
node --experimental-strip-types scripts/test-p0-desktop.mjs
node --experimental-strip-types scripts/test-ei-mechanism-numerics.mjs
CFDEI_DESKTOP_ONLY=1 node scripts/test-ei-mechanism-browser.mjs
node --experimental-strip-types scripts/test-guided-dfg-browser.mjs
node --experimental-strip-types scripts/test-native-preflight-browser.mjs
node --experimental-strip-types scripts/test-native-preflight.mjs
node scripts/verify-offline-desktop.mjs
node scripts/verify-pages-rollback.mjs 95bd02b507a274ffb7000c064fa53892f54fc3af
```

P0 test: eight grouped checks passed on cloud Chromium. FIT velocity 4.2 survives navigation and abandoned Start; deliberate save of velocity 5/source audit survives reload. SI→US→SI invariant governing LOF 5.152746149865874, same decision. Failure: invalid OD `oops` rejects conversion and retains prior SI flag and metadata; invalid JSON import leaves case unchanged. DFG preview with .012 s sample interval was 120 steps, requested .3585 s, labelled preview in receipt, JSON and CSV. Cancel/reload retains run intent; explicit reference reload changes it.

Other local replay: 54 numerical fixtures + 9 boundary checks, seven desktop mechanism calculations, three edited-case round trips, guided DFG cancellation/tab/reload, 16 preflight browser comparisons, 21 generated deck checks and 13 invalid inputs (Python pinned Jinja2/NumPy/Pydantic/settings, no OpenFOAM), and rollback (returning browser restored old shell; saved draft and unrelated cache intact). Legacy IR/follow-on numeric and catalogue checks passed. Initial local offline update replay timed out after closing the sibling tab; repeat on the final candidate and hosted checks are required before declaring release readiness.

Hosted workflow also runs legacy browser journeys and local offline/rollback on its exact branch commit. The original reference ZIPs and UXML attachment are reserved for authorized P2/P3; not included in the branch. No Windows or engineer-operated acceptance and no live native job. Hold Pages release pending exact candidate checks and separate owner approval. 

## Verification follow-up

The first hosted run (50952153545) passed the new P0 checks, 54+9 numerical checks, seven mechanism browser journeys, guided DFG and 21 generated-deck checks, but timed out waiting for a native draft download after repeated exports in one browser profile. Native product code is unchanged. The preflight test now isolates independent family journeys into separate profiles, retaining all 16 download/preview comparisons, invalid cases and receipt checks.

The offline activation timeout was also reproduced on unchanged parent af1285f in the cloud Chromium version, so it is not unique to P0. A diagnostic replay of P0 passed with all checks and no retry. The test now permits a bounded retry only for the explicit "other tabs" guard after its sibling has closed; it does not relax the worker integrity, readiness, draft, network or rollback assertions. A fresh hosted replay is required.
