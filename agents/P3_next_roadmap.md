# CFDEI next five tasks — P3 evidence reconciled
No merge or public Pages deploy without explicit owner approval. P3A/P3B development
solver/mesh/signal evidence is substantial; physical convergence remains open. Prioritize
physical numerical credibility over cosmetically extending the UI, because actual RMS
changed 55% between coarse/medium elbow and chamfer response changed from 40 to 238 Hz.
P4A/B remain the next planned implementation batch; P3C is a targeted additional
verification/geometry improvement, not a new release gate.

| Priority | Task | Scope | Quantitative objective | Effort |
|---|---|---|---|---|
| 1 | P3C — physical mesh/time convergence | 3-level elbow setup, actual circular tee or independently validated area-equivalent/end-correction limitation; developed flow precursor and y+ | 2 geometries × 3 solved meshes; ≥5 flow-through times for elbow, ≥50 resolved quarter-wave periods for tee; report signed loads, pressure, PSD convergence and changes (engineering target ≤10% on relevant stable metrics, predeclare comparator) | 30% / 90 min |
| 2 | P4A — thermowell VIV FSI | Complete real fluid mesh/motion, compatible preCICE v3 + CalculiX, actual wet structural response | 3 FSI cases incl upstream tutorial, 3 mesh levels, 2-way exchange, force/work balance and independent mode reference | 27% / 81 min |
| 3 | P4B — native STL spool | Real ASCII/binary STL, named patch topology, snappyHexMesh/checkMesh, UI upload region mapping | 3 physically closed spools incl multi-region, 10 parser adversarial inputs, 3 live mesh runs and 3 actual native force histories | 20% / 60 min |
| 4 | P5A — UI/solver/interchange | Connect verified live job, 3D/Plotly lifecycle and authenticated downloads, compare actual FEA importer | 12 real desktop/mobile browser journeys, 2 repeated-mount leak tests, ≥1 real CalculiX and ≥1 real CAESAR import (if available, otherwise report gap) | 15% / 45 min |
| 5 | P5B — independent and release readiness | Three levels, signed engineering review, complete Pages/API split and release evidence | 7 falsifiers, 3-level independent review if owner consents, production build and security/operability verification; no rollout absent approval | 8% / 24 min |

Decision: prioritize P3C over adding more synthetic demonstrations or prematurely
publishing because present physical mesh sensitivity is real. P4A/B reuse P3 validated
builder/signal contracts; execute together to reduce repeated CI overhead. IR requested
after live evidence, review not launched without owner's separate confirmation.
