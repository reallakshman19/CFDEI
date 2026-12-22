# P1 — desktop case-first shell and all-tab routes

Authorized base: `7263890616a92db23fd8b1d8d57e4bee3f7c092c`, clean checkout on `dot/cfdei-p1-desktop`. Verification is desktop at 1440 × 900. No changes to the numerical kernels, benchmark fixtures, default solver choice or native request data. No backend, deploy, native execution, mobile implementation, P2 UXML parser, P3 support mapping or P4 pipe modal implementation.

## Delivered UI

- Work on a case is the default even if a backend is configured. FIT, FIP and thermowell lead the synchronized case-family selector and tabs. Keyboard navigation, explicit current-page state, and reference-only MECH/REC/RS are retained. The advanced view retains all existing methods, including 2D flow, DFG and 2D acoustic diagnostics; none are presented as plant CFD/structural modes.
- Case entry and Calculate are visible without scrolling through the full form. The action/status/error row sticks while editing; field-specific validation links to and focuses the affected control. A scalar FIT geometry preview shows entered OD/wall/span and explicitly supplies no physical restraint or modal qualification. UXML and pipe modes remain visibly unavailable pending authorized packages.
- Local results are reachable from inputs or the Results route; returning preserves the active case. Source labels, method, case identity, current/stale state and available JSON/CSV/mesh exports are explicit. Local case receipt gains optional input_origin metadata (JSON and CSV) without altering canonical input digest or schema; legacy records remain readable.
- Screening leads with frozen browser reference batch and assessed/unassessed counts plus decision and basis. Its case table expands on run; ten screening views are separately expandable, connected CSV/XLSX uses a real file control, and a row opens the correct family with its original inputs and benchmark source.
- Native builder has explicit family, preflight, request export, readiness reasons, separate connected legacy XML, and a link to FIT geometry. It explicitly identifies synthetic fixtures versus native worker execution. STL remains connected. Existing fields and request parity preserved.
- Compute monitor has selectable job, accessible progress, last received update, cancel request and terminal state, empty-state routes to workbench/settings. Results separates local calculation from native packages; native package actions require current completed report and connected backend. A mismatched reported job ID is rejected. Native mock fixture qualification is not live execution.
- API and offline controls have compact status and expandable details. Offline install/update logic is unchanged.

## Reproducible verification

Node 24, locked npm install plus Playwright; use `CFDEI_DESKTOP_ONLY=1`. From frontend:

```sh
npm run build:pages
node --experimental-strip-types scripts/test-p1-desktop.mjs
node --experimental-strip-types scripts/test-p0-desktop.mjs
node --experimental-strip-types scripts/test-ei-mechanism-numerics.mjs
node scripts/test-ei-mechanism-browser.mjs
node --experimental-strip-types scripts/test-guided-dfg-browser.mjs
node --experimental-strip-types scripts/test-native-preflight-browser.mjs
node --experimental-strip-types scripts/test-native-preflight.mjs
node scripts/verify-offline-desktop.mjs
node scripts/verify-pages-rollback.mjs 95bd02b507a274ffb7000c064fa53892f54fc3af
```

P1 local evidence: benchmark/start/import at y≈294/294/286; Calculate at y≈550 in edited FIT case from top of page (previous audit y≈1565). Keyboard-only family selection, action and validation focus; invalid density rejected, corrected reference inputs at velocity 5 m/s give governing LOF 5.1527461 on display, matching P0. Return from results preserves inputs; changing velocity removes current result and disables result CSV until recalculation. All five primary routes, ordered seven families, ten expandable screening views, three diagnostic methods restricted to Advanced, and three reference-only views tested. Mock telemetry exercised QUEUED, RUNNING, CANCEL_REQUESTED, CANCELLED, FAILED, COMPLETED. Seven fixture download formats checked against the selected job ID; mismatched report rejected. Zero disconnected API requests. Screenshots recorded as test evidence (inspection deliberately blocks service workers; offline setup message in screenshots reflects that configuration).

P0 tests, 54 numerical fixtures + 9 boundaries, seven mechanism browser runs and three edited-case journeys passed locally. The branch workflow also replays legacy numeric and browser checks, 21 generated decks, 13 invalid inputs, preflight browser comparison, actual offline update/rollback, and static screening batch. The exact hosted run is the candidate gate. No Windows or engineer-operated pilot, no live native run, no merge or deployment. P2 requires separate approval; schema and graphics archives and pinned UXML supplied and hash-verified outside repository.

## Offline-status verification follow-up

The cloud-packaged Chromium sometimes acknowledges the activation request while the old controller remains active and the new service worker stays waiting. The same local timeout was reproduced on the P0 parent. The status now says activation was requested, not applied, until the browser verifies the new controller. The existing explicit Apply action can be retried; no automatic reload, broadened cache permission, or override of the sibling-tab/worker guard. The test permits a bounded explicit retry only while the old build remains confirmed and the new worker is genuinely waiting with a recognized guard or acknowledgement. The first hosted replay of the P1 candidate passed the offline update journey. Exact follow-up replay is required.
