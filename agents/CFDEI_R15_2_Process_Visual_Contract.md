# R15.2 — three process desktop visual adapters

Owner approved 22 Dec 2026 19:16 Muscat. Base R15.1 fd6fd55b6a560f2af4982fad2ddfa25ca039b8a2; isolated branch dot/cfdei-r152-process-visual. R14.3 actual catalog remains separate. Existing numerical models and defaults, kernel/backend/deploy/native/mobile scope unchanged.

| Method | Exact input-oriented representation | Guardrails |
|---|---|---|
| AIV | Generic gas-device upstream/downstream stations; gauge vs absolute datum, explicit gauge reference and gas properties, gamma and sonic category | Gauge values may be negative. Switching pressure basis retains raw numbers and requires explicit engineer review; never infer reference or auto convert basis. Optional ideal-nozzle pressure ratio/check separate from EI acoustic source power and user-selected sonic correction. Missing data produces unassessed worker result, never a default LOF. |
| TRANS | Fast signed bound diagram vs explicit fixed reservoir/ramp schematic; prescribed input velocity history and separate current computed valve pressure change trace | Declared wave speed not inferred from EOS. Fast bound has no reflected trace or closure law. Signed velocity change permits zero or both signs; reservoir length, ramp, duration and initial absolute pressure shown only in selected model. Actual pressure series from current worker, nonphysical absolute-pressure warning retained; no closure-adjusted LOF. |
| CAV_FLASH | Entered positive absolute-pressure station bars and explicit vapor reference, optional local minimum and recovery factor | Diagram indicates points, not a connected pressure profile; no local pressure inference from FL. Missing local/FL remain missing; flash, recovery, saturation/above state and LOF only actual worker result. No fatigue or plant assessment. |

- Reuse exact R15.1 shared editor; diagram hotspots and field chips, pointer/context keyboard, preview/apply/cancel/Escape/no-op, undo/redo case identity and committed basis. Existing workbench edit invalidates result and property overlay. Individual UI constraints match existing admitted numeric domain; physical solver remains authoritative including cross-field/condition. All visible options explicit, no silent inputs.
- Read-only visual transforms normalize pressure bar heights and signed plots from the entered history/current worker series. Axis labels compact/rounded; the inspector and JSON/CSV retain exact values. No new physical formula beyond prescribed linear input history visualization. Current trace disappears when edited; manual source shown distinctly from explicit reviewed effective property overlay. Do not suggest using vapor/sound values for unintended quantities.
- Actual canonical/edit digest and worker result parity, gauge negative/offset and sonic independence, fast/zero/ramp and nonphysical pressure, missing optional vapor/FL and saturation/recovery states, real reviewed property overlay and invalidation, case-scoped history. True desktop 100/125/150 zoom, keyboard menu/escape and overflow checks. R13/R14/R15.1 full checks run again. Independent human acceptance remains open; schematics not engineering CAD or plant qualification.

## Queue
- [x] Isolated design/implementation.
- [ ] Exact local and hosted desktop regressions, actual artifact verification and private pilot.
- [ ] R15.3 FIT_SUPPORT and advanced diagnostics FLOW2D, DFG2D, ACOUSTIC2D. MECH/REC/RS remain reference-only. R14.3 real catalog and R11 release audit independent.
