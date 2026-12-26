# R11 candidate-neutral synthetic acoustic qualification
Inputs, expected values, standalone SciPy reference, and comparator were frozen by the separate reference-review workstream before candidate implementation. Original archive SHA256 `a358312f9d9ba28eafca6b037edc4cf38dec841e73a445ecb1b8074cac905f82`. These files are copied byte-for-byte. No comparison tolerance was changed.

From frontend (Node supporting TS stripping and Python with NumPy):
```sh
(cd tests/r11 && sha256sum -c SHA256SUMS)
node --experimental-strip-types tests/r11/replay.mjs /tmp/r11-candidate.json
python tests/r11/compare_candidate.py --candidate /tmp/r11-candidate.json
node --experimental-strip-types tests/r11/extra-controls.mjs
```

Browser: build static Pages distribution, serve at /CFDEI/, run `scripts/test-r11-acoustic-browser.mjs` with `CFDEI_TEST_URL`, `CHROMIUM_EXECUTABLE` (optional) and `CFDEI_BROWSER_EVIDENCE`. The script exercises the actual FIP opt-in diagnostic Worker and receipt download for all 14 positive frozen cases plus exact resonance; checks review guard, receipt hashes, invalidation and no FIP-method change. All 17 independent negative cases and seven extra candidate adverse controls are run in the pure solver replay. Browser UI negative review guards are checked separately; no unexecuted browser negative is claimed.

Candidate approach: lossless exact pressure–flow transfer equations stamped simultaneously with node pressure continuity and signed volume-flow equations (no division by sin(kL)). Complex unknowns are normalized with first reach characteristic impedance; scaled partial-pivot elimination rejects singular or near-resonant cases. Independent FE pressure modes use linear elements with lumped acoustic mass, joined pressure DOFs, open Dirichlet/rigid natural boundaries, symmetric mass scaling and all eigenpairs via Jacobi rotations. 32 and 64 elements per reach; at most 3 reaches/250 free DOF; report first requested positive roots, independent residuals, mass orthogonality, mesh convergence, zero-mode count and signed normalized shapes. Truncated repeated eigenspace requests fail closed. Common physical station tracking uses 17 trapezoid-weighted samples per reach; isolated and repeated clusters must match across both meshes with conservative minimum pressure-subspace MAC lower bound ≥ 0.99. Forced graph has at most 40 nodes/40 reaches. Neither changes FIP empirical or graph method/default.

Scope holds: synthetic, explicitly reviewed ideal reaches/junctions, declared passive fixed-frequency boundary impedances, single-phase gas, zero mean flow, zero distributed loss; no fitted elbow/tee/reducer acoustic equivalence, frequency-dependent impedance inference, field measurement/excitation validation, transverse-mode cutoff verification, mean-flow/loss/acoustic fatigue/EI/API/plant qualification. No licensed external solver or field round trip claimed. No solver defaults, deployment, CI workflow or merge modified.
