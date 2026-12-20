# CFDEI P3C–P5 development handoff — 20 December 2026
PR #1 is draft and must not be merged or deployed without owner approval. Production
candidate 3406fe7bdc51afb729fcfd50bf4b342e5317aa6c has P3C 2-rank long-duration
spatial/temporal campaign, closed-volume STL topology and explicit port mapping,
a conformal moving-fluid thermowell mesh and blind-bore C3D8 solid, and UI result
and telemetry repairs. Additional replay and responsive fixes follow this candidate.

Evidence semantics: actual OpenFOAM v2512 native histories are not certified
plant loads. The screen is not calibrated against licensed EI/ASME tables beyond
the earlier documented P1 evidence. The tee and crossflow chamber are square
area-equivalent surrogates (no circular junction equivalence). The structural modal
and fixed-fluid transient tests are uncoupled; native preCICE XML validation is
not bus execution. No adapter-linked container or two-way exchange has been
demonstrated. STL tests lack prism layers, and the bent case startup Co exceeds 1.
Actual browser tests use the explicit synthetic regression mode only. CalculiX
force fragment import tests do not represent CAESAR or spool FE model validation.
One binary CCX replay rejected a long unformatted floating-point DYNAMIC card
in the harness; actual OpenFOAM force export is retained and the fixture formatting
is corrected. No claim of complete convergence unless all live runs and comparison
receipts are available.

Reference: prior P3 native evidence https://drive.google.com/file/d/1deYzGJPZCsmNMbnqLPFimAsyP7VVk_0n/view
and current evidence folder https://drive.google.com/drive/folders/1POt5NqfDA1-3nOHSZI4jsuSeNwWq7nnW.
Independent review requires separate owner approval; review prompts are passive.

## N1 delta
Review 9 raw native P3C histories and 6 layered native v2512 runs / 8 regions;
reproduce spatial, temporal and bandwidth effects, never infer convergence from
execution. Investigate circular tee lowest bin 7.874 Hz and elbow fine RMS
-31.33% from medium. Distinguish actual 12 failed browser journeys (missing
packaging in Kombu Redis import) from subsequent reruns/archival replays.
Check exact native-window RMS against independent integration, filtered ratios,
settings/export revisions, owner/job isolation, silent socket polling fallback.
Repeat native two-participant FSI, distinguish adapter compilation from coupling
and preserve missing upstream reference. No IR initiation until owner approval.

## N2 review delta — active native defects and actual evidence
Prior f2c9919 12/12 actual end-to-end live browser runs, 6/6 native STL repeat;
coupled 3/3 first-force-exchange failures (FSI/rho dimensioned syntax), upstream
dangling symlink. Correct candidate uses dimensioned rho/nu, exact pinned
participant inputs and common explicit case end time; independent observation
of actual mapped force sums and solid nodal work, no fluid-side work residual
claim. Verify input meaning, energy, accepted windows and wet eigenmode separately.
FIP report preserves primary SPL and shows nominal band, half-window/drift
diagnostics; distinguish low-bin startup from physical mode. Multi-wall UI maps
each additional wall to explicit physical node and centre; phase-aligned sum
not RMS sum nor duplicate extra FEA load. Check at least 4 Welch segments,
all axes/pairs, and 16-cpd native refinement. Reviewer remains passive until
owner explicitly authorizes.
