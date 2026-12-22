# V8 – Transient reach and events (desktop static pilot)
Parent: accepted V7 659044b91dfdb011165926f0b2e28fec44eba6b2.
## Scope
The SVG reach editor supports directed pipe edges with explicit length, ID, OD,
wall and declared source. Reservoir and valve roles identify one reviewed
uniform-ID path; valve event and manual support stations are explicitly authored.
Click the line to place support; select and edit precision values, preview/apply,
undo, redo, and preserve original UXML independently. Unknown/ambiguous branches,
unreviewed supports and missing geometry are unassessed. The existing local Worker
computes a signed Joukowsky bound and lossless reflected-wave ramp trace, with
actual exact sample probing. This is not MOC, a spatial transient solution or
hydraulic network analysis. No Worker or solver default changes.

## Source and authority
Pinned 3D_Converters 3e4c339689ac9ff2db1fa67bd1a73f1d78760609;
qualification/transient/source-crosswalk.json identifies source manifest and
eight fixture hashes. All 19 mapped quantities are compared with the original
relative/absolute tolerance; units are converted explicitly (kg/h, Celsius,
bara, mm). Three conflicting D4.2 published values are not passed: the published
54084 Pa / 2.75 kN / 0.70 differs from source method 4500 Pa / 0.23 kN / 0.06.
The optional four-operation EI T2.8 candidate is a separate benchmark arithmetic
path; no transfer of engineering authority. Candidate LOF is not operational
engineering LOF, which remains null. Explicit valve/operating assumptions,
support class and adjacent side are mandatory; long/slow, design pressure and
unsupported cases are held. Gas-closure rule zero is not a hydraulic prediction.
Support extent is a bounded review of directed adjacency, not an inferred plant
support classification. No native execution or plant qualification.
## Verification
Run test-v8-trans-numerics.mjs, test-v8-trans-browser.mjs and
test-v8-trans-zoom.mjs with a desktop Chromium and static build; source,
canonical JSON custody, real downloads, actual worker trace and stale/cancel
handling are part of the replay. Hosted acceptance requires all prior gates,
archive inspection and byte-for-byte parity, not only a green CI result.
