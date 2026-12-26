# R23 actual authored-source planar sparse TREE diagnostic

**Source-linked, fully coupled synthetic planar static and first-three-modal exercise. Not arbitrary cyclic/3D, contact, operating or plant qualification.** All properties and supports are separate, hypothetical reviewed assignments, never inferred from UXML geometry/glyphs, catalogue, or source REST names.

Independent source controls frozen in commit `3a9b4b7` before candidate core/adapter implementation. JSON SHA-256 `292b51c2323aa297534d7e03f377253df2e36e7d7d7e1310b6b599a40396e574`, Python reference script SHA `5297d4b20557bb2680b33fb80c2cfa4642f0425313e06c97eaa973fca705c1fa`. Actual UXML byte hashes are in the reference. Python independently verifies reciprocal explicit ports, physical coordinates, source support stations, dry mass/declared tee mass, sparse 6×6 element assembly, SciPy direct statics/eigsh. The small 8-joint source was created via real authoring primitives with an unequal branch section and distinct density/E. The larger exact batch fixtures come from `test-r23-large-authoring.mjs`; normal UXML parser envelope remains unchanged.

A source review supplies every physical node (explicit X/Y/Rz fixed DOFs, bilateral nonnegative spring stiffnesses, signed nodal forces/moment, basis, exact support-row ID) and every physical straight PIPE/TEE leg (exact source component, segment, edge IDs; explicit E, A, I, line mass and interpretation). Physical positions and reciprocal topology remain source-derived; the complete source topology hash, original SHA, revision and review SHA are bound. PIPE nominal dry section/mass must agree with source; TEE equivalent stiffness is hypothetical, dry leg mass allocation must sum to declared tee dry mass. No support installed mass is inferred. Missing/extra/duplicate source rows, changed source geometry/identity, cyclic/disconnected/unsupported nonplanar geometry, missing review, unknown elements and invalid properties refuse.

The existing sparse block tree factorization has been generalized to explicit heterogeneous member properties, bilateral X/Y/Rz springs and signed nodal loads. Original fixed fixture remains unchanged. Generic planar source exercise uses block inverse subspace iteration and an 8×8 symmetric Rayleigh–Ritz projection, avoiding close-mode sequential deflation-error floor. No independent acceptance gate is relaxed. Full physical tree is assembled, actual free stiffness graph connected (no duplicate submodels). General loops, 3D, shear, pressure, preload, friction and modal response are excluded.

## Actual source-linked results
| Authored joints | Working physical nodes | Free structural DOF | Members | Source stations | Reviewed active spring stations | Mass kg | First 3 frequencies Hz |
|---:|---:|---:|---:|---:|---:|---:|---|
| 8 | 10 | 27 | 9 | 2 | 2 | 196.985967918 | 24.667337517 / 26.808896668 / 43.076641285 |
| 1,000 | 1,101 | 3,300 | 1,100 | 101 | 98 | 28,448.192561546 | 0.159462718472 / 1.002184930247 / 2.812024184006 |
| 5,000 | 5,514 | 16,539 | 5,513 | 514 | 511 | 142,023.687369505 | 0.169996921286 / 1.068578057362 / 2.998628041242 |
| 10,000 | 11,029 | 33,084 | 11,028 | 1,029 | 1,026 | 283,990.847571902 | 0.159462718465 / 1.002184930247 / 2.141446109336 |

Physical authored counts are not solver DOF counts. All four tiers matched independent frequency gates (1e-6 rel), signed static compliance/probes/reactions (1e-7 rel or frozen absolute envelope), dry mass (1e-11 rel), mass orthogonality, true K−λM residual and X/Y/Rz component closure; exact source SHA and topology/review digests verified. 10k aggregate modal residual ≤2.44e-9, component ≤2.00e-8, static residual 2.84e-13, signed equilibrium ≤1.20e-14. 10k kernel time 2.316s, explicit typed buffers 16,678,096 bytes; source preparation 7.241s and complete revalidation+solve 11.423s, process peak RSS 453,386,240 bytes across four tiers (not dedicated numerical arrays/browser RSS). Frozen bound 60s, 32MiB numeric buffers, max 12,000 physical nodes/36,000 free DOF; no cap was relaxed. Actual source frames remain REVIEW ONLY. Inactive first branch source rows are explicitly synthetic inactive choices, not actual engagement.

## Reproduce
1. Generate exact larger synthetic UXML files and receipts in existing batch exercise `scripts/test-r23-large-authoring.mjs`.
2. Reference freeze is already sealed; verify SHA (don't regenerate to tune).
3. `CFDEI_BATCH_EVIDENCE=/path/to/r23-large-authoring CFDEI_BROWSER_EVIDENCE=/path/to/evidence node --max-old-space-size=2048 --experimental-strip-types scripts/test-r23-actual-source-tree.mjs`
4. Optionally run `CFDEI_SOURCE_TIERS=small` for focused small model with adversarial checks; `CFDEI_BATCH_PARSER=/path/to/largeAuthoring.ts` supports isolated test checkout before integration. The default parser is the separate exact batch writer parser.

Full detached explicit review JSON and receipt JSON for all tiers were written to evidence. No release/default change. General arbitrary 3D or cyclic source networks and real operating qualification remain held.

## Exact source file and worker panel
FIT network has a separate opt-in "exact authored-source planar tree review and solve (synthetic only)" panel. It requires an actual exact batch-writer UXML file, separate complete reviewed assignment JSON and fresh explicit scope confirmation. Worker recomputes actual source byte SHA-256, normalizes the exact writer dialect as fresh revision zero and verifies topology/review hashes before assembling. It refuses mismatched source bytes, stale assignments, unknown source families and oversized files; cancel terminates Worker and guards generation. The ordinary UXML input cap and all existing solver defaults remain unchanged.

Reproduce exact browser fixtures by first running the batch authoring numerical stage. Then run `test-r23-actual-source-tree.mjs` with `CFDEI_BATCH_EVIDENCE` set to its `r23-large-authoring` evidence directory; this generates complete exact `r23-actual-source/review-small.json`, `review-1000.json`, `review-5000.json`, `review-10000.json` and numerical `receipt-*.json`. Then serve compiled dist under /CFDEI/ and run:
```
CFDEI_TEST_URL=http://127.0.0.1:4235/CFDEI/ CHROMIUM_EXECUTABLE=/path/to/chromium \
 CFDEI_BATCH_EVIDENCE=/path/to/r23-large-authoring CFDEI_BROWSER_EVIDENCE=/path/to/evidence \
 node scripts/test-r23-actual-source-browser.mjs
```
The optional `CFDEI_SOURCE_REVIEW_EVIDENCE` variable points directly at a pre-generated `r23-actual-source` directory when the browser evidence output is different. Actual browser receipts named `r23-actual-source/browser-small.json`, `browser-1000.json`, `browser-5000.json`, `browser-10000.json`; browser group report `browser.json`, screenshot `source-tree-10000.png`.

On integrated 5567382 candidate, prior optional synthetic sparse worker changes only:
- replace `sparseTreeFrame.worker-S6C8Qilz.js` SHA `208d05ebd9194bf4d92859fef27058a8feba12c86ff3a87847050245de8d3f08` with `sparseTreeFrame.worker-BlAixHnO.js` SHA `119109c83527bdac85f60164dcd9fe9dcd8f680e3e6e7692bdcd8b961311cdb0`;
- add `sourcePlanarTreeBatch.worker-CePHGnf5.js` SHA `60d5e320d9f56b6ef39c90ea997f6a9a59ee0f30e4395f8b88f60b96612edd40`.
All other 17 prior worker asset prefixes remained byte-identical. Prior synthetic tree regression separately passed.

Actual integrated Chromium desktop: 3/3 journey groups passed; small, 1k, 5k and 10k exact source + separate reviewed assignment files actually selected, parsed, SHA checked and solved in browser Worker, with downloaded full receipts. Source replacement invalidated previous receipt; mismatched actual file bytes refused before parsing; cancellation during held Worker request prevented late adoption. Zero browser page errors/external/API requests. Worker kernel/action-to-receipt times (ms): small 54.6/428.4, 1k 1162.8/2607.2, 5k 1976.8/6610.7, 10k 2988/12550.3. Complete integrated numerical replay also passed all four tiers; peak process RSS 517,054,464 bytes (includes actual UXML parser, topology, review and analysis across all tiers). Source SHA, authored and working counts are exact across worker receipts.
