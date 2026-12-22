# R12-P1 — Desktop workflow clarity and local evidence

Owner-approved on the existing `dot/cfdei-p5-desktop-pilot` branch. Baseline: R12-P0 candidate `fcf15c1936d9842f9466a431cb50d26e4e4e9700`, hosted run 51044335449. Scope: nine medium-priority independent UX audit findings (UX-05–13); desktop 1440×900 only. No engineering model/default change, backend/native execution, main update, PR, release or deployment.

## Implementation and regression gates

| Finding | Change | Verification |
| --- | --- | --- |
| UX-05 import routing | Ordinary imported cases open their owning mechanism, not Advanced Diagnostics; preserve imported case identity and existing explicit calculated/adopted state rules. | All 14 supported import routes; FIT/FIP restoration and advanced diagnostic regression. |
| UX-06 benchmark selection | Search by case name, ID or source; exact ID prioritized; explicit selection and load, visible source preview; preset and reference case remain distinct. | Browser search, selection, explicit load and resulting case lineage. |
| UX-07 input validation | Method-specific required/conditional/optional badges, stable accessible field label and error description, focus first actionable invalid field including cross-field errors. | 15 invalid-input browser journeys, each asserting visible error and focus. |
| UX-08 engineering units | Optional GPa/mm/MPa/kN presentation and editable engineering units; canonical SI input and solver contract preserved; invalid and nonfinite conversion guarded. | Unit conversion/round-trip guards, unchanged canonical digest on display switch, exact serialized worker-result comparison after editing. |
| UX-09 adopted vs manual | Inline effective fluid quantities and FIT frequency alongside retained manual input; existing explicit adoption/invalidation rules retained. | Fluid-state and FIT geometry/mass edit invalidation; effective value visible before and removed following invalidation. |
| UX-10 frequency semantics | Typed excitation, structural, acoustic and mounted frequency names in result/review; additive quantity basis in case JSON/CSV. | Actual FIP/TW results and export; numerical worker and canonical digest contract unchanged. |
| UX-11 register triage | Case/line search, method/status/band filters, available LOF sorting, visible invalid reason, one-method template; exports remain the complete register. | Synthetic 500-row XLSX: 490 valid/10 invalid; filter and sort, full 500-row export. Missing LOF never fabricated. |
| UX-12 external evidence | Direct route to stepwise original bundle, processed or raw output, review/export; supplied case provenance and signed axes visible, synthetic evidence still clearly labelled. | External evidence route/prerequisite checks plus existing synthetic raw-history processing and provenance gates. |
| UX-13 cache vs origin | Distinguish current cache readiness, browser network signal, and explicit same-origin reachability test. No background connection probing. Scoped manifest probe bypasses service-worker cache; timeout and invalid response handled separately. | Browser tests reachable and blocked origin while sealed cache remains usable; no unintended backend/external traffic. |

## Evidence boundary

New production browser gate `test-r12-p1-browser.mjs` and presentation gate `test-r12-p1-presentation.mjs` are wired into the existing scoped Pages build workflow. Existing numerical, mechanism, provenance, geometry, fluid, register, native-bundle preparation, raw synthetic history, cache and rollback gates remain. The exact candidate SHA, run result, counts and artifact hashes must be independently checked from hosted receipts before declaring acceptance. This is implemented and tested workflow remediation, not a new qualified solver or plant-wide engineering qualification. The synthetic register is a functional triage fixture, not plant data. No percentage improvement in owner task time is claimed without matched human desktop measurements. Post-fix owner-PC usability, installed/offline user experience, R12-P2 low-priority items and the separate release safety audit remain open. Do not merge or deploy solely on green CI.
