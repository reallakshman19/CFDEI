# TK-R03B — Direct modelling fidelity and precise placement

Scope: desktop direct editing and authoring interchange; no solver, calculation method, or engineering acceptance change. Parent is TK-R03A measurement-only baseline on the preceding qualified draft. This report contains no private benchmark geometry or original project data.

## Defect reconciliation

| Gap | Corrective contract | Falsifier |
|---|---|---|
| Terminal and adjacent axial fittings rejected by inline drop | Exact start/end face may reuse original port; remove no residual pipe of zero length; refuse genuine sub-minimum residual, out-of-span, hosted supports/outlets and visual elbow CP conflict. Whole-span replacement keeps ports. | Terminal start/end, consecutive faces, whole span, collision/near miss. |
| No direct fitting when blank/at open port | Explicit standalone/extension mode: drag direction only, declared positive face-to-face length and mass. Start at actual selected exact port or snapped blank start. No branch inference. | Actual pointer drag on blank + visible port continuation, pipe connection, incompatible profile refused. |
| Shared friction applied to every restraint | Optional independently editable preset/placed row properties, explicit zero versus unknown, preserve source orientation and host/station. Legacy shared fallback remains editable, explicit per-row override takes precedence. Exact support host/station entry available when projected host ambiguous. | REST 0.3 / GUIDE 0, row gap edited independently, signed restraint/negative guard, output parity. |
| Exact world coordinates require repeated endpoint edits | Exact new start or explicit existing port; signed XYZ displacement for pipe, direction plus explicit length for fitting. Auto-continue end port, independent coincidence is explicit. Camera can center exact start without altering geometry. | Nonplanar XYZ source displacement; exact connected ports, reversed FROM/TO; coincident distinct ports. |
| Many individual fitting drops | Named project-session assembly built from individual visible, reviewed component rows. New exact identities per instance, profile fingerprints protect stale reuse; atomic undo/redo. Source row catalogue binding preserved. No template import, hidden model reconstruction or clipboard schedule route used in benchmark. | 2 reusable placements, exact length/mass, source/profile stale refusal, undo/redo. |
| Source endpoint station slightly over numeric host length | Canonicalize only authored station already accepted within existing 1e-6 mm tolerance to exact end. Historical draft serialization retains entered station witness and resolution reason. No change to imported-source validation or solver. | In-range exact endpoint, numerical overshoot, greater overshoot refused. |

`test-tk-r03b-native.mjs` provides 15 targeted checks, including adjacency, row-property/export guards, exact placement, assembly custody and numerical endpoint boundary. `test-tk-r03b-browser.mjs` is a public synthetic UI control (real pointer gestures, editable named assembly, precise route, support, export); the PR corrective CI runs Chromium, Firefox and WebKit along with existing native and browser regressions. The private source-only benchmark runs separately with its immutable original hash/independent expected record; no private fixture or source-derived output is packaged in public CI or repository.

## User controls

- Fitting palette: switch between interior/face drop and standalone/extend-from-port drawing. No automatic connection by proximity of distinct coincident ports.
- Pipe/Fitting inspector: Exact 3D routing & assemblies. Input individual XYZ start or select an exact existing port; vector fields; explicit reverse direction; place pipe/fitting. Build and reuse a named assembly from individually entered pipe lengths and current fitting properties. The saved definition lasts within the open project session and is not an engineering catalogue approval.
- Support inspector: Individual restraint properties; exact host/station if needed; selected row edit. Unknown remains a blank. Numerical endpoint canonicalization is visible as a placement message when applied.
- Whole span replacement and selected mass editing are explicit actions; bound catalogue mass is not overridden silently. Rigid parts and incomplete geometry stay held for engineering assessment.

Acceptance is full source geometry/data equivalence, separate from user gesture target. The private benchmark excludes original import, bulk schedule paste and hidden model mutations; counts clicks/drag, dropdown, checkbox, typed values and commit keys independently. Any remaining action target gap must be reported, not represented as a passing user-effort claim.
