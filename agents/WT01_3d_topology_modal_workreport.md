# WT01 full-source topology and bounded 3D modal diagnostic
Stacked on the WT01 straight source span candidate, no merge, deployment, default-solver change, or plant engineering qualification.

## Reproduction
Import the original WT01 UXML directly in FIT, confirm replacement, then choose **Open full 3D source network**. Exact source SHA-256:
`1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c`.
The old straight-only graph contained 20 nodes, 12 edges and 8 disconnected groups. The full source topology recovers 19 exact reciprocal source port links, 36 nodes, 35 members, 1 connected group. 21 split pipe axes, 14 fitting/offset paths; four visual-corner elbows remain source CP markers. The explicit midspan OLET host station is 848 mm along its source pipe with 84.15 mm radial offset. Source anchors and original UXML bytes are unchanged. No tolerance snap is required for WT01.

Separate groups may be joined through two graphically selected terminal nodes, exact gap preview, explicit 0–7 mm tolerance and user basis. Only a straight pipe terminal may move; no support or corner movement, no inferred fitting stiffness. Preview lists member length changes. Apply/undo/reset are distinct, original UXML is downloadable.

## Provisional numerical scenario
Common manually entered E=200 GPa, nu=0.30, source nominal pipe OD/walls, metal density, fluid and insulation; source anchor stations N1/N2/N3 chosen as hypothetical fixed six-DOF joints. All other restraints explicitly free; no inference of gap closure or spring stiffness. Fittings modeled as reviewed rigid kinematic ties, using source flange/gasket/valve/OLET dry mass where available, otherwise nominal adjacent pipe dry mass per length estimate. Source visual elbow corners are sharp welded junctions without additional arc mass or flexibility, fitting fluid/insulation excluded. This is not an operating model.
Independent reference uses quadrature of local energy integrands and exact constraint nullspace plus SciPy/LAPACK generalized eigensolution (script `frontend/scripts/verify-spatial-frame-independent.py`). The production solver uses assembled closed-form beam matrices, rigid tie coordinate elimination, Cholesky and block inverse iteration. Both use the same explicit reviewed idealized scenario. Final three modes:
| Mode | Browser candidate Hz | independent Hz |
|---|---:|---:|
| 1 | 5.710494097 | 5.710493259 |
| 2 | 6.872824131 | 6.872822873 |
| 3 | 7.803797785 | 7.803796867 |
Max relative difference over all nine level/mode comparisons 1.832e-7, final maximum frequency mesh change 8.621e-6, max eigen residual 8.360e-7. Mesh free DOFs 114 / 240 / 492. Total model mass 1657.40235 kg. Analytical two repeated cantilever modes 9.030659686 Hz vs 9.030364320 Hz; rigid-body and unreviewed scenarios refused. Normalized first-mode joint shape is display only.
Operating-condition result remains NOT ASSESSED: actual temperature-dependent material modulus, elbow radii/flexibility, fitting/branch mass and stiffness, spring stiffness and operating restraint/contact engagement are not established; no EI LOF, pressure, preload, or nonlinear support result. Existing straight FIT and other workers are unchanged.

## Acceptance evidence
`test-fit-spatial-numerics.mjs` covers tolerance, immutability and repair, analytical repeated modes, 3D rotational invariance, mechanisms and review. `test-fit-spatial-browser.mjs` exercises exact WT01 import, review, browser worker, original bytes and separate synthetic 3 mm terminal repair through the UI. The independent Python verifier accepts the emitted scenario/result JSON (extract from browser receipt) and compares all three mesh levels. Hosted CI is a separate gate.

Local exact-code desktop replay: 5/5 checks, no page errors or outbound requests. The 3 mm synthetic gap initially exposed overlapping SVG handles; repair mode now offsets close terminal handles visually with leader lines (coordinates unchanged). The 2 mm tolerance refuses the pair; 7 mm allows explicit preview and selected apply (2→1 groups). The repaired 8.003 m dry nominal uniform cantilever was then solved through the actual browser worker: first two modes 1.483288473 Hz vs independent analytical 1.483285379 Hz (0.000209%); undo returns to two groups and clears result. Original WT01 UXML is byte-identical; all five prior source-span browser checks and six focused numerics passed, and four new spatial numerical groups passed. Independent reference replay was run directly on the actual browser-exported WT01 receipt: 9/9 comparisons.

Hosted first full candidate run 51810333633 passed. Expanded test at ecbba25e detected an actual transient stale result after undo: the graph was disconnected while the prior result waited for a React effect. Corrected by synchronously invalidating the graph-bound result and remounting the review panel for every working graph revision; a late worker callback from an old graph cannot publish to the current graph. The immediate (not delayed or relaxed) browser assertion remains. A new model review is mandatory after repair/undo/reset, even when input fields could have been reused.
