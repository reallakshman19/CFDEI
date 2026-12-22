# R13 — approved canvas-first desktop FIT contract

Base: 892a8c9d69b706f4ab4059919944cba259ad40a2. Scope authorized 22 Dec 2026 17:23 Muscat. Preserve the R12 pilot branch; build on dot/cfdei-r13-canvas-first only. No main merge, deploy, native run, backend or numerical/default changes.

## Layout and task contract

At 1440×900 the mechanism rail is the single family selector; case entry actions distinguish blank/manual, editable example, frozen benchmark and import. The active method selector chooses only a method within the family. FIT has a two-column canvas and precise input inspector, with sticky identity, current decision and calculate controls above. At 1152×720 and 960×600 CSS viewport the grid remains usable, stacking if insufficient width; keyboard focus must never be obscured. Geometry/source review and modal/fluid review are explicit. Current result and history are never conflated.

```
[Workbench] [Register] [Results & exports]   Native mode: off
[FIT][FIP][TW][AIV][TRANS][CAV/FLASH][SBC] [Advanced] [Reference]
[Start a case] [Open a benchmark] [Import case JSON]
[Method] [Find/select frozen benchmark] [Load benchmark]
[Identity / source / Calculate / Save / current decision / warnings]
[Use editable example] [Restore] [Clear] [display units]
+---------------------------------+-------------------------------+
| FIT canvas / source geometry    | Exact field inspector         |
| scalar schematic OR UXML        | Geometry, conditions, options |
| selection / precision edit      | required/optional/derived      |
| Pan, fit, zoom, span bracket    | effective values, warnings    |
| context actions / draft preview | existing field validation     |
+---------------------------------+-------------------------------+
[Explicit model & fluid adoption] [provenance] [results] [exports]
```

## Typed interaction contract

- View changes never mutate case or geometry. Select stable component/support-row identifiers; source glyphs do not establish structural restraints.
- Scalar graphic hotspot opens a precision field editor bound to the existing edit path. Preview then apply or cancel. Same display value is a no-op, including engineering display conversion; undo/redo restores only scalar values, never an adopted source binding or prior result. Existing manual inspector remains authoritative and accepts invalid drafts for review.
- Source geometry changes use existing pure edit/validation functions to produce a candidate. A new revision is installed only on explicit Apply; cancel discards candidate; revision/undo/redo invalidates stale binding via existing onGeometryChange. Imported source bytes unchanged. No source support deletion or inferred engagement.
- Menus support pointer, Shift+F10 / Menu key and visible selected-object button; Escape restores focus. Contextual support span picks only accepted host stations; fitSpan remains the authoritative gate and Apply requires explicit confirmation.
- FIT worker, canonical digest, model methods, adoption guards and property domain unchanged. Kernel/worker sources excluded from edits. Native mode, catalog data, persistent project DB, cross-method visual adapters remain R14–R16.
- Existing tests may migrate selectors to actual new rail/action names but no behavioral assertion may be removed. R13-specific test verifies exact exported digests, cancel/no-op, undo/redo, source candidate, context keyboard, pair span, stale and API block. Full R12 CI must pass.

## Checklist

- [x] R13.0 design contract and baseline pin.
- [x] R13.1 implemented one mechanism rail, clear case entry, compact shell.
- [x] R13.2 implemented FIT interactive scalar/source canvas, precision inspector, context actions, preview/history, explicit modal/fluid review.
- [ ] R13.3 local and hosted regression, evidence, screenshots and independent human trial status.
