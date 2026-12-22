# CFDEI H1–H2 desktop pilot checkpoint

Base: `5e2eaab8bfa755cc36f36d6e66a35fee0644de82` (the user's clean `ir02/static-mechanism-benchmarks` tracking ref). Acceptance is desktop only.

## Implemented and checked

- H1: Guided benchmark, fresh-case and JSON-import entry; grouped inputs and field-level feedback; method/execution basis and important results with units; explicit recomputation after editing, restoring or importing. FIT, FIP, TW, AIV, TRANS, CAV/FLASH and SBC ran with the API blocked at 1440 px. MECH, REC and RS remain reference-only.
- FIT, FIP and TW edited cases passed save/restore, JSON import/recompute, and CSV export. The desktop replay also checked keyboard navigation and frozen FIT support.
- H2: Shared DFG grid/time-step planning; explicit short preview and reference runs; measured Worker steps, elapsed dispatch/solve/render phases, and cancellation on edit, switch, or reload. A restored file's historical receipt is not presented as a fresh solve.
- The DFG browser replay passed a 120-step preview and a separate 120-step reference case. One sample on the cloud runner measured 15.1 ms dispatch, 422.8 ms solve, 74.0 ms to a render frame, and 34.4 ms from the test's cancel action to the cancelled state. These are single-run observations, not Windows timings or targets.
- Existing desktop regressions: local engineering 18/18, benchmark browser 9/9, follow-on browser 6/6, static-first browser 8/8. The cancellation regression uses the valid upper step limit rather than an input that is immediately rejected.
- EI numerical checks: 54 fixtures and 9 boundary checks. Benchmark catalogue: 36/36. Follow-on numerical regression: 14/14. Pages build passed with the existing large-bundle warning.

## Open acceptance items

- Engineer-operated desktop walkthrough: FIT, FIP and TW from the entry screen. Record whether the engineer can identify the execution basis, locate the controlling result and export/reopen without help.
- Trial Windows-host timings: repeat short DFG progress and cancel there; record the host, build, profile, dispatch, solve, render and observed cancel latency.
- H3 geometry and mesh preflight is a separate package. The existing long DFG evidence and qualification limits still apply; no new multi-hour refinement, native run, restart, merge or deployment was performed.

## Desktop replay

From `frontend/` with Node 24 and Playwright Chromium installed:

```sh
npm run build:pages
node --experimental-strip-types scripts/test-ei-mechanism-numerics.mjs
node --experimental-strip-types scripts/test-benchmark-catalogue.mjs
node --experimental-strip-types scripts/test-followon-numerics.mjs
CFDEI_DESKTOP_ONLY=1 node scripts/test-ei-mechanism-browser.mjs
node scripts/test-guided-dfg-browser.mjs
```
