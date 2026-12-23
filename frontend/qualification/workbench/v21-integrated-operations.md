# V21 desktop operations and engineering custody

## Scope

This qualification targets the owner's static desktop workbench goal: fewer avoidable operations, direct SVG interaction and source-backed engineering data. It does not qualify plant use, native CFD/FSI, new AIV fatigue methods or solver defaults. Browser-only, 1440×900; mobile is out of scope.

The prior V20 CAV and diagnostics accepted candidate is `1e35823937514ca6f5f4fe21bc31fc3b6fbe5c3b` ([CI 51273598856](https://github.com/reallakshman19/CFDEI/actions/runs/51273598856)). All six compiled worker files and current rollback retirement worker are retained. The actual V21 build has 60 files, 12,930,421 bytes; the scratch build matches each exactly, and initial JS is 476,503 bytes. This is a local result, not a hosted candidate seal.

## Changes

* FIP: optional individual reach confirmation in the existing shared-gas preview. Review boxes begin unchecked, with all retained reach role, length, ID, mesh and section-source information. The explicit selected reviews are validated atomically; stale/invalid/duplicate/unselected reviews fail closed. Existing Apply shared gas resets reviews as before; the operating case still needs review. Exact same physical request and Worker result as individual review.
* SBC, Transient, Thermowell: the new explicit source/rights/applicability acknowledgment can open the existing non-mutating catalog preview in one action. Separate adoption remains necessary, cancels retain prior results, and the original two-action route remains. Thermowell field source title, edition, original value/unit, locator, derivation and rights are visible before acknowledgment. No imported plant geometry, material, valve factor or support assumption is inferred.

## Comparative protocol

Baseline local git `bbe4bc2c28398cf00a3e59ec24e0f0cf5a997eae`, tree `852fea9ecf4a4d867d95b28b1dcc3fba1c8bbec1`, before the V13 onward enhancements; build with the same pinned desktop static configuration. Compare the selected V21 candidate's exact build. Three alternating paired browser repetitions per task, same declared physical request and result. Only known equivalent physical scope is compared; new flare network, continuous FIT spans and slug candidate are new capability, not invented baseline steps. The catalogs are synthetic test data, not qualified plant or standard table data.

Count deliberate semantic actions, manual field entry and trusted pointer clicks separately. Record actual trusted DOM key/input/change/scroll events. Leave fixture-load/setup out of both measured paths; report one-time catalog import/select setup separately (five actions). Both CAV paths include two exports; other downloads are outside the operation measurement. Exact physical request/results are checked, excluding explicit source-context-only labels where a baseline representation did not exist. Machine elapsed time depends on environment and is not an engineer's operation time. No claim that the measured tasks represent all plant workflows.

The 10 matched tasks are FIP three-reach gas, CAV two-device context (individual pressure and vapor-pressure review), two-reach transient section, SBC Type 1 branch section, SBC Type 4 grouped multi-reach sections, thermowell parent context, and four diagnostic geometry edits (FIT_SUPPORT, FLOW2D, DFG2D, ACOUSTIC2D). New capability and independent qualification remain separate.

## User acceptance (not verified)

An engineer on the actual Windows workstation should repeat representative tasks from a blank or declared example (record both first-time catalog setup and warm catalog use), using mouse and keyboard naturally without a scripted click path. Record total clicks/actions, manual fields, wrong selections/recovery, result and actual elapsed time. Repeat at native 100/125/150% zoom; confirm visible target, menu and focus, no clipped labels, readable required review and preview/adoption, and offline startup. Export each result/source context, compare physical request and result to the declared fixture, and flag any mistaken interpretation of screening vs qualification. Inspect FIT 150% wrap and SBC 125% below-fold adoption specifically. Automated test times and operation counts must not be substituted for this trial.

The qualified live catalog, actual flare fatigue LOF, SBC source qualification, human acceptance, independently integrated main branch and native execution are not closed by V21. No merge, release or Pages deployment is authorized by these results.

## Local qualification results — 23 Dec 2026, 11:51 Muscat

All 60 matched task runs (10 tasks × three paired repetitions) completed. Each task has exact normalized physical request/result parity for all six repetitions. See `v21-operation-evidence.json` for per-run trusted event counts, exact physical hash, raw evidence file checksums and reproducibility scope.

| Task | Semantic operations baseline → V21 | Manual fields | Trusted pointer clicks |
| --- | ---: | ---: | ---: |
| FIP shared gas | 23 → 11 | 9 → 3 | 11 → 8 |
| Cavitation two devices | 24 → 19 | 8 → 5 | 14 → 12 |
| Transient group section | 16 → 8 | 8 → 1 | 6 → 6 |
| SBC Type 1 | 8 → 8 | 3 → 1 | 4 → 6 |
| SBC Type 4 group | 20 → 8 | 9 → 1 | 8 → 6 |
| TW parent context | 6 → 8 | 3 → 1 | 3 → 5 |
| FIT_SUPPORT diagnostic | 4 → 4 | 1 → 1 | 3 → 3 |
| FLOW2D diagnostic | 4 → 4 | 1 → 1 | 3 → 3 |
| DFG2D diagnostic | 4 → 4 | 1 → 1 | 3 → 3 |
| ACOUSTIC2D diagnostic | 4 → 4 | 1 → 1 | 3 → 3 |
| Equal-weight totals | **113 → 78** | **44 → 16** | **58 → 55** |

Warm catalog task sample: semantic operations **30.97% fewer**, manual fields **63.64% fewer**, pointer clicks **5.17% fewer** (not 30% clicks). If a single first-time catalog import/select setup of five operations is included, total 113→83, **26.55% fewer**; first-time target not reached. SBC single and TW still have extra pointer clicks and TW has two additional semantic steps; direct diagnostics are spatial clarity, not operation savings. This is an automated synthetic sample, not general user/human or plant qualification. No unsupported method contribution is counted.

Observed test total: 44 numerical groups (V16 9, V17 7, V18 9, V19 7, V20 6, V21 6); 39 browser groups and 75 actual downloads (V21 FIP 5/10, catalog 3/9, V16 9/14, V17 7/13, V18 8/15, V19 7/14). Genuine controlled cached offline and uncached origin rejection; hosted true desktop zoom/receipt still pending at commit. A cloud reconnect interrupted initial test runs; recovered only complete physically matched triplets, reran incomplete SBC network. A separate current DFG tab setup click timed out under load, before measured interaction; completed task triplets retained, DFG and acoustic rerun with 90-second action timeout, no forced click or change to counted tasks.
