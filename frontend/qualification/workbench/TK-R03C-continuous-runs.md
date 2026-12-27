# TK-R03C direct authoring effort
Baseline: PR52 359fcf00e1cc4636e6ef8be2d43584ddefea2395 (exact tree 62d4985cdb0038b4585b63e259a613a61812eb3b).
Scope: direct UI only; no solver, default, static engineering, worker manifest, imported source normalization or qualification change.

- Continuous exact straight pipe run: choose world start or existing port and direction; type each positive decimal length separately, with preview of each physical span. No CSV/schedule or hidden data import. Clipboard disabled for the compact command; benchmark counts each individual length token plus Enter and placement, not a single field regardless of token count. A changed start/revision/line/profile/radius/direction disallows the queued run until explicitly cleared. Unknown mass stays unknown.
- Direction shortcuts give an axis only, not a displacement; single-pipe displacement button is disabled until manually entered. Arbitrary vector still available.
- Compose previously reviewed subassemblies into larger reviewed axial templates, with exact profile fingerprint verification and 64-member maximum. Explicit placement-only change of one manual row's length and mass; saved template and catalogue-bound rows remain protected.
- Drag a selected reviewed assembly from visible port or blank start, direction determined by gesture; preview total length, committed physical lengths are from reviewed rows. Escape exits tool. Atomic commit and undo/redo.
- No new engineering claim; fitting-only and original source holds remain held. Private source replay and public cross-browser/evidence summarized separately. The 35 clicks / 15 dropdown / 15 checkbox targets remain objectives, never inferred from a synthetic control.
- Tests: test-tk-r03c-native.mjs (6), test-tk-r03c-browser.mjs (7 actual browser controls), inherited R03B and full corrective/worker lineage workflows. Exact source reconstruction is separately run on the owner-authorized fixture; no private source or output is added here.
