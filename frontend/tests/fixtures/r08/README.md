# R08 independent structural reference starter package

**Scope**: numerical verification preparation for the approved CFDEI PR31-based R08 roadmap. This is not an implementation, no candidate output has been read, no test of R08 software has been executed, and no EI/ASME/plant engineering authority is asserted. Original seed pack B-FIT-01/02 expected results copied verbatim into b-fit-seeds.json from source SHA256 b043cd99e8723dfde5a3d17edbc135ce1c5c6ca4dac2dc8183f47792e710e524. New input/gate file r08-inputs.json was written before oracle calculation and has SHA256 b0df3d88faa06a3a41504a78f4328fc5e77449f860c57c8056ed25cd53d7e812.

## How to run

Python 3 + NumPy + SciPy (local run: NumPy 2.3.5, SciPy 1.17.0):
    sha256sum -c SHA256SUMS
    OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python r08-oracle.py

r08-oracle.py assembles energy integrals for axial/bending/torsional linear elastic EB elements from endpoint-constrained polynomials and Gauss–Legendre quadrature rather than copying CFDEI kernel matrices. It reads only frozen synthetic inputs; no candidate imports. LAPACK dense symmetric generalized eigenpairs in scaled coordinates, stable-mode inverse subspace refinement followed by original-matrix mass metric residual/orthogonality checks. Arc stiffness is a convergent chord idealization; mass is integrated along exact declared circular arc (not chord length), torsional polar mass is steel-only. The synthetic node FORK is an ideal welded branch without additional fitting mass/rigid offsets or local flexibility; all arc flexibility multipliers explicitly 1.0 for this ideal reference. No pressure, preload, nonlinear contact, nozzle stiffness, shear deformation, transverse rotary inertia, fatigue, actual tee/elbow code factors or source-authority claim.

r08-expected.json contains full reference results, exact geometry/node IDs, three mesh levels, normalized mode vectors, signed static reactions and support actions, mass metric residual and orthogonality, true centreline member lengths/assembled mass, transformed and order-permuted comparisons. It does not hide low modes or near-zero artifacts. Initial LAPACK subset eigensolve failed the frozen residual gate on the finest 3D mesh; it was replaced with the stated full scaled eigensolve and inverse subspace refinement, not a tolerance relaxation. A direct free-free eigensolve also demonstrated that raw near-zero absolute band counting may miss a physically exact rigid-body mode from roundoff; the independent rigid displacement basis and support-row nullspace establish exact rank, verify negligible backward stiffness residual, and compare against raw low-mode subspaces. Signed raw eigenvalues and raw frozen-band zero counts are retained in the reference output.

## Benchmarks verified within the reference oracle, not CFDEI

- Six cases of dry/filled prismatic 6m pipe under cantilever/simply supported/fixed-fixed boundary conditions. First six positive bending modes (three repeated pairs) compared with exact roots of the classic continuum boundary characteristic equations; max refined relative analytic discrepancy 9.655e-6 (0.0009655%). Analytic first frequencies dry 4.475728508 / 12.563560282 / 28.480181070 Hz and filled 3.474139128 / 9.752056294 / 22.106817082 Hz. Exact mass and signed static point load comparisons match B-FIT-01/02 (closed form displacement, moment, nominal stress and forces).
- R400 tangent arc + nonplanar ideal welded fork: reference six modes 3.628366731, 5.502979635, 12.146688435, 12.555795571, 19.229244001, 39.026444988 Hz; exact arc-mass-integrated total 344.876005809 kg; 4/8/16 mesh max final change 8.0424e-5 relative. All six reference generalized mass-metric residuals and orthogonality satisfy frozen gates.
- Rotated identical frame with transformed directional springs and loads: max frequency difference 1.36e-9 relative; minimum mass-consistent MAC >0.999999999999; signed displacement/rotation vector transformation checked; member/node ordering test 1.26e-9 relative. Positive mode vectors are mass normalized with the independent assembled M, not actual observed vibration displacement.
- Exactly repeated bending pair deliberately transformed by 45°: individual MAC diagonals 0.5, squared singular values of mass-consistent eigenspace overlap exactly 1 to roundoff. This falsifies naïve individual MAC mode-sign/order checks by themselves.
- Anchor removed, only two directional springs: analytic rigid nullspace dimension **4**. Free-free model: **6** rigid motions. Neither supplies supported operating eigenmodes from residual positive elastic values. Raw eigenvalue artifacts and subspace checks are recorded.
- r08-negatives.json contains ten explicit mutated geometric/material/restraint models + two stale/repeated-mode test vectors with expected typed dispositions; no candidate execution. These expected statuses are derived from R07 proposed contract. If the actual implementation has equivalent names, version the mapping explicitly; never report any current engineering mode/positive disposition for an invalid/missing scenario.

## Candidate comparison methodology (future)

Run: python r08-compare.py candidate.json. This accepts an independent adapter export (data only) with:
- input_sha256, fixture: "frame3d" or "uniform"; for uniform boundary, filled.
- reference_mesh_divisions_per_member: 16 (frame 16 each straight, arc 2×; uniform two half-length beams 16 each).
- frequency_hz: exactly six increasing positive modes (allow equal values).
- xyz_m: [x,y,z] for every physical mesh node; order arbitrary, unique coordinate correspondence within 1e-6 m.
- modes_xyz_rotxyz: 6 × node_count × [ux,uy,uz,rx,ry,rz], any consistent nonzero amplitude. Exact geometry/source model, source/operating receipt and method revisions must be verified separately.

Comparator reassembles reference M independently and requires the six sorted frequencies within preset 0.5%, mass metric MAC ≥0.90 for distinct modes or repeated-pair subspace squared cosines ≥0.90, reference-mass orthogonality max 1e-6. It only accepts exact reference mesh coordinates; different meshes require a separately verified common physical interpolation/mapping before shape comparison, not a guessed mapping. Candidate residual, refinement gates (≤1%), source/operating review and model completeness remain separately mandatory. comparator-selfcheck.json is comparator plumbing checked **against the oracle's own data**, not a candidate result.

## Required later authority

Actual CAESAR II or another authorized operating model with matched supports/engagement, material E(T), temperature-dependent section and mass, fitting flexibility/mass, preload/geometric stiffness, source-custody data and independent human review are still outstanding. Sparse scale, nonlinear contact, measured modes/forces, local stress and fatigue, code qualification and Windows owner workflow remain separate gates. No release implication from this synthetic reference.
