# Stage 1 — Independent engineering review onboarding prompt (prepared, not issued)
Only initiate if owner explicitly approves IR. Draft PR #1 remains unmerged.
Repository reallakshman19/CFDEI; exact tested code 115bca058c27dafcf9b7308ae5cd4c2ca3fdb604.
Read original phasewise roadmap, P1/P2 concept/receipts, P3 concept, actual v2512
raw evidence (Drive archive 1_7UkNtlanvlQTSd_e1_vTU-i_R-wy1y6), final exact-head
CI 50570320707, and production source. Derive hypotheses before reading producer summaries.
1. Independently recreate at least two elbow and two dead-leg variants with distinct
   mesh sizes and geometry; check normals, areas, internal/shared faces, Jacobian and
   native checkMesh, real v2512, no generated signals as substitutes.
2. Compare six raw native total/pressure/viscous/porous cases and two restart overlaps;
   hand-calculated signed vectors, energy, mean, RMS, PSD integration and anti-alias.
   Re-evaluate Euler convention and FEA unit/frame/time series.
3. Independently calculate ideal gas density/gamma/Cp, acoustic Courant and c/(4L),
   explain radiation/end correction and square-vs-round hydraulic diameter. Distinguish
   local pressure SPL from Carucci–Mueller sound power; challenge mitigation inference.
4. For IDDES review turbulentInlet and y+, 40-iteration precursor, residence time,
   mesh sensitivity (~55% axial RMS change), residuals, actual duration; propose equivalent
   convergence benchmark, no post-hoc tolerance. Audit controlled EI AVIFF and ASME
   PTC 19.3 TW-2016 references, explicitly identify unlicensed/missing evidence.
5. Challenge P2 owner/auth, cancellation, worker loss, migration and NeqSim in real runtime;
   separate actual browser/exports from physical simulation. Provide raw immutable
   receipts, independent comparator inputs, false-positive/false-negative list, 5C+2G.
Return Stage 1 concept, finding register, MCDA and exact revision. Do not fix or merge
without coordinator assignment.
