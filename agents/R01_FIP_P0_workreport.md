# R01 FIP numerical integrity and EI scope containment
## Scope and decision gate
Stacked draft on the PR32 G0 public development baseline; no merge, deployment, pilot seal, backend or unrelated mechanism modification. The strict full-evidence gate remains held. The graph diagnostic is a lossless mass-lumped pressure FEM, not a lock-in, stress or fatigue prediction; no change to serial acoustic equations or EI valid-domain empirical equations.

## Findings and disposition
| Finding | Change | Acceptance |
|---|---|---|
| FIP-01 (P0): 250.215 Hz for a 90 Hz open-rigid reference when user tolerance was 0.01 | Bound the requested tolerance to at most 1e-14, finite stiffness/mass/scale checks, positive exact mode count, constant-pressure null mode validation, independent dimensionless and generalized residual checks, orthonormality, requested and 2× mesh convergence. Refuse invalid results rather than return clipped zeros or fewer modes. | Per-mode analytic error ≤0.5% at refined reference mesh; relative requested/refined change ≤1%; scaled and generalized residual ≤1e-6; orthogonality ≤1e-8; null residual ≤1e-10. Both meshes must fit 360 free DOFs; count 1–16; sweeps 1–150. |
| FIP-02 (P1, safety containment in R01): oversized sidebranch returned extrapolated LOF despite warning | Refuse branch ID > main ID, sonic/supersonic velocity, nonfinite intermediates before any LOF. Enforce in scalar and network paths. Do not reinterpret source bores. | Original ratio 3 and zero-flow variant rejected, Mach ≥1 rejected, valid and zero-flow control preserved. |
| Stale and failed results | Graph quality version and diagnostics required for current receipt; EI values checked against current domain/result. Invalidate stale scalar local-draft results without removing inputs. Failed worker cannot produce current graph result, LOF or result export. Legacy JSON remains available as input-only draft. | Tampered residual, quality, mode count, mesh and LOF rejected; actual browser negative and positive flows. |
| Inherited G0 | Keep original PR30 falsifier archive. Assert unchanged unrelated falsifiers exactly; separate R01 replay disposition for two FIP findings. Archive G0 worker manifest; only common local worker may change. | Seven unaffected worker hashes byte-identical; all eight current worker hashes verified. |

## Independent numerical benchmarks (local, on final kernel)
References are the existing frozen analytical seeds and continuum boundary/flow equations, not a candidate-derived expected result. See `frontend/scripts/test-r01-fip-independent.mjs` and the generated `browser-evidence/r01-fip/independent.json`. 22 checks passed.

| Case | Expected Hz | Actual Hz | Max relative error |
|---|---|---|---|
| Original audit, 32 elements, tol 0.01 | 90 | 89.990964 | 0.01004% |
| Uniform open–rigid, 128 elements | 90, 270, 450 | 89.999435, 269.984752, 449.929410 | 0.01569% |
| Uniform open–open, 128 elements | 180, 360, 540 | 179.995482, 359.963858, 539.878024 | 0.02259% |
| Uniform rigid–rigid, 128 elements, one zero | 180, 360, 540 | 179.995482, 359.963858, 539.878024 | 0.02259% |
| Three equal open arms (24 elements/arm) | 90, 180, 180, 270 | 89.983937, 179.871517, 179.871517, 269.566486 | 0.16056% |
| 2:1 area stepped open–rigid tube | analytical pressure / volume-flow continuity | 70.527692, 289.396064, 430.281541 | <0.5% |

The candidate returns requested-mesh modes; doubled-mesh solutions are quality checks, not substituted silently. The runtime fail-closed 1% refinement rule is not a mathematical guarantee of 0.5% absolute accuracy on arbitrary networks. Highly contrasting properties, unresolved very-low eigenvalues, insufficient convergence, or excessive DOFs are refused. The 8-element four-mode star formerly accepted now fails mesh adequacy; the convergence regression uses 12/16/32 elements and asserts the 8-element refusal. The independently derived long three-leg shared-network frequency 8.057500326 Hz is reproduced at 8.057233368 Hz (0.00332%).

## Source crosswalk and outstanding holds
The preserved 21-case/88-check ledger now has 11 complete in-domain LOF matches, 74 mapped numerical passes, two unchanged Strouhal discrepancies, four missing-input checks, and one new explicitly held source check (VERIDIAN_LINE_4: branch/main ID 1.0000054779812544). It is not rounded or forced into the correlation. Seven independent refusal classes remain; published EI/legacy line 7 discrepancy remains. No 88/88 source qualification claim.

Five inherited G0 holds: original PST-3D source hashes and independent row reconciliation, original sketch fixture numerical/browser with exact digest, operating-state/nozzle review. R01 source bore reconciliation is separately held. Engineering release WITHHELD, regardless of public developer CI. Actual installed/operating plant benchmark, dissipative acoustics, flow-coupled excitation/lock-in, acoustic fatigue and serial reflection/transmission validation remain out of R01 scope.

## Regression evidence
Local build passed with pre-existing bundle-size warning. 46 inherited numerical/presentation suites passed in the regression sweep; final independent suite passed 22/22; hosted workflows rerun exact candidate. The G0 public gate continues to fail on any non-authorized hold, public suite failure or worker mismatch. Strict full evidence remains a separate failing gate while holds exist. Browser and CI receipts must be checked at exact candidate SHA before declaring ready for the next stage.
