# R23 bounded industrial-scale verification candidate

**NOT full industrial network solve.** Based on PR38 commit `917a4c1298f6856b9f51c5f5e53b93354c6b7d86`. The plan calls for 1k/5k/10k authored and solved tier qualification. Here the coverage axes are separately reported, not treated as interchangeable:

| Requested tier | Actual authored geometry | Existing full FIT/AIV/FIP analysis | Separate synthetic one-clear-span FD exercise |
|---:|---|---|---|
| 1,000 | Verified through authoring primitives: 1,000 joints, 999 pipes, 99 interior support stations; 1,099 working physical nodes, 1,098 working edges, connected | Explicitly refused by existing bounded engines/editors | 1,000 free **scalar** DOF; 1,002 mesh nodes |
| 5,000 | REFUSED by the existing exact-joint authoring cap. No subset. | NOT RUN, unsupported | 5,000 free scalar DOF; 5,002 mesh nodes |
| 10,000 | REFUSED by the existing exact-joint authoring cap. No subset. | NOT RUN, unsupported | 10,000 free scalar DOF; 10,002 mesh nodes |

The existing 1,000-joint and 1,500-component limits are preserved and centralized for interactive add, direct validation/export and early import preflight, including older catalogue draft import. This closes the raw draft validator/export count bypass without lowering the existing supported scope. Shared graph editor: 200 nodes/400 edges, FIP acoustic editor: 80 nodes/120 edges, spatial modal candidate: 120 nodes/180 members and dense diagnostic 1,000 DOF. These are not increased. Existing solver defaults remain unchanged.

## Frozen independent references
The Python script and resulting independent reference JSON were committed before the diagnostic implementation in local commit **f68e21b**. Reference file SHA-256 `314f0d58ffaff4b250bf6571ccff3ab2069cbbe40b42f85c7911d1cd5c046029`; reference script SHA-256 `580c67e35b30ca5f04aebde7c0c5c6ce6a267f2c5dbb00163befa87fde224d40`. Test asserts reference digest and frozen tolerance gates. No tuning against candidate.

The diagnostic is a synthetic 20 m uniform simply supported, water-filled pipe in one transverse plane, OD 168.3 mm, wall 7.11 mm, E 200 GPa, metal 7850 kg/m³, fluid 998 kg/m³. The discrete simply supported EB stiffness is the square of the one-dimensional Dirichlet second-difference operator. Its discrete sine eigenbasis is known; candidate computes Rayleigh energy from adjacent differences, mass-normalizes each mode, checks residual against sparse Laplacian action, and recovers the first three EB frequencies. This is an O(n) fixed-fixture exercise, **not** an arbitrary sparse eigensolver, engineering response, model-derived industrial frequency, or general frame matrix eigen residual. It has no branch, fitting, contact, damping, shear, preload, interaction, thermal or plant qualification. The independently coded Python continuum and exact discrete spectrum are the references. Results remain REVIEW ONLY.

Node diagnostic results (one run; timings include JIT variation):
- 1000/5000/10000 first mode: 0.878033421657797 / 0.878034113494937 / 0.878034135149454 Hz.
- All nine discrete relative errors ≤5.62×10⁻¹⁵; largest continuum relative error 7.39×10⁻⁶. Largest dimensionless Laplacian relative residual 2.35×10⁻⁹. Modal mass/orthogonality checks met.
- Explicit eigenvector allocations 24,048 / 120,048 / 240,048 bytes. Observed kernel times 147.62 / 173.64 / 7.48 ms; Node high-water RSS before authoring 86,351,872 bytes. RSS is the process measurement, not dedicated solver buffers or browser RSS.
- 1000 authoring/export kernel times 790 / 1,337 ms, UXML 3,662,653 bytes, SHA `4c0579a66aa350db9e4179f582493aacd0dc5518d84161f70baa42ade7de4482`; independent Python exchange reconciliation: 999.0 m nominal tube, 28,235.319972894642 kg dry tube mass, exact reciprocal connections and 99 declared host stations. Excludes support/fitting installed mass and structural response.

A separate opt-in desktop diagnostic is mounted inside FIT network workspace. The fixed synthetic source values and analysis-vs-authored node distinction are displayed. Explicit review, exact tier, input SHA, cancellation, invalidation on edit, bounded output and local JSON export are required. Worker is terminated on cancellation and stale generation is refused. Existing worker engines are not changed.

## Reproduction
```
# Confirm reference hash (do NOT regenerate to tune acceptance).
sha256sum tests/fixtures/r23/independent-scale-reference.json
CFDEI_BROWSER_EVIDENCE=/tmp/r23-evidence node --experimental-strip-types scripts/test-r23-bounded-scale.mjs
python scripts/verify-r23-authored-geometry.py /tmp/r23-evidence/r23-scale/industrial-1000.uxml
npm run build:pages
# Serve dist under /CFDEI/ on localhost.
CFDEI_TEST_URL=http://127.0.0.1:4233/CFDEI/ CHROMIUM_EXECUTABLE=/path/to/chromium \
 CFDEI_BROWSER_EVIDENCE=/tmp/r23-evidence node scripts/test-r23-scale-browser.mjs
```

Full 1k/5k/10k **authored AND branched solved** engineering verification remains HOLD. The complete final integrated stack, true industrial sparse solver, Windows real-owner trial, solver-default approval and engineering release are not covered. No default, release, workflow or deployment change.

## Actual browser evidence
Chromium 1440×900: 4/4 journey groups passed, no page errors and no external/API requests. Actual browser worker times 3.5 / 19.6 / 111.9 ms; action-to-result wall times 1,151 / 350 / 1,104 ms including worker startup/UI overhead. Three JSON receipts retain exact requested scalar DOF and independent discrete frequencies. Changing tier invalidates receipt and review; cancellation of a pending worker request prevents late adoption. The same desktop authoring workflow restores the 1,000-joint fixture, explicitly rejects requested 5,000/10,000-joint drafts, and exports the previous 1,000-joint draft unchanged after each refusal. Timing is this run only; no browser whole-process memory claim.
