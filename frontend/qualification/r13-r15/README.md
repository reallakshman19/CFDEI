# R13/R14/R15 provisional, bounded source definition & diagnostic arithmetic

Baseline: PR38 candidate SHA 917a4c1298f6856b9f51c5f5e53b93354c6b7d86. The existing reference-only workbench remains in place. A lazily loaded opt-in source panel appears only in the editable mechanism workbench (not the screening-method directory). These are source-only calculations; **REVIEW ONLY**, not a qualified response, LOF, fatigue, EI/API result or plant assessment.

## Source cases
- R13 MECH: equipment/case ID, explicit provenance, speed/operating band, applicability evidence, force peak (N) or prescribed base displacement peak (m), angular phase (degrees), source order, physical axes, location, group, evidence.
- R14 REC: independent cylinder flow peak (m³/s) and pressure peak (Pa) phasors with explicit phase, source order, location/port convention and provenance. Optional ideal compact Helmholtz reference, using reviewed supplied sound speed, neck area, volume and effective neck length, no mean flow or losses, explicitly justified compactness.
- R15 RS: measured or vendor-supported strictly subsynchronous order, explicitly declared speed band and flow quantity/unit/evidence. Explicit measured/vendor-supported mode and crossing check. No guessed stall order, onset, force, amplitude or operational acceptability.
- MECH and RS: Campbell crossing is arithmetic intersection of a constant declared mode and declared order over the reviewed speed range. No extrapolation qualification, damping/separation criterion, risk rank or response amplitude.
- Explicit case review required; simultaneous phasor addition only within exact common order, quantity, location, axis/port convention, and coherence group, with reviewed common time/phase reference. Unlike quantities and directions remain independent. Blank phase cannot become zero. Opposed near-zero peak phase is undefined. Peak phasors use Re[A exp(iωt)]. No incoherent sum or cancellation without explicit phase.
- Immutable SHA-256 canonical input receipts are downloadable locally. Current receipt clears and review must be repeated when editing inputs. Historical receipt list is in-memory while this mechanism is open, with explicit reopen-for-review and export; not a persistent project register. No imported source receipts are trusted/executed. No common R07 identity or R09/R11 response binding is claimed.

## Frozen verified source seed traceability
| Seed | Result |
|---|---|
| B-MECH-01 | Exact 1 N and 10⁻⁵ m peak inputs and declared 5.032921210448704 Hz preserved; separate quantities. Force/base FRF, damping and response gates explicitly excluded pending R09. |
| B-MECH-02 | MECH force and REC volume flow 1+1 in phase = 2, opposed = 0 within absolute 2×10⁻⁹; undefined phase or unreviewed coherence refused. |
| B-MECH-03 | 2×1500 rpm = 50 Hz, 50 Hz declared mode coincidence at 1500 rpm; illustrative measured stall 0.4×3000 rpm = 20 Hz, no default order. |
| B-REC-01 | 360/(2π)√(0.01/(0.1×0.1)) = 57.295779513082316 Hz. Explicit review of compact model prerequisites. No distributed-network equivalence or API claim. |

Independent adversarial controls: 3 and 4 in quadrature = 5 at +53.13010235415598°, out-of-band crossings, distinct axes, locations, quantities, orders, groups, duplicate IDs, absent/nonphysical numeric data, missing mode and provenance, missing review, unknown coherence, invalid band, invalid Helmholtz dimensions/assumptions, source SHA checked against Node crypto.

## Reproduce
```
node --experimental-strip-types scripts/test-r13-r15-source-numerics.mjs
npm run build:pages
# Serve dist under /CFDEI/ on localhost, then:
CFDEI_TEST_URL=http://127.0.0.1:4213/CFDEI/ CHROMIUM_EXECUTABLE=/path/to/chromium \
  CFDEI_BROWSER_EVIDENCE=/path/to/evidence node scripts/test-r13-r15-source-browser.mjs
```

Local evidence: 12 numerical/refusal groups, 6 actual desktop 1440×900 Chromium journeys; no browser page errors or external/API requests. TypeScript and Vite build passed (existing large-chunk warning). Tests and evidence do not establish qualification of full MECH, REC or RS mechanism physics, real fixtures, source transfer, structural response, distributed acoustics, API 618/675 compliance, plant qualification, deployment or solver-default changes. Final integration on the reviewed R07/R09/R11 stack and full CI remain pending.
