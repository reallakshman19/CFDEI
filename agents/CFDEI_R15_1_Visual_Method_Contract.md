# R15.1 — six desktop visual method adapters

Owner approved next phase 22 Dec 2026 18:40 Muscat. Base R14 foundation 56fe466187048c998103a7a4365c2fd469214990. Isolated branch dot/cfdei-r15-visual-adapters. R14.3 actual catalog data is separate; do not change solver inputs/defaults automatically, backend, native launch, deployment or mobile. No plant or human engineering qualification.

## Method coverage
| Method | Diagram / exact editing | Explicit boundaries |
|---|---|---|
| FIP_EI | Closed-end sidebranch and main-line dimensions, gas flow/viscosity/speed chips | Historical EI quarter-wave and threshold only. No inferred resonance/amplitude. |
| FIP | Primary tube, ordered additional segments, mouth/end conditions and explicit forcing properties | Exact additional segment table, reorder/add/remove draft, raw JSON remains available; no auto end correction, damping or pressure. |
| BRANCH_ACOUSTIC | Node/edge topology, keyboard/pointer row selection and context menu | Explicit junction/open/rigid end and edge properties; deterministic schematic, not UXML/physical coordinates. Unique IDs, endpoints, graph connectivity, rigid/junction degree and existing dense 360 free-DOF limit; no implicit arms/ID renames. |
| TW_EI | Straight/taper/step cutaway, root schedule and declared gussets | No inferred mounting stiffness; historical EI distinct from pressure/fatigue code. |
| TW | Root boundary, taper/step, sensor and distributed mass, signed tip force; computed normalized mode shape | Fixed/spring only as existing model; root stiffness and point location conditional; plot normalized shape, not static displacement. |
| SBC | Ideal tubular cantilever, tip mass and force; supplied EI geometry/location/main scores | Score and optional beam separate. Nominal stress/deflection/first Rayleigh frequency, no weld fatigue inferred. |

## Interaction and source guardrails
- Lazy-loaded visual pane beside original exact inspector; no numerical kernels or default profiles touched. Always mark input diagram not to scale; entered diameter/step ratio when valid, no fabricated missing geometry, no inferred pressure, motion or source assumptions. Use exact entered manual values, not silently substituted effective values; existing result and overlay guard remain authoritative.
- Click / Enter / Space, right-click / Shift+F10 context, visible action, focused precision editor, cancel/Escape/no-op/explicit apply, undo/redo limited to case identity and exact committed fingerprint. Any applied input routes through existing edit path, invalidates previous result and fluid adoption; undo restores input values only. Existing manual inspector remains available. 
- Acoustic tables are draft-only until valid preview and explicit Apply. Initial blank introduces no physical values. Existing raw JSON is preserved byte-for-byte on cancel or equivalent graph no-op; duplicate keys, unexpected fields or unsupported graph numeric source types fail closed into raw editor; never discard unseen source. FIP numeric text is preserved for existing worker conversion; graph canonical edge numbers typed and validated before applying. UI bounds (29 additional segments; 80 nodes, 120 edges, visual network up to 16 nodes/25 edges) protect interaction, not new solver ceilings. Larger/unsupported raw graphs accessible via exact input. Source IDs not silently reassigned, deleting connected node requires edge removal. Tables scroll within viewport.
- Test actual built browser exports and exact input canonical digests versus unchanged solver, including JSON signed-zero normalization (serialized JSON has 0 not -0). Test six methods, explicit forced-response, historical/beam root/mass conditions, SBC EI-only, ordered segments, graph validation, case preview/history isolation and actual desktop zoom keyboard. No numerical model assertion removed.

## Acceptance queue
- [x] R15.1 design and isolated implementation.
- [ ] Final local/hosted automated gate and artifact verification, actual method screenshots and independent owner trial; no release.
- [ ] R15.2 AIV, TRANS, CAV_FLASH visual adapters; proposed separate next scope.
- [ ] R15.3 FIT_SUPPORT and Advanced FLOW2D, DFG2D, ACOUSTIC2D visual adapters; MECH, REC, RS unchanged reference-only. No unsupported physics, no new solver defaults.
