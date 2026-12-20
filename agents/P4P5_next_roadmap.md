# Next five — reconciled P3C/P4/P5 development
| Priority | Batch | Scope | Quantitative objective | Effort |
|---|---|---|---|---|
| 1 | P3C closure | Native long-run spatial/temporal comparison and physical tee geometry | 8/8 receipts, 4 sensitivity pairs per geometry across RMS/peak/mean and both half windows; 1 circular vs square comparison, target <=10% on stable metrics | 25% / 75 min |
| 2 | P4A coupled FSI | Actual adapter-linked worker, native preCICE + CCX exchange | 3 coupled cases incl external reference, 3 mesh levels, interface force/work and wet-frequency comparison | 35% / 105 min |
| 3 | P4B physical STL | Refine layers and timestep, regional histories via production worker | 3 native layered cases, 3 coarse/medium comparisons, 3 port/force mappings; quantify Co and y+ | 15% / 45 min |
| 4 | P5A end-to-end | Native worker via Pages UI plus real file importer | 12 full desktop/mobile journeys, 2 repeated-mount series, native CCX 3/3 fragment replay and CAESAR import if available | 15% / 45 min |
| 5 | P5B independent | Owner-approved three-level review and release readiness | 7 independent falsifiers, all 3 application levels and Pages/API/worker deployment topology; no rollout | 10% / 30 min |
P3C and coupled FSI outrank expanding UI options: these are physical result risks,
whereas the Pages interface and existing API tests already execute. Reuse mesh
and signal modules; retain failing physical comparisons and improve only where
evidence shows high value. The 10% target is a diagnostic, not a new release gate.
