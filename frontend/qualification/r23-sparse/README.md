# R23 supplemental actual sparse planar tree static/modal diagnostic

**A genuinely coupled generated branched structural fixture, NOT a qualified arbitrary piping-frame solver.** Baseline exact PR38 `917a4c1298f6856b9f51c5f5e53b93354c6b7d86`. This is independent of prior R23 pinned single-span exercise and of the existing authored geometry/editor/solver limits. No existing solver default, release, workflow or deployment change.

## Problem and boundary
Existing reviewed spatial modal solver assembles dense matrices and bounds physical geometry at 120 nodes / 180 members with 1,000 dense DOF; scaling dense algorithms to 1k/5k/10k general free structural DOF is not an honest industrial verification. Geometry authoring is separately capped at 1,000 joints. This supplemental diagnostic builds and solves a *different*, expressly reviewed synthetic planar tree. It does not enlarge authoring or existing solver limits.

- Uniform true planar Euler–Bernoulli beam members with physical coordinates, global X, Y and rotational Z DOFs, axial and flexural stiffness, section/mass from OD 168.3mm, wall 7.11mm, E 200GPa, metal density 7850kg/m³ and water density 998kg/m³. Fully explicit fixed DOFs and 100MN/m bilateral axial ground springs.
- A continuous backbone with a genuine 3+ incident-member junction in each module and upper/lower oblique branches; intermediate backbone axial DOFs remain free and coupled across all modules. The physical graph is one connected tree, and the reduced stiffness graph is actually connected (verified from nonzero reduced matrix entries; no independent duplicate submodel solves). Static unit +X force at the first junction transfers about 59.39% of its displacement to the neighboring backbone junction, proving cross-module influence.
- Each edge assembles full 6×6 planar local stiffness and consistent mass, transforms into global axes, and contributes three-by-three diagonal and child/parent off-diagonal blocks. Both mass and stiffness preserve cross-node coupling. Acyclic parent-before-child topology permits direct block Schur elimination and linear forward/back substitution. Fixed DOFs are exactly imposed with no penalty. Singular/ill-conditioned pivot refuses rather than regularizes. Mass matrix stays sparse.
- Three low modes obtained by generalized inverse iteration using the actual sparse structural equations, M-orthogonalization and direct normalized Kx−λMx residual, including separate X/Y/rotational component closure. Static signed forces and moments, support-spring reactions and fixed-DOF reactions balance globally about declared origin. This is not an analytical single-span sine mode approximation.
- Synthetic fixed fixture only, no arbitrary authored/imported models, loops, 3D, elbow flexibility, Timoshenko shear, contact, gap/friction, pressure, geometric/prestress, thermal, damping, forcing response or fatigue. These remain HOLD.

## Pre-implementation freeze
Independent Python NumPy/SciPy sparse assembly, spsolve and eigsh pre-date the candidate. Initial freeze `6ed9605`; revised freeze `3cfeda6` was still before any candidate source and strengthened the fixture from individually restrained modules to connected free axial backbone with explicit bilateral springs. Reference JSON SHA-256 `a56eee875a2f1a80e5443211cc24a0f1f40c60a01bb3bff41d2f7328ff29f2d3`, script `0fd6ebe96e284670e973b1624967388f9a275ac3b5be51136f91be37fabdfe14`. Tests assert this digest. No independent tolerance was relaxed; new componentwise residual check adds stricter acceptance.

| Exact requested free DOF | Physical nodes | Beam elements | Branch junctions | Axial springs | Total wet mass kg |
|---:|---:|---:|---:|---:|---:|
| 1000 | 401 | 400 | 100 | 100 | 21,529.438274 |
| 5000 | 2001 | 2000 | 500 | 500 | 105,668.743292 |
| 10000 | 4001 | 4000 | 1000 | 1000 | 210,850.842831 |

All nine frequencies match independent sparse SciPy (first three approximately 1.904152797 / 4.775290763 / 18.148026628Hz); nearly tier-invariant low modes are expected from the same long first two branches, not evidence that full assembly was skipped. Each tier solves a distinct coupled matrix; static compliance 10.348540596 / 51.679044586 / 103.343244506 J, signed global forces/moments and distributed displacement probes verify the entire network. Static equilibrium residual is ~5e−14, componentwise ~8.1e−14; actual K−λM residual <5.3e−10, componentwise <5.33e−8. Signed global equilibrium closes ~1.12e−14; modal mass and orthogonality meet frozen gates. At 10k the external applied load is [−300 N, −1,800,000 N, −1,799,846,811 N·m] and supports return the equal-and-opposite signed actions in numerical tolerance.

Explicit cumulative Float64Array allocations 357,312 / 1,778,112 / 3,554,112 bytes (not JS graph object overhead or whole browser RSS). Observed Node timings from one isolated run 73.2/276.2/605.6 ms; subsequent contended runtime after additional componentwise closure 2302/3404/4697 ms, within frozen 10s cap. Frozen SciPy reference time 322/1031/2089 ms. Runtime varies and is not a performance guarantee.

## Reproduce
```
# Verify, do not regenerate against the candidate.
sha256sum tests/fixtures/r23-sparse/frozen-frame-reference.json
CFDEI_BROWSER_EVIDENCE=/tmp/r23-tree-evidence node --experimental-strip-types scripts/test-r23-sparse-tree.mjs
npm run build:pages
# Serve dist under /CFDEI/ on localhost.
CFDEI_TEST_URL=http://127.0.0.1:4234/CFDEI/ CHROMIUM_EXECUTABLE=/path/to/chromium \
 CFDEI_BROWSER_EVIDENCE=/tmp/r23-tree-evidence node scripts/test-r23-sparse-tree-browser.mjs
```
The new opt-in FIT desktop panel evaluates this exact fixed synthetic fixture in a worker, with reviewed tier, canonical SHA-bound local JSON receipt, invalidation and cancellation. No prior source or engineering verdict can be inferred.

## Remaining industrial requirement
Large synthetic actual sparse 2D tree solved, but 1k/5k/10k **authored and arbitrary branched 3D** full analysis remains open. Next bounded engineering work: sparse 3D frame assembly with six DOF/node and validated rigid/flexibility connections; graph ordering with sparse multifrontal or preconditioned iterative solves for loops, scaled and separately monitored DOF residuals; Lanczos/shift-invert or LOBPCG multi-mode completeness/orthogonality/pivot controls; explicit memory limits for symbolic fill; real authoring data structures avoiding repeated O(N²) scans and immutable append copies; explicit source-linked model adapter, support/operating review, load mapping/traces and user Windows trials. Independent real fixture comparisons, final stack CI, release/default approval and plant qualification remain separate.

## Actual desktop acceptance replay
Three journey groups passed in 1440×900 Chromium, with no page errors or external/API requests. Actual browser worker receipts at 1k/5k/10k free structural DOF independently matched signed static and all modal metrics; kernel 357.2 / 662.6 / 883.3 ms and action-to-receipt wall time 1,658 / 1,573 / 1,242 ms (one observation). Tier edit removed current receipt and review; cancel during held worker request prevented any late receipt. Actual downloaded JSON and screenshot are in browser evidence. Web build succeeded; frontend TypeScript check is separate. No change to existing authoring or solver defaults.
