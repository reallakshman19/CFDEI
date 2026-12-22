# R6 — Explicit, bounded pure-fluid properties in the desktop static workbench

## Objective and scope
Owner approved R6 on 22 December 2026, 11:01 Asia/Muscat. Build on R5's pinned CoolProp 8.1.0 HEOS JavaScript/WASM lab and its 86 NIST WebBook sample comparisons. The default remains **manual input**. No changes to screening equations, reference values, solver defaults, native runtime, mobile workflow, main, or deployment. This is not a plant-engineering qualification.

### Mapping, not new solver math
| Method | Explicitly eligible local property overlay | Deliberately retained |
|---|---|---|
| FIT | Density, dynamic viscosity, explicit matching phase, SI/US conversion | Flow, span, support, frequency, modal filled mass |
| FIP_EI | Gas density, viscosity, fluid sound speed | Geometry, velocity, other assumptions |
| TW_EI | Density, viscosity | Thermowell solid density, mounting, beam masses, dimensions, velocity |
| AIV | Molar mass only; entered T and upstream absolute P must match | Pressures/datum, temperature, mass flow, sonic factor, gamma |
| TRANS | Liquid density; for reservoir ramp, entered initial absolute P must match | **Pipe-system wave speed is never replaced by fluid acoustic sound speed**, velocity change, geometry |
| CAV_FLASH | Liquid equilibrium vapor pressure; upstream absolute P must match | Actual upstream, downstream and local pressure, valve recovery |
| SBC, FIT_SUPPORT, advanced diagnostics, FIP segment/graph acoustics, thermowell beam | No R6 transfer | All manual/default method fields |

R5 qualification rectangles and the EOS runtime phase/10% saturation margin are unchanged. Methane, nitrogen and carbon dioxide gas/gas-like; liquid water and propane. No mixtures, multiphase, dense supercritical, brines, petroleum assays, extrapolation, or inferred flow/mass. Five sample states per fluid are not exhaustive; NIST and CoolProp can share reference correlations. Do not equate agreement with independent experiments or code compliance.

## User entry points
**Single case:** open Optional pure-fluid properties; select pure fluid, declared phase, temperature K and pressure MPa absolute; calculate in a dedicated Worker; review proposed versus retained manual fields; click Apply reviewed fluid properties; Calculate locally. Nothing is transferred just by calculating properties. A case input edit, a property state edit, removal, method change or restore removes the overlay/current result; manual values remain intact. Imported or saved case files restore original manual values, not trusted active EOS results. Recalculate and explicitly apply again. The export includes original/effective inputs, overlay mapping and full R5 receipt, and includes the overlay in the input digest. A locally calculated result and Results & exports indicate the active property basis.

**Plant batch:** in the existing method-row CSV/XLSX schema, add `property_mode=coolprop-pure`, `property_fluid`, `property_temperature_k`, `property_pressure_mpa_abs`, and the existing declared `phase`. Blank mode or `manual` retains entered properties. Explicit confirmation checkbox per imported batch is required before running requested rows. The original entered values and source SHA are retained. Each opted-in row receives a full state/engine receipt plus effective inputs; unsupported states invalidate that row without using the manual values as a hidden fallback. Export JSON and CSV preserve the distinction. Legacy line lists cannot use property-mode columns. Opening a batch row into a case yields original manual fields only; fresh property calculation and explicit adoption are necessary.

## Build/integrity
- `npm run build:pages` fetches/caches the four pinned vendor files, rejecting any size/hash mismatch, and includes their content-named JS/WASM and license files in the static package. Pages generation also refuses a missing or altered pack. Normal dev/native builds can prepare the pack explicitly using `node scripts/prepare-fluid-pack.mjs`; they are not an R6 qualification target.
- The scoped Service Worker caches and hashes the full static build, including the ~10 MB property pack. Initial complete offline preparation therefore needs more transfer/storage than R5; the main calculation shell does not execute or initialize CoolProp until requested. The property Worker independently verifies exact JS/WASM SHA-256 and version/revision before executing the official bytes. No fallback to server EOS or external sites.
- The R5 standalone file:// lab is still built and tested as a separate package. The workbench is served from its existing HTTPS Pages or test loopback origin; double-click full app file:// still not supported.

## Demonstrated first local replay (before final additional checks)
1440×900 Chromium within the cloud workspace, first-ever property calculation after online preparation, then offline:
- FIT water 315 K, 2.6 MPa abs: density 992.58799806263 kg/m³, viscosity 0.0006310174175820977 Pa·s. Reference manual density 1000 kept; governing LOF 0.5672315785176236 manual and 0.5630272569587136 after explicit adoption. Direct existing solver parity; no solver change.
- Preview alone did not change prior result, state or case edits removed overlay and result, unsupported temperature blocked, saved import restored manual only, full property evidence included in SHA-256 input receipt. 5.47 s first local offline property calculation on cloud packaged Chromium.
- Six explicitly opted-in methods plus a manual control passed direct solver parity; two unsupported requests invalid (mixture and outside temperature envelope), no hidden fallback. 10.05 s for nine case rows locally. Transient wave speed and cavitation upstream pressure unchanged. Zero API, external network, or page errors.
- Those timings are one cloud replay, not owner Windows timings. Exact final CI evidence is sealed by `scripts/create-pilot-release-receipt.mjs` only after all gates pass. Final test also checks XLSX property rows, cancellation, tamper refusal and Results & exports basis; do not infer their status from this first replay.

## Acceptance and evidence
- `frontend/scripts/test-fluid-adoption-browser.mjs` exercises the real Pages entry point, cold-installed offline app, manual control, explicit adoption, receipt/digest, state edits, save/restore, method mappings, CSV/XLSX, invalid states, cancellation, and cache tamper checks.
- `test-plant-batch-numerics.mjs` and R4 browser test preserve seven manual golden fixtures, genuine CSV/XLSX, legacy mapping, formula/date/limit rejection, scale and cancellation. R5 sample matrix, earlier numerical, browser, update and rollback gates remain required.
- Scoped CI generates `browser-evidence/fluid-adoption/` (JSON/CSV, screenshots, summary) and sealed candidate/rollback manifests. A failed scoped run is not a verified candidate; links and exact hashes belong in the final owner work queue.

## Real gaps
No owner-operated desktop trial, no native solver runtime or live connected auth, no deploy or merge, no general real-fluid process EOS/mixtures, no automatic material or modal fluid mass mapping, no plant qualification. Full offline preparation increases storage and first-install transfer; plotly remains lazy but emits the pre-existing large-chunk warning. No performance target asserted for owner laptop or repeated large EOS batches. Existing local packaged-Chromium service-worker activation caveat remains separate from the hosted gate. Additional supported fluid states and method mappings require explicit new qualification, not silent extrapolation.

### Extended local replay
The subsequent locally rebuilt desktop app passed CSV and independently generated XLSX state rows, case-file and batch exports, explicit adoption and stale-state tests, separate Results & exports property-basis visibility, and cancellation. Corrupting a same-length cached WASM byte produced exactly `Property pack SHA-256 mismatch: coolprop.wasm`; adoption stayed disabled. Local first property 5.59 s, nine-row CSV batch 7.82 s; seven assessed and two invalid, XLSX parity; immediate cancellation retained zero completed / 100 cancelled and no late results. Final CI additionally cancels after the first assessed row so completed property receipts must survive. User-PC performance and full offline-update/rollback result still depend on exact final hosted gate.
