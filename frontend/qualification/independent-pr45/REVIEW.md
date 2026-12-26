# Independent PR45 engineering development audit — 2026-12-26

## Reviewed baseline and disposition

Exact reviewed candidate: `aec7ef44842c7fea1cf22e6b185ee9a9fa0a750b` (tree `8b6f364c9d782efeb5b71e82f889519f08222634`). All PRs 32–45 were checked as open drafts; the 56 push/pull-request workflow runs for their exact heads reported success. PR45 push G0 run 51905434352 produced an artifact (17895508491) and its integration receipt records 50 outer G0 suite groups, 158 static files and 7 holds. The pre-audit cumulative R07–R23 manifest contains 51 test groups (distinct from the Master Index’s 53 inherited numerical suites; the original local per-suite inventory was not attached to the hosted G0 receipt). The fresh rebuild independently matched all 158 hosted path/size/SHA256 entries; the archived ZIP digest is dd5c8b9ad622481855cb0259306659cdbf3301a5d4dd35b0aacef77768d255ef and every one of the 51 stage log hashes reconciled. CI success is not engineering qualification and is not independently regenerated physical source evidence.

**NO-GO for engineering release.** Public development only. Historical head's synthetic tests are evidence within frozen model scopes. This independent audit found four reproducible defects plus a mode inventory test gap. An additional offline update journey remains an open release gate in the local headless browser and is tracked separately from the four fixed defects. It does not certify every failure mechanism, or close any of the seven source holds. No main merge, deploy, pilot seal, default solver change, mobile change or relaxation of reference tolerances.

## Independent falsifiers and fixes

| ID | Priority | Baseline observation (exact PR45) | Fix and acceptance criteria |
|---|---|---|---|
| IA-01 | P0 | Actual small exact authored UXML + separately reviewed assignment, unchanged geometry, free DOF applied loads 1e160: `REVIEW_ONLY`, static residual 0, component residuals [0,0,0], static compliance NaN (JSON null). Norm squares overflowed. | Require finite assembly, displacement, force, reaction, compliance, norms and normalization scales; nonfinite results fail closed, before receipt. Exact source regression checks ordinary static result and 1e160/1e300 refusal; desktop worker refusal must leave no exportable current receipt. Keep original dimensional and residual tolerances and all 4 frozen tier cases. |
| IA-02 | P0 | A manually created receipt containing the correct revision, status PASS, empty suites/workers/holds and no actual execution passed both `--require-public` and `--require-complete`. Integration sealer separately accepted any unique PASS suite inventory, not the exact inventory. | Common receipt schema/2 verifies exact candidate/tree, hosted run when available, exact ordered 50 outer suites with exit status, per-suite log/stdout hashes, verified built-worker inventory and lineage, 11-vector audit disposition, source hold reconciliation against independent evidence sources. Both CLI gates and integration receipt use the same guard. Adverse missing/duplicate suites, missing/mutated workers, false closure of holds, wrong tree/run, altered log/stdout refused. Integrity guard is not a cryptographic signature or defense against fully fabricated coordinated log content. |
| IA-03 | P0 | `CFDEI_SOURCE_TIERS=typo` returned exit 0 and an empty tier list. A focused subset and external parser override were not fenced off from cumulative execution. | Reject empty/invalid/duplicate selectors; cumulative mode requires all frozen cases and in-tree parser. Development focused execution retained only outside cumulative mode. Assert selected case count and exact modal inventory, including actual browser exports. Add explicit adverse runner checks. |
| IA-04 | P0 | R22 finite curve ranges 1e-200 and 1e200, allowable cycles 1e8 and 1e4. At range=1, expected N=1e6, D=0.001 for 1000 cycles; baseline returned N≈1e8, D≈1e-5. Ratio overflow caused incorrect interpolation. Positive duty 1e-200 × 1e-200 reported damage zero. | Compute log-ratios without overflowing ratios, log1p for close points; refuse positive duty or damage outside representable domain. Independent log-midpoint and underflow regressions; frozen B-FAT-01 D=0.125, signed cycle benchmark and curve authority unchanged. |

## Mechanism-by-mechanism evidence and remaining gaps

| Workstream | Verified scope on PR45 | Remaining release evidence / next acceptance |
|---|---|---|
| R01 FIP | Independent 90 Hz acoustic falsifier, out-of-domain refusal; R11 and R23 ideal tree acoustic results under explicit gas/zero mean-flow/loss assumptions. | VERIDIAN Line 4 held; independent controlled source and real boundary/impedance, damping, excitation/mean-flow applicability. Ideal terminal matches are not plant resonances or pulsation loads. |
| R02 cavitation/flashing | Physical regime ambiguity refusal and historical screening preservation; independent recovery/flashing checks in G0. | Three independent vapour-pressure oracle controls and controlled B1 family aggregate held. Need actual valve recovery, absolute pressure, fluid phase/temperature evidence. |
| R03/R16 transients | Phase diagnostic-only veto and lossless CFL=1 MOC checks. | Validate real valve/pump time history, elastic wave speed/pressure boundary, surge friction and multiphase applicability; not qualification of vapor cavity collapse or complex transient networks. |
| R04/R19 thermowell | Independent taper/residual and out-of-domain refusal controls. | Code/edition, true mounting/nozzle mass, material properties, actual geometry and operating fluid conditions; wake/lock-in and code acceptance separately qualified. |
| R05 FIV / R09 | Source-binding invalidation and bounded dynamic matrix diagnostics, covariance/harmonic checks. | True forcing PSD/cross-spectrum, mode participation, damping, validated stress transfer and owner-approved duty; matrix diagnostic not full pipe network stress qualification. |
| FIT R08/R10/R23 | Explicit source geometry, reviewed spatial controls, sparse planar tree structural benchmark. At 10k source joints the working tree has 11,029 nodes and 33,084 free planar DOF. | IA-01/03 fixed here. Reference is independently assembled discrete EB frame, not continuum/field convergence. No general cyclic/3D solution, curved fitting flexibility, contact/friction, real restraints, operating mass, prestress or fatigue acceptance. Independently compare modes and static reactions to real approved models, then mesh convergence. |
| AIV R12/R23 | 588 signed directed source-to-point route comparisons at 10k, geometry only; source and point identity checked. | No point PWL, incoherent summation, transmission loss, dynamic stress or engineering LOF from this route proof. Real devices, operating pressure/drop/gas, acoustic attenuation, branch correlation and fatigue design remain separately authorized and reviewed. |
| Slug R17 | Explicit prescribed slug and sectional diagnostic scope only. | No inferred slug frequency/length or plant multiphase prediction; independent measured/two-phase source and load history, structural transfer. |
| SBC R20 | Reviewed component/frame and section controls. | Actual branch/tap geometry, weld class, valve mass/CG, parent pipe flexibility, excitation, restraint and code basis. |
| R18 valve stage/pressure evidence | Explicit reviewed stages and downstream pressure evidence; R02 physical regime gates remain separate. | Vendor/IEC coefficients, choking, recovery and noise/erosion source authority; independently validated stage pressure and uncertainty before adoption. |
| R13/R14/R15 mechanical/reciprocating/rotating excitation | Explicit reviewed source-only excitation evidence; no automatic forced-response adoption. | Independently reviewed machine forcing spectrum, component/source identity, phase and transfer to validated model; actual field source authority. |
| R21 histories & R22 fatigue | Signed history/cycle diagnostics and declared Miner arithmetic. | IA-04 fixed here. No code curve, mean-stress correction, weld/notch class or life authority. Independent validated stress history at the correct site and basis remains required. |
| R06/R07/R23 integration/authoring | Exact worker lineage, same source UXML SHA across diagnostics, bounded desktop file receipts; 158 static assets reported in original seal. | IA-02/03 fixed here. Common geometry digest is not shared operating state or engineering coupling; seven source holds, Windows owner acceptance, real plant and arbitrary 3D/cyclic qualification all remain held. |

## Existing holds (not changed)

1. G0-01-SOURCE-HASHES — authorized normalized PST source absent.
2. G0-01-SOURCE-RECONCILIATION — independent source-row review.
3. SKETCH_NUMERICS — unavailable actual sketch fixture numerical reconciliation.
4. SKETCH_BROWSER — unavailable actual sketch fixture browser reconciliation.
5. G0-05-OPERATING-STATE — reviewed line-blank/valve/nozzle state.
6. R01-FIP-SOURCE-LINE4 — source/domain reconciliation.
7. R02-CAV-SOURCE — missing independent PV oracle/controlled B1 aggregate.

Separate, additional restrictions: arbitrary 3D and cyclic networks, actual plant engineering qualification, Windows owner acceptance. The candidate remains draft. No source hold is replaced with a synthetic fixture.

## Rerun requirements

- Rebuild static Pages assets, verify the 21-worker lineage (only the two sparse structural workers are intentionally replaced), keep existing default/normal import caps.
- Run all original 51 cumulative stage groups plus the two new adverse groups (53 total), original outer G0 suites (50, including the cumulative stage command) and all inherited numerical suites. Re-run exact 1k/5k/10k actual authoring geometry, structural, acoustic and AIV comparators; small structural control and browser acceptance retained. CI run and artifact IDs are to be bound to the new draft revision, not inherited from PR45.
- No release decision from this audit: the above is a targeted independent falsification and remediation, not an independent full plant/code certification. Desktop build and host checks on the fixed commit must be reported as actually observed, not presumed.

## Exact local remediation evidence

Tested code commit: `45429e4ad76a4d33c0546e7f957e3f9bd8cbd10f`, tree `33bc31b26ba7e86d5a61d2f54622ed40178f8de6`. A subsequent report-only edit may change the final patch tree; no tested executable or test script changes.

- Cumulative R07–R23 suite: **53/53 PASS** including all 51 original mandatory groups plus the two new adversarial groups. Stage receipt has exact candidate/tree and log SHA256 for each group.
- Inherited numerical/P0 selection: **55/55 PASS** (51 `test-*numerics.mjs` plus four R01–R04 independent scripts). Original P0 independent suite counts: FIP 22, CAV 20, transients 7, TW 18, FIV binding 9. Eight corrected vectors and three controls/sensitivity cases reverified.
- Rebuilt exact original PR45 static path/size/hash comparison: **158/158** exact matches, no missing or extra. Repaired static inventory: 158. Worker inventory: **21/21** exact, 19 unchanged; two intentional sparse workers replaced. No normal solver or parser cap change.
- Repaired numerical and actual Chromium browser same-source comparisons for authored sizes 1k/5k/10k: **3/3 PASS**. Four total structural tiers (small + 1k/5k/10k), 940 AIV signed geometric routes total (58/294/588), and first-tee + three full ideal acoustic cases. All browser source images/receipts were local without errors or external requests in these tests.
- Fresh independent SciPy structural oracle was re-executed from the exact authored UXML (not only a comparison to previously frozen values). At 10k joints: 11,029 working nodes, 33,084 free planar DOF; first three frequencies SciPy 0.15946271851471086 / 1.002184930250906 / 2.141446109354162 Hz versus browser 0.1594627184817111 / 1.0021849302452597 / 2.1414461093439763 Hz. Maximum relative frequency error 2.0695e-10 versus 1e-6 gate; nominal dry mass relative error 2.0096e-14 versus 1e-11 gate; static compliance relative error 1.8785e-13 versus 1e-7 gate. The original pre-registration chronology is not independently proven by the visible PR ancestry; direct recomputation removes dependence on that chronology for this result.
- Both standalone exact source browser and cumulative stage actual source browser accepted the four nominal tiers and refused actual UI overflow assignment without an exportable receipt; cancellation/source byte mismatch still refused.
- All three real CLI receipt gates rejected an empty fabricated PASS receipt with the correct schema, candidate and tree (nonzero exits). The standalone adverse test tested 12 evidence validation cases including nominal fixture and 11 adverse cases. The structural adverse test passed seven assertions/groups. R22 original tests plus independent extreme-log control passed seven groups.
- An original PR45 *hosted* offline test passed, but both untouched PR45 and the remediation locally fail the exact same `test-offline-desktop.mjs:168` wait for Reload updated app after acknowledged activation, using available Sparticuz Chromium 158 headless. This is a reproduced baseline-local failure, not a demonstrated new code regression. No test removed, timeout raised or offline behavior changed. OPEN release gate: verify on supported installed browser/hosted CI and Windows owner acceptance; only diagnose/modify service worker with reproduced supported-runtime evidence.
- Source-linked proof is common immutable geometry, not shared operating case, automatic load adoption or physical validation. AIV point PWL and LOF deliberately null. Ordinary authoring cap 1,000 joints / 1,500 components, normal UXML parser cap 10 MiB unchanged. Isolated exact authoring batch scope does not imply arbitrary large/open cyclic plant UXML support.

### Selected fresh benchmark metrics

| Authored joints | Working nodes | Structural free DOF | Independent fresh SciPy max relative frequency error vs desktop | Acoustic nodes | Acoustic global real power residual (browser) | AIV signed routes |
|---:|---:|---:|---:|---:|---:|---:|
| 1000 | 1101 | 3300 | 1.876e-10 | 1000 | 5.202e-16 | 58 |
| 5000 | 5514 | 16539 | 9.434e-11 | 5000 | 7.282e-16 | 294 |
| 10000 | 11029 | 33084 | 2.069e-10 | 10000 | 6.242e-16 | 588 |

### Exact full G0 replay and publication

**Full G0 replay: 49/50 PASS, FAIL overall.** The only failed group is verify-offline-desktop, which also fails at the exact same service-worker activation point on original PR45 in this local runtime. The full stage command independently passed 53/53 again. Actual new public, complete and integration gates all refused final local G0 receipt (exit 1); no passing integration seal fabricated. All seven existing source holds remain in actual G0 receipt, all engineering release assertions WITHHELD.

The exact corrected tested code commit is local only. GitHub publication was refused by the connector because a separate draft push was not explicitly authorized; explicit authorization has been requested. No merge, deployment, solver default change, release seal, or Master Index edit. The separate patch/report/evidence bundle is intended for owner review; the report-only follow-up records observed results without changing runtime code. If a draft PR is authorized, rerun exact hosted G0 and Pages push/PR workflows, require all green including offline, retain hold ledger, and obtain independent real-source/Windows owner acceptance before discussing engineering release.

Engineering release remains **NO-GO**. Synthetic development code-level fixes and benchmark agreement are not certification.

### Evidence package

The accompanying compressed audit evidence contains all 55 selected numeric regression logs, the 53-group standalone stage ledger and logs, full G0 ledger and logs, original hosted integration receipt, SHA-256 static inventory comparison, the fresh SciPy reference/desktop comparison, current same-source browser reconciliation, and both original/fixed local offline logs and gate-refusal logs. Synthetic full UXML files and heavyweight receipts are not duplicated; the source byte digests and existing reproduction scripts are retained.
