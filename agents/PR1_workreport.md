# CFDEI P1 workreport — draft PR #1
Owner approval: Basic Coding Hygiene + P1, 20 Dec 2026 Muscat.
Base: upstream main aa169f5251a5b9dc8df8f2b2c20f5ee3ef954760; audited ZIP SHA256 99cc692c08783c7bad42e4c5770d093c8f4416c4e720209afe2aac2672450937; 94 files.
Status: P1 implemented and development-validated; qualification gaps retained. No merge/deploy. Scope B01 B02 H01 H02 H10(part).
Plan: https://drive.google.com/open?id=13hXByvxdy30BTWc-QtAntF-8jJ1JzOaT; index https://docs.google.com/spreadsheets/d/1bOvI4ePx7P_4yBbsH6y482hrM2IVo8BXAcRxlopXEl0/edit#gid=251221.
Code candidate: 4a70230b5fcd28c7246b06f344453a048edb28a3; tested tree fca108d6162436847d9fe5a52fff8dc53a75dad3. Draft PR: https://github.com/reallakshman19/CFDEI/pull/1. No solver or plant qualification implied.

## Implementation and evidence — P1
- Exact source remote seed bcb1280f3df315891760c5f95efcac3b2b9b5cde, tree e2b2f8242793cbfb9638bc29da1c25835d4e389b equals original 94-entry local Git tree.
- FIT: diameter dependence, class-range split, span validity, no viscosity/Dt clamps; gap unassessed. Independently evaluated Decimal arithmetic from secondary transcription, controlled EI table verification outstanding.
- AIV: source power, strict floor at >=155, unknown sonic condition conservatively +6 dB, logarithmic summation, explicit attenuation only. Removed unsupported LOF proxy and angle/weld factors. No claimed discontinuity qualification.
- TW: straight/taper and supported step-shank frequency factors, added mass, compliance, Reynolds regimes and strict Scruton condition. Frequency-only; pressure/steady/dynamic stress/fatigue design checks outstanding.
- Actual properties: lazy ProcessContext per worker, supported SI getters, molecular mass conversion, phase mismatch rejected. Explicit supplied basis or actual phase volumetric mass balance. No hidden fallback. Missing data preserved as nullable database value; original source data and SHA in result. CSV & UI warnings, correct selected geometry transfer for supported cases.
- P1 analytical 177/177: FIT 96, AIV 12, TW 22, 47 boundary/negative/custody assertions; WIKA ref fn 2176/545 Hz vs 2175.60/547.86 Hz, fs 778.8/160.6 vs 778.80/160.63; max fn error 0.525%. Corrected oracle arithmetic for two span boundaries using independent Decimal; original failing receipt retained.
- Runtime: actual NeqSim 3.32.0, four spawned JVM processes; real Celery prefork concurrency 4 using isolated SQLAlchemy SQLite broker (not Redis qualification), 4 real NeqSim results + 1 incomplete persisted SQL NULL; API readback verified. Alembic 0002 -> 0003 real SQLite migration succeeded after correcting existing logger qualnames; PostgreSQL migration/test remains P2.
- pytest 5 passed, Python compile and git diff --check; strict TypeScript and Vite production build successful (large chunk warning remains). Existing synthetic geometry/signal tests are not live validation. Actual Chromium 158 browser two journeys with live persisted data, no JS page errors; incomplete row and no false green clearance verified. No live OpenFOAM/preCICE, no licensed plant qualification.
- 5 critical groups: C1 FIT 96 plus OD gap; C2 span edges/FVF/phase mass-flow two-phase balance; C3 AIV 12 plus sonic/155/source sum/explicit path loss; C4 TW 22 incl examples and false suppression counterexample; C5 actual NeqSim and real prefork worker with persisted NULL. G1 source hashes + original five-row CSV preserved; G2 negative/nonfinite and reproducible receipts + real build/browser.
- Sources: EI 2008 Table T2-2 secondary public transcription https://pdfcoffee.com/energy-institute-guidelines-for-the-avoidance-of-vibration-induced-fatigue-failure-in-process-pipework-2nd-edition-january-2008pdf-5-pdf-free.html (not a licensed controlled copy); WIKA verification https://portal.wika.com/thermowell/resource/WFCClient/Verification_ASME_PTC19.3_TW2016_results.pdf; NeqSim https://equinor.github.io/neqsim/thermo/reading_fluid_properties. ASME frequency correlations provisional pending controlled copy validation. Full design and validation not claimed.
- Next P2: auth, path security, worker idempotence/cancel, Redis and PostgreSQL deployment, Pages static build shell; no solver/default change or merge/deploy authorized.

Owner decision 20 Dec 2026: IR not onboarded — continue development validation first. Draft unmerged.

Drive evidence (31 members, SHA256 89d528a1400667f5d879b5f75c52f96004d6365db9499a614dbafaa066262dd5): https://drive.google.com/file/d/1onARL5_vdDba0kadhdxVycu5Fd0M5b9t/view

## P2 — authorized development (2026-12-20 05:42 Muscat)
Parent PR head ae423c5acd32e3c1a966bc7cfd49daabd80ee3ac, tree 261ed091a1684fd9cdf1070cbf0e224f2a12930c. Owner approval: P2 only, actual tests, index and Drive evidence, draft/unmerged. IR deferred by owner. Scope: ownership/auth, upload containment, audited durable cancellation, migrations and reproducible Pages build. No solver default changes or deployment.

### P2 development receipt — 20 Dec 2026
- 40/40 pytest final exact-code replay; actual PostgreSQL 16.2, Redis 6.2.14,
  Celery prefork c4, four real NeqSim JVMs, six persisted screening lines, zero duplicate
  line rows. Original 177-assertion P1 arithmetic test included.
- SQLite and PostgreSQL 0003→0004→0003→0004 preserve legacy nullable FIT and job
  metadata, refuse destructive owned downgrade; fresh migration and alembic check pass.
- Six simultaneous claim attempts → one claimant; queued/active/completed cancellation,
  real silent process-group cancellation 0.17175 s, duplicate delivery, worker-loss
  watchdog stops real child, stale Redis ignored, export revision success/failure,
  Redis subscription cleanup. Synthetic QA not asserted.
- Actual Chromium on /CFDEI/ static project base, offline/configured API, auth/STL upload,
  real Redis/Celery synthetic-regression execution and authenticated provenance-marked ZIP.
  First failure: test receipt accessed a detached ORM record (fixed). First browser
  failure: cross-origin Content-Disposition unavailable (fixed and replayed).
- Strict tsc/build, npm ci, normal and Pages builds pass. Docker unavailable locally;
  CI Docker jobs configured (not claimed completed). No live OpenFOAM, preCICE/CalculiX
  or plant qualification, no release, merge or Pages publication.
- Owner scope respected. Stage 1/2 review prompts and concept note prepared only;
  await explicit IR consent. P3 mesh/solver + common signal engine next.
- Two additional actual filesystem falsifiers: missing force history raises rather
  than publishing empty outputs; a symlink/parent traversal cannot access the target.
  40 integrated + 2 standalone = 42 passing tests (not 42 in one invocation).

### P2 closeout — 20 Dec 2026 05:59 Muscat
Exact tested P2 commit 8773f61083f403fc4243f2eba635c906ff9fa380, tree d6e15e98d4a44ebcab30e2bbd2aa7716e0cc462f. Drive evidence ZIP: https://drive.google.com/file/d/1gJo-QeCaPSz5ALplDFqbrCtUDFn3yb2n/view (909014 bytes, 115 members, SHA256 cf297cc08e90e081e77f2a159b4877936bd563ed85052842d6f35cf58aeaa9b4; verified from Drive metadata); manifest https://drive.google.com/file/d/1REu10grgETukvnlIWjoyF_lnZLUT0v0U/view; roadmap https://docs.google.com/document/d/1kd2k6-OYi_swMXjHt8r6aXwjDq0bXrfq/edit. Owner explicitly deferred IR until P3 live-solver evidence. P2 integration complete for observed local development runtime; Docker actual build not observed, no GitHub workflow runs returned at first check. Draft PR remains unmerged; no deployment.

### P2 CI delta
First actual GitHub Actions Pages build and frontend typecheck passed; API container
build failed because floating python:3.12-slim resolved to Debian Trixie: apt could
not install openjdk-17-jre-headless (exit 100). Corrected base to explicit Bookworm,
retaining Java 17 and resolving architecture-independent JAVA_HOME. Added actual
API container script + JVM + Alembic smoke and frontend nginx config check to CI.
Local P2 engineering code is unchanged. Replay against the corrected head pending.

## P3A/P3B — authorized 20 Dec 2026 06:09 Muscat
Parent aa8eb68e74ea2f10bb5b691927c3872ec2c28763 / tree af247e44f79f0f6dfb01445a78b473de412f5584. Owner authorized actual v2512 mesh and solver runs + shared signal engine, index and Drive evidence, no merge/deploy. P2 final hosted tests 42/42; API/frontend container and static build green. P3 targets six geometries × three meshes, twelve real histories, six analytical comparisons and seven falsifier groups. Actual solver executable/version, logs, mesh validity and provenance mandatory for numerical claims. IR deferred pending live evidence.

P3 first hosted candidate dbf214a53dce5538b998b37e934a75765632d092: 18 local tests passed. All six pinned v2512 worker images built; first solver launch failed before any geometry execution because Bash errexit aborted upstream etc/config.sh/setup (pop_var_context). Preserved complete first-run job logs. Corrected shell initialization and added launcher log artifact; no actual mesh or solver outcome inferred. FIP UI now exposes EOS inputs and sample rate and replaces unsafe clearance badges with warnings.
Second launch fe571d07692ce4e1f6738cae70c062e22f7fb407: all six builds completed, shell no longer emitted pop_var_context; launch stopped at strict version string test before solver. OpenCFD version spelling can be v2512 as well as 2512; echo before assertion and accept those two exact spellings. Added single-bend geometry contract, independent ideal-gas and signed native load export tests (21 targeted local tests passed). No solver output yet, failures retained.
Third hosted run 50569810709, a03ced4ad7989204b79901c61ef93c1599c15158: actual v2512 string confirmed. All nine elbow meshes passed checkMesh, 6 actual simpleFoam/pimpleFoam runs produced 360 native force and moment rows each and reached .12 s, across 1 and 2 ranks. Original parser rejected native v2512 flat total_x/pressure_x/viscous_x layout. Archived actual solver ZIPs; replaced parser based on exact native records (embedded a small exact-head regression fixture). Replayed six original elbow histories successfully; R/D=1.5 axial RMS 204.34 to 92.33 N coarse to medium, not mesh-converged. Actual short-tee rhoPimpleFoam coarse/medium completed, native pressure and force parsed on replay, f1=394.55 Hz; peak 380/396.04 Hz, pressure RMS 38.80/28.81 Pa; not lock-in clearance. All 24 targeted tests pass. Fourth campaign includes native parser, y+ logging, residual & Courant receipts, model metadata. Full raw solver artifacts retained separately from analytic checks.

### P3A/P3B closeout — 20 Dec 2026 06:35 Asia/Muscat
- Exact tested production code: 115bca058c27dafcf9b7308ae5cd4c2ca3fdb604;
  tree 1d624dfee1a48baccc898647ad4575bd5d653e6a. Native workflow
  https://github.com/reallakshman19/CFDEI/actions/runs/50570320707 all six geometry jobs green.
  Standard CI https://github.com/reallakshman19/CFDEI/actions/runs/50570320752
  59/59 actual PostgreSQL/Redis/Celery hosted tests; API/frontend Docker images,
  actual in-container NeqSim, migrations and nginx config. Pages static build
  https://github.com/reallakshman19/CFDEI/actions/runs/50570320698 passed; no deployment.
- 18/18 actual native checkMesh, 12/12 actual transient histories (six elbow RANS/IDDES
  and six compressible tee WALE); 45,600 force rows, 45,600 moment rows, 43,440 scalar
  pressure rows, 12 actual y+ histories. Serial and two-rank MPI exercised. Positive
  min cell volume 1.11637996772e-7 m³, max nonorth 50.38931176°, max convective Co
  0.487034579302. Independent offline replay checked incidence and outward patch normals,
  pressure+viscous total, restart/time invariants and zero-mean export; all 18/12 passed.
- Native v2512 flat force/moment columns were identified by actual solver execution,
  corrected, and exact observed fixtures committed. First two failed image-launch
  attempts and third real-solver/native-parser failure all archived.
- Physical falsifiers: coarse→medium elbow Fx RMS 198.199→90.489, 204.342→92.315,
  216.245→97.548 N (~54–55% reduction); peaks 141.509→84.906 Hz. Final sampled
  elbow average y+ about 451–456 coarse, 298–300 medium. Short tee c/(4L)=394.55 Hz,
  measured 380→396.04 Hz and pRMS 38.80→28.81 Pa; long sharp 248 Hz reference,
  measured 220→220 Hz, pRMS 55.65→38.53 Pa; chamfer 40→237.62 Hz, pRMS 57.31→28.22 Pa.
  No physical convergence or chamfer mitigation proven. Square area-equivalent tee is
  explicit surrogate. Fine meshes checked only; short-run durations and 40-iteration RANS
  fixture are not actual long-duration converged plant predictions. Live API-to-CFD
  end-to-end not tested; actual Chromium + real broker used deliberately synthetic job.
- 24 targeted tests passed locally; actual Chromium UI transmitted edited P/T/MW,
  FS/cutoff/chamfer correctly and showed warning only. 5 critical +2 general falsifier
  groups executed; physical hypothesis of mesh independence failed, preserved as gap.
- Final exact-code Drive ZIP https://drive.google.com/file/d/1deYzGJPZCsmNMbnqLPFimAsyP7VVk_0n/view
  30,105,782 bytes, 33 members, SHA256 b42c767bb6783723e37a780ee1489efbd3d8dc7f58bd0f51d8fc122f72b64554 verified.
  Prior native/failure archive https://drive.google.com/file/d/1_7UkNtlanvlQTSd_e1_vTU-i_R-wy1y6/view
  30,166,140 bytes, 79 members, SHA256 3bd00371573bbde72be665555edf20a4f912de9f3f75e6964ce51c2811e87c7e verified.
  Benchmark CSV https://drive.google.com/file/d/1ffVquQXOMGreooqLXhGDAcCWYdlgrYC6/view;
  manifest https://drive.google.com/file/d/1H289kjV9RiyfIcDl7J8Scdt8F23jFiu6/view.
  Reconciled roadmap https://docs.google.com/document/d/1Art0OzxD8Q6tKPt6Q7dr384QmVn1xCg3/edit.
- Existing CFDEI tab row 5 DONE, row 8 P3C PLANNED, Master Index row 9 updated/re-read;
  owner input preserved. Passive IR Stage 1/2 and concept note shared in Drive; owner
  consent requested following actual solver evidence, no independent reviewer started.
  Draft PR #1 remains unmerged, main base unchanged, no Pages deployment. P4 FSI/STL
  and P5 interoperability/release work remain planned. No authorization for merger.

### P3C / P4 / P5 continuation (20 December 2026)

Preserve the exact P3 native evidence and unmerged draft. Start physical mesh/time
sensitivity on two representative geometries, with explicitly independent time-step
refinement, 250-iteration RANS precursor, 6 nominal flow-through periods (1 discarded)
and 60 quarter-wave periods (10 discarded). The 10% target is diagnostic, not a
certification or release gate; the tee remains an area-equivalent square surrogate.
P4 STL/FSI and P5 integration follow; no deployment or solver-default changes authorized.

- P3C two launch failures retained: actual v2512 foamDictionary relative-path
  error (run 50577184903) and MPI slots 4 >2 (50577526253), fixed absolute path
  and 2 ranks. The 8-job long run 50577891371 completed both coarse cases at
  snapshot; other six jobs pending. No physical convergence asserted.
- P4B three native STL spool runs 50577526134 passed actual snappy/checkMesh/
  pimpleFoam: 11,696–16,356 cells, four regional force histories, 726 force and
  726 moment rows. Exact-head replay 50578209402 again solved all three CFD
  jobs but binary CCX fixture failed its DYNAMIC card number formatting; bend
  and multi imported actual exported forces. Formatted DYNAMIC numbers to
  12 significant digits in replay fixture; exact native revalidation pending.
- P4A first actual fluid mesh 3/3 but missing pcorr failed solver (50577891420);
  fixed pcorr/pcorrFinal. Actual native preCICE 3.5 schema validation and coarse
  fixed-fluid/dry-structure separate run passed on 50578209419; medium/fine
  pending. No coupled adapter runtime demonstrated; no certified thermowell result.
- P5 desktop/mobile real Chromium/Pages path linked API and real broker/worker
  with explicitly synthetic jobs, correct regional mapping and actual downloads.
  13 checkpoints passed following a hook-order bug; mobile screenshot uncovered
  horizontal overflow and responsive fix/replay underway. Local targeted 40
  tests and strict TypeScript passed; exact CI 50578209427 and Pages build
  50578209430 green. No actual live UI-to-solver, native CAESAR import, heap
  leak proof, or independent review yet. No merge or deployment.
- Updated passive concept, Stage 1/2 prompts and next five tasks; owner approval
  for independent review requested, not assumed.

## P3C/P4A/P4B/P5A closure continuation (20 Dec 2026)
Owner authorized next five batches, draft/unmerged. P3C 7/8 original live campaign jobs
successful at first reconciliation; fine elbow still running. Work queue and Owner Input
read, no timed owner instructions. Optional pinned amd64 OpenFOAM development image
builds the preCICE 3.5 library and both real upstream adapters (exact Git commits).
New actual two-participant benchmark executes pinned upstream flap and three
thermowell levels, explicitly short transient and no automatic physical clearance.
Separate browser matrix uses 3 STL regions/geometries × 2 viewports × 2 mesh densities,
real API/Redis/Celery/OpenFOAM workers, with selected 3 requested prism layers.
UI burn-in control added (existing value preserved). Layer receipt reports observed
native information, not requested as achieved. No deployment, merge, or reviewer launch.
- P3C circular comparison extension: analytical sharp intersecting cylinders share
  saddle vertices. Exact oriented two-manifold and positive volume/winding/port-area
  tests pass at 16/32/64 facets; three invalid cases rejected. Same compressible
  physics, main/branch IDs, crown-to-cap length, common maximum time step and
  retained 50 periods; snappy discretization is independently checked. Actual
  circular mesh/solver campaign is separate from the original square matrix.
- The 7/8 original native histories now include medium dt/2 and fine tee: pressure
  RMS 32.015 / 24.804 / 14.345 / 13.973 Pa (coarse/medium/fine/medium dt/2).
  Peak 330.709 / 31.496 / 393.701 / 393.701 Hz. Medium temporal reduction 43.7%;
  numerical equivalence not established, but refinement trend approaches c/(4L).
- First coupled adapter build (50580327764): native OpenFOAM adapter and native
  CalculiX adapter compiled and linked. Python dependency setup failed because
  development image Debian-managed NumPy 1.26.4 has no pip RECORD. Isolated
  virtualenv in optional FSI image; no system package replacement. Also add
  benchmark-only preCICE direct force sums and CSV exports on each participant
  (not yet verified), to support actual interface-work diagnostics without
  changing production solver settings. Archive first failure.
- Layered input review: OpenCFD layer parameter source documents explicit nGrow.
  Added configurable 0–5 no-growth buffer (0 default, no change to configured
  layers/first thickness), plus direct native v2512 layered matrix 3 fixture
  forms x two mesh densities. Actual layer addition, native force/moment, Co,
  y+ log and CalculiX fragment replay separately recorded. 22 focused local
  topology/geometry/configuration tests and strict TypeScript passed.

## N1 consolidated source and native evidence (20 Dec 2026)
- P3C native run 50577891371: all 8 original cases succeeded; supplemental
  circular run 50580558111 succeeded. All nine archived RMS results independently
  reproduced from raw histories. Elbow Fx RMS coarse/medium/fine 186.688/113.844/
  78.177 N (medium-to-fine -31.33%); medium half timestep 113.183 N (-0.58%).
  Circular tee 15620 cells, 469.645 Pa RMS, 7.874 Hz lowest nonzero bin; square
  coarse 32.015 Pa. Neither physical convergence nor a circular acoustic mode
  is established; retain startup/geometry/window sensitivity for N2.
- P4B 50581125507: actual v2512 6/6 layered runs (3 STL forms × 2 densities),
  8 native force/moment regions, and actual CalculiX fragment replays. 24
  reprocessing settings independently replayed from histories. Binary filtered
  Fx +8.22%, bend Fx -19.25%; other axis/region sensitivity is larger. Requested
  versus observed layers, Co and y+ retained. Do not treat completion as convergence.
- P5A 50580327768: all six real browser/worker matrix jobs failed, 12 journeys
  timed out. Actual Kombu Redis transport import missing packaging; explicitly
  pin packaging and smoke-test import during both worker image builds; verify
  worker readiness before browser tests. New actual worker rerun required.
- Signal contract now includes exact piecewise-linear native-window time-weighted
  RMS, same window and rotation as filtered report. Surface filtered/native ratio,
  editable burn-in/rate/cutoff/rotation, per-job settings, and HTTP telemetry
  fallback. No solver or filter default change. 9 targeted analytic falsifiers;
  60 local tests passed, 35 service-dependent skips. Hosted prior source 86 tests
  passed. New source hosted result remains pending.
- Coupled adapter build linked previously but upstream tutorial fetch hung. Pin
  tarball retrieval with timeout and receipt; execute thermowell runs even if
  reference retrieval fails, state missing external reference explicitly.
- Independent review not authorized separately; concept, prompts and roadmap
  updated passively. No merge/deploy, no plant qualification.

## N2 — Native browser completion, coupled RCA, phase-resolved engineering observations (20 Dec)
- Exact prior head f2c9919: local PostgreSQL+Redis+Celery concurrency=4 95/95;
  hosted standard CI 50583634365 3/3. Hosted P5 50583634362 all 6 jobs and all
  12 actual native browser-to-worker journeys succeeded. Preserve original full
  native artefacts, distinct from archival replay. Hosted layered 50583634348
  6/6 repeat native runs. P3C repeat remains underway.
- Coupled workflow 50583634373: retrieved pinned upstream; reference copy failed
  dangling clean-tutorial.sh symlink. Three native TW meshes valid (3040, 10128,
  24512 cells), preCICE initialization and first fluid/solid solve occurred,
  first force exchange failed FATAL IO at FSI/rho. Adapter expects named
  dimensioned rho/nu scalars, not force function-object rhoInf syntax. Repair
  pinned tutorial participant copying, verify required inputs and synchronize
  shortened XML/fluid/solid end time; leave production solver settings unchanged.
  New native observed map force sums, accepted-window solid nodal work; explicitly
  unresolved full fluid-side work balance and wet eigenmode. Longer coarse
  response attempt if coarse short native case succeeds.
- P3C nominal acoustic-band/window diagnostics, same primary SPL, actual circular
  3-resolution matrix. P4B add 16-cells-per-diameter grid to original 8/12 runs.
  Phase-aligned selected-region resultant and multi-axis coherence require
  >=4 overlapping segments (not single-window automatic unity); distinct walls.
  Multi-region STL UI explicit additional node/centre mapping rather than
  invented defaults; actual live multi-region browser tests requested.
- N2 targeted analytic contracts and native archive replays; exact new candidate
  CI and native results tracked separately in Drive/index. No merge or release.
  Independent reviewer launch requires separate affirmative authorization.

### N2 native refinement falsifier (20 Dec, 09:36 Muscat)
* Actual run 50586236571, 16 cpd bend and multi: OpenFOAM v2512 snappyHexMesh rejected specified interior seed (-0.08,0,0) on exactly coincident background interfaces (72×76×24, 5 mm spacing). Actual failure receipts preserved.
* Retain requested seed and cell counts; only on coincident grid faces choose bounded displacement (up to 1/64 width), verify closed-volume winding and record original/effective coordinates. No geometric, flow, or solver-default change. Tests use physical binary, bend and multi fixtures (17 passed, including 3 new seed tests). Native 16-cpd rerun still required, do not claim success.
* At prior exact source a79683e: hosted CI 3/3, Pages build 1/1, local 102/102 real integration, 12/12 new archive-based browser/API checks; five native pressure archives 15 windows independently replayed. Previous f2c9919 12/12 live worker and 24/24 raw numeric reports. Draft remains unmerged.

### N2 coupled solver/accepted-history closure (20 Dec, 09:42 Muscat)
* Native run 50586236737: upstream tutorial 5 windows/0.05 s PASS; coarse/medium/fine actually completed 98 accepted windows each to 0.006 s (both participants terminated normally); wrapper FAILED after coupling on repeated implicit-iteration force.dat timestamps. Raw failure evidence retained, no ordinary force parser relaxation.
* Correct wrapper uses native preCICE Fluid force watch-integral plus Solid convergence log, then all accepted CSV export windows. Exact archived actual solver replay: 3/3 receipts pass, 294 accepted windows; 449/438/486 raw implicit iteration rows, accepted final iterate vs watch integral max absolute error 4.756e-6 N. Solid cumulative work 3.540/3.322/3.599 mJ; max mapped absolute residual 0.456/0.172/0.251 mN (CSV precision). Tip total transient 74.463/84.580/97.763 μm; not spatially converged. Fluid-side work and wet eigenfrequency unresolved; 0.006 s is too short. Corrected long-run workflow remains necessary. 25 targeted tests pass. Prior exact final seed head 2f342f1 hosted 105/105 tests, 3/3 CI and Pages build; a79683e actual 12/12 native browser multi-wall campaign; 24 reports, 120 axes, maximum independent error 8.88e-16 N.

### N3 — Owner-directed FIT / FIP / thermowell prototype completion
Scope: expose actual tested mesh resolutions, circular sharp-saddle FIP in the production pipeline, accepted-window native thermowell reports including short observation intervals; keep existing solver defaults and all physical limitations visible. Archive native solver failures and successes, browser and local contracts, and prepare cold Stage 1 / disclosed Stage 2 review prompts. Independent review is prepared, not commissioned; draft remains unmerged.
- Candidate fec202cc: 79 local tests passed, 35 integration cases excluded in filesystem invocation; 8 new prototype contracts included. Strict tsc + Pages build; actual previous exact source 329c1bd CI 3/3, 9/9 native layered CFD+CCX, 6/6 native STL browser jobs (12 journeys, 24 reports, 120 independent axis comparisons max error 8.88e-16 N). Current exact native workflow IDs 50590086127 (three mechanisms × two displays), 50590086047 (short/long TW), and 50590086142 (circular tee) in progress. Original 0.08 s TW failed after final nominal window because extra preCICE 4.40065e-14 s step was reported; integer window count candidate unproven until fresh solver receipt.
- Current archive replay: five actual native cases (one FIT, one circular FIP, three short TW), 294 accepted windows, three current actual reports per viewport and three actual queue/cancel journeys per viewport; 12/12 checkpoints, zero JS errors after fixing two select accessible names. Archive replay explicitly separate from fresh native worker execution.

## IR-N1–N5 corrective takeover — 20 Dec 2026
Owner authorized implementation of N1–N5, actual benchmarks and browser testing, PR #1 to remain unmerged. Existing PR1 Basic Coding Hygiene approval retained; renewed confirmation requested. Current verified head 5f35323e54522bdf42567cf70da41c87b7145030. Original final IR archive SHA256 63b59f7e103dd1e1e7a4fd483066121389012f572d021b084c38dae3a3ff605e; original cold archive SHA256 5cd0678528f309abf3d31c3128dc97752451aefd0d0ed3eb7f81d5f4fafa3be6. Exact original matrix and falsifier registers retained. Existing Master Index read hit connector shared quota; no claim of tracker update. Begin N1–N5, no deployment/default changes.

### IR corrective development — consolidated N1–N5 (20 Dec, Asia/Muscat)
Owner confirmed Basic Coding Hygiene (PR workreport and existing private Master Index), and explicitly declined a new IR onboarding for this corrective replay. Original draft branch/base unchanged at start.
- N1: corrected EI flexible small-OD coefficients, diameter branch boundary and explicit advanced frequency; standard and refined LOFs separately retained. Source-derived 16 corrected expectations beside immutable original legacy fixture. Optional property provenance, density-only liquid FIT and explicit flow basis; zero-flow calculation. Actual retained flat/legacy force vectors and moments parsed, rigid transform and reference semantics; absent moments do not prevent force export.
- N2: source-verified EI 2008 T2.6 gas sidebranch screen (original/source record 7 LOF 0.29 vs prior report 1.0); separate ideal modes and explicit lossy/passive forced response. Worker local network supports serial segment area/impedance changes, no inferred self-excitation. Native circular fine and FIP browser failure remain prior exact-head evidence; do not claim a new native solve.
- N3: historical EI T4 TT001 separately calculated, no ASME acceptance inference; tapered/stepped beam FE with fixed/spring root, distributed/point sensor mass and explicit added mass. No pressure/fatigue claim. CalculiX parser preserves monotone time and drops only identical duplicate snapshots; conflict fails. Actual solid geometry now exposes explicit optional sectors and axial mesh settings; existing profiles/defaults unchanged. From real emitted deck nodes, 8/16/24/32/48 sector area errors 9.968/2.550/1.138/0.641/0.285%. Fresh native uncoupled and coupled solver verification still required.
- N4: dependency-free numerical Worker, actual periodic MAC projection with rectangle/staircase cylinder, 2D triangular P1 Helmholtz eigenmodes. Poiseuille 8/16/32 cross-cell error 3.124/0.781/0.195%; 2D acoustic four/eight/sixteen x-cell f1 85.54669/85.13639/85.03405 Hz vs 85 Hz. DFG inlet/outlet benchmark not executed: periodic geometry is not DFG, no 3D load or turbulence inference. Per-method input forms, explicit reference load, import/export, local save, cancellation, result invalidation, editable draft from native screening. No API/login required for local.
- N5: local frozen independent reference 27/27, grouped numerical suite 55/55 (includes 27), original corrected backend benchmark 177/177, actual source/witness and native generator corrective controls 9/9 (NOT new native solver execution). Actual Chromium 158.0.8127.0, 1440/390: 14 method journeys, 2 combined interoperability/offline/cancel journeys, 2 network checks and 18 actual 20-step 5k/20k/50k-DOF performance samples, 36 receipts total. Static tsc/Vite /CFDEI/ build succeeded. Existing bundle-size warning retained. All results preserve physical limitations. GitHub Pages build workflow adds numerical and browser tests; no deployment/merge.
- Next: actual native FIP fine and browser terminal replay; uncoupled TW genuine raw DAT and coupled two-sided work; DFG Re20/Re100 open-boundary solver + forces; branch/junction 2D acoustic and native FIT matched convergence; independent consumer/native API security/interop replay. Existing owner-approved evidence folder and private Master Index used.
### Hosted native replay corrective delta (2026-12-20)
The first corrective head `2c84724a98ecd4134606fd713edf6444152715ae` ran on GitHub Actions: Pages static (36 actual Chromium receipts), backend CI (114 tests), six P3 live elbow/tee jobs, three P4 native STL jobs, nine layered native STL jobs and six P5 actual browser/solver jobs passed. The P4 independent thermowell run `50613909089` **failed on all three levels**. Retrieved actual original artifacts 17360948621, 17360869316, 17361207323 (coarse/medium/fine). All three native unit-load .dat files contain only one time at .06 s. The actual solver log reports that 6.134969325153375e-05 s was interpreted as 6.1349693251533752 s and the increment was reduced to .06 s. Cause: over-length floating fields in generated *DYNAMIC input. Corrected four serialized time values to bounded uppercase scientific fields (15–17 non-space characters); actual requested times and adaptive stepping policy unchanged. Five local targeted field/roundtrip checks passed. Do not weaken the two-or-more sample history parser or report a native dynamic pass until the corrected head completes its actual replay. Dry mode and fluid output remain independently observed in the failed artifacts; do not label that coupled or wet. See hosted replay supplement in the existing workstream.
### Follow-up coupled clock precision (2026-12-20)
The first correction produced actual successful P4 coupled workflow 50613909098 at all three spatial levels: 98 accepted windows each, .006 s, peak tip displacement 74.46/84.58/97.76 µm, interface force residual 0.456/0.172/0.251 mN; solid work 3.540/3.322/3.599 mJ, fluid work unavailable (no work-conservation claim). Follow-up `d9c0db53` backend run 50615045888 found 2 existing strict coupled clock failures, 117 passed (no changed tolerance). Replaced .10E serialization with precision-maximal <=20 character uppercase scientific fields, no comma spaces. Retained the original requested clocks and 1e-15 s absolute check; five original field tests plus two duration sweeps (2,000 integer window counts each) now 7/7 locally. New exact-head CI needed; earlier static browser workflow succeeded unchanged. No merge, default changes or deployment.

### Follow-on N3/N2/N4/N1/N5 implementation — 20 Dec 2026
Owner authorized next five tasks. Starting head d147b7c59d18c110aeadab7120f862cd93d5f6f4, draft and unmerged; current backend and static browser workflows succeeded. Native separate solver replay on intermediate d9c0db53 succeeded. Retain exact-head evidence separately. Proceed with bounded interface geometry reconstruction from actual fluid exports, circular tee native observations, real open-boundary numerical approach, branched acoustics, and integration. No merge/deploy/default change. No repeat IR per Owner's prior instruction.

* Follow-on changes: reconstructed fluid-face work from 4 genuine preCICE CSV export sets (1598 accepted windows). Separate geometric estimate, not exported native fluid-side work; errors versus solid 5.18/2.32/1.55% short, 2.06% long. No conservation or wet-mode assertion. Standalone fixed clock actual native corrected head 978 samples each on coarse/medium/fine; elapsed physical 0.06 s.
* Circular saddle: original native 15,620-cell coarse cap trace 23,397 source rows, 50 retained cycles; nominal-band fraction 0.14366%, global peak 7.874 Hz; single-probe coherence explicitly unresolved. Configurable cap-plus-3 axial pressure probes; 27 manufactured actual case decks built for L=.18/.22/.30 m × U=5/10/15 m/s × 6/8/10 cells-per-diameter. Dedicated hosted workflow dispatches real native cases (6 burned/12 retained periods); no claim of execution until receipts. Ten new backend geometry/spectral controls passed.
* Static Worker D2Q9 TRT with open inlet/outlet, interpolated curved cylinder wall, momentum-exchange forces; new graph P1 branched acoustics with shared pressure and natural mass conservation. 14 actual numerical checks pass, 12 new and 36 prior Chromium journeys pass from actual Pages-build assets, including reimport, mobile, invalidation, offline and cancellation. Matrix outcomes independently recorded in evidence; incomplete cases not passed.
* Native FIT actual original matched artifacts coarse 1,920 cells, medium 7,020 cells, medium half-step all normal completion. In-plane RMS force X 186.688/113.844/113.183 N; peak 123.047/183.105/176.758 Hz. Large spatial sensitivity; not converged. Fine run remains separate. No production defaults changed; draft only.

### UI benchmark catalogue — Owner-directed production usability (20 Dec 2026)
- Scope: explicit benchmark selection and prefill for existing local Worker and native case builder; source-backed case inputs, editable fields, reference-versus-fresh output, stale comparison removal. Keep original defaults, no automatic solve, no production deploy or merge.
- Implementation: 49 named browser presets (26 executable sealed reference fixtures; 18 DFG input combinations; five analytical examples); the 27th sealed SUPPORT diagnostic has no standalone form and remains in its independent test. 39 native presets (12 archived input sets, 27 configured circular sweep input sets). The UI never treats a stored reference as a current result.
- Validation: actual static subpath production build passed (existing bundle size warning). Catalogue and numerical test: 36/36, including fresh execution of 26 source cases and five analytical cases. Chromium 1440/390: 18/18 across seven critical and two general controls per viewport; FIT LOF 0.27668688, US rhoV² 4800 Pa, FIP 85 Hz, TW 369.79569 Hz; no runtime exceptions or solver job POSTs. Eight screenshots retained. Native input-only prefill does not certify archived solver execution; harness-only time-step/precursor details are stated. No solver equations or defaults changed. CI now includes the two new targeted test scripts; exact-head hosted replay pending.
