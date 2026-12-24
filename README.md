# EI Piping Vibration & OpenFOAM CFD/FSI Web Platform (v5 — P1 screening remediation draft)

Development-stage containerized web platform implementing **Energy Institute (EI) AVIFF** piping vibration workflows end-to-end:

1. **Automated EI Level 1/2 Screening (`equinor/neqsim` + CSV/XLSX):**
   - Single-phase & **Multiphase homogeneous diagnostic** FIT LOF screening
   - **AIV** internal sound power level ($PWL$ dB) & LOF (Carucci-Mueller / EI Section T2)
   - **Dead-Leg FIP** 1st & 3rd quarter-wave harmonics vs. Strouhal lock-in
   - **Thermowell VIV** pre-screening (ASME PTC 19.3 TW / EI Section T4 natural frequency, frequency ratio, and Scruton number $N_{SC}$)
2. **Three Parameterized OpenFOAM / preCICE Solver Modules:**
   - **Elbow FIT (DES):** O-grid 90° elbow `blockMeshDict` (verified 15/15 right-handed hex blocks), `simpleFoam` (`kOmegaSST`) precursor warm-start, `kOmegaSSTIDDES` (`pimpleFoam`), Welch PSD, momentum sign-check, plant (N/E/U) Euler rotation, and CalculiX / CAESAR II / Neutral XML exports
   - **Dead-Leg FIP (Compressible LES):** Parameterized 3D T-junction + closed side-branch (`sharp` vs. `chamfered` mitigation check), compressible `rhoPimpleFoam` with `waveTransmissive` non-reflecting outlet BCs, closed-cap pressure probes, optional `libAcoustics` Curle/FW-H block, and acoustic SPL (dB) + FFT peak extraction
   - **Thermowell VIV (Two-Way FSI):** Complete coupled **`OpenFOAM` (`Fluid/`) + `preCICE` (`precice-config.xml`, IQN-ILS) + `CalculiX` (`Solid/thermowell.inp`)** cantilevered tapered thermowell case builder, plus tip-amplitude, lock-in frequency, and root bending fatigue safety-factor post-processing
3. **Production Web Portal & V&V Qualification:**
   - React 18 + TypeScript + **Plotly.js** zoomable interactive charts + **JWT Login UI**
   - PostgreSQL + SQLAlchemy 2.0 + Alembic migrations + Redis Pub/Sub live WebSocket telemetry
   - One-click **Case Bundle ZIP** download (`GET /api/v1/jobs/{job_id}/export/case_bundle_zip`)
   - Live OpenFOAM container V&V qualification script (`backend/scripts/verify_openfoam_benchmark.py`)

**P1 warning:** No complete EI/ASME compliance or production solver qualification. Missing process inputs remain unassessed; provide sourced fluid properties or composition/EOS. The original validation report is historical, not current acceptance.

## Quick Start (Docker Compose)
```bash
cp .env.example .env
docker compose up --build -d
curl http://localhost:8000/health
```
- **Web UI:** `http://localhost`
- **API Docs (Swagger):** `http://localhost:8000/docs`
- **Celery Flower:** `http://localhost:5555`

## Run Live OpenFOAM 90° Elbow V&V Benchmark Inside Docker
```bash
docker compose exec worker-cfd bash -lc \
  "source /usr/lib/openfoam/openfoam2512/etc/bashrc && python3 /app/scripts/verify_openfoam_benchmark.py"
```

## Run Backend Unit Tests Locally
```bash
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements-cfd.txt fastapi httpx python-multipart openpyxl pytest
DATABASE_URL=sqlite:///./test_local.db pytest -v
```

## Engineering screening regression suite (not plant qualification)
Run the analytical screening benchmark suite; live solver validation remains separate:
```bash
python3 backend/scripts/run_ei_benchmark_suite.py
```

## Enterprise Profile (MinIO S3 + Caddy HTTPS + Kitware Trame 3D Sidecar)
```bash
docker compose --profile enterprise up --build -d
```

### P2 — secure backend and GitHub Pages build
- GitHub Pages hosts the static interface and browser-local engineering workbench: `cd frontend && npm ci && npm run build:pages`.
  Set a trusted HTTPS backend ending in `/api/v1` in the connection control; the Pages site
  does not launch Celery, NeqSim, PostgreSQL, or OpenFOAM. The local workbench uses a dedicated browser Worker without native API or login. The Pages workflow only builds an
  artifact; it does not publish or merge.
- Copy `.env.example` to a private `.env`, set unique database credentials, a random JWT key
  (at least 32 bytes), an administrator username/password and explicit `CORS_ORIGINS`
  (JSON array, e.g. the Pages origin). Do not expose `AUTH_ENABLED=false` beyond an isolated
  development environment; it is a single shared demo identity. The API listens behind
  the same-origin reverse proxy or a separately managed TLS endpoint. Do not store a token
  in a URL. API and export requests use Bearer headers; the WebSocket sends the authentication
  frame after a trusted connection opens. Login provisioning remains single-administrator.
- Run `alembic upgrade head` before starting API/workers. `0004_resource_ownership` deliberately
  leaves legacy records unowned and inaccessible until an operator explicitly verifies ownership.
  Never stamp an unversioned `create_all` database blindly: back up, inventory schema and migrate
  verified records into a migrated database. No old record is assigned to a guessed account.
- Runtime settings (environment): `MAX_UPLOAD_BYTES`, `MAX_REQUEST_BYTES`, `MAX_SCREENING_ROWS`,
  `MAX_STL_TRIANGLES`, `MAX_HISTORY_SAMPLES`. CSV/XLSX, XML and STL are bounded; legacy XLS is
  not accepted. STL uploads are immutable generated IDs scoped to the authenticated identity.
- Cancel is cooperative and persisted: queued jobs are cancelled atomically; active jobs stop
  their local solver process groups even if silent. Duplicate deliveries do not start a second
  run. The local watchdog marks worker-child loss; it cannot prove remote or whole-host death.
  Do not automatically resubmit ambiguous active records without inspecting worker/process custody.
  External Slurm lifecycle is not connected; use a local worker until actual remote cancel/status
  integration exists. The original case bundle is immutable; reprocessing publishes a separate
  export revision. Synthetic regression downloads are marked, not solver results.
- Test: `bash scripts/run_p2_integration.sh` from backend with an isolated migrated PostgreSQL,
  Redis and test case root configured. `scripts/p2_migration_replay.py` requires a disposable
  empty database and tests pre-existing data, down/up and security-aware downgrade refusal.
  The CI container job builds API/frontend; OpenFOAM v2512/FSI solver qualification remains P3/P4.


### IR corrective local workbench
Choose **Local engineering workbench** on the existing interface. Select a method, enter the
physical quantities with displayed units, or explicitly load a reference case. Calculate in
a dedicated Worker, cancel a running computation, save to local device storage, and export
versioned JSON (input SHA-256 when available), results/series CSV, or cell-centered 2D mesh CSV.
Imported results are not trusted: inputs are recalculated. Native OpenFOAM/preCICE/CalculiX
remains a separate path, not a silent fallback.

Methods: EI 2008 FIT (standard and advanced), EI T2.6 FIP screen, lossless 1D acoustic
network with explicit passive forced impedance, historical EI T4 thermowell, variable-section
Euler–Bernoulli beam FEM, 2D periodic pressure-driven MAC flow (rectangle or staircase
cylinder), and rectangular triangular P1 acoustic FEM. Method-specific warnings distinguish
nominal stress, empirical scores, forced response, and native physics. No local method
establishes ASME pressure/fatigue compliance or 3D FIP lock-in.

Reproduce numerical and browser checks:

```sh
cd frontend
npm ci
node --experimental-strip-types scripts/test-ir-numerics.mjs  # Node 24
npm run build:pages
npm install --no-save --package-lock=false playwright
npx playwright install chromium
npm run preview -- --base /CFDEI/ --host 127.0.0.1 --port 4173
# in another shell with the same network namespace:
node scripts/test-local-browser.mjs
```

### Static-first workflow and self-hosted native execution
- On a disconnected Pages build, the local workbench opens first. The screening register's **Run local reference batch** executes the 26 frozen FIT/FIP/TW reference fixtures using the actual Worker; individual cases open with their input/reference provenance. Export the full batch JSON and edit individual cases independently. The separate server sample batch requires NeqSim and the backend.
- In the native case builder, **Export native case JSON** serializes the same request used for `POST /api/v1/jobs/des`; it does not submit or run a solver, and contains no JWT. For STL, the backend-owned geometry upload and region mapping must also exist. Invalid/incomplete draft requests may be exported and edited; the API validates on submission.
- For a private self-hosted installation, use the existing Docker Compose stack, a private `.env`, the authenticated API, migrated database, genuine Redis and native worker image. For thermowell coupling select the existing FSI worker Dockerfile. Open the locally served UI, or connect the Pages UI to an explicitly configured HTTPS endpoint with its exact Pages origin in `CORS_ORIGINS`. The static site cannot host these native processes. Do not expose an unauthenticated demo.
- Native coupling report now distinguishes observed tip-response FFT, reconstructed geometric fluid work, and optional direct face-centroid work. The latter requires a native producer to export `Fluid/native-face-centres/Fluid-FaceCentres.init.csv` and `*.dtN.csv` with semicolon-separated PosXYZ (stable force-face reference identity) and CurrentXYZ (actual current finite-volume face centroid). Capture only accepted windows with same identity as preCICE force export; the existing adapter does not produce these files. Missing data is reported explicitly, not substituted. Forced spectral peaks are not wet eigenfrequencies.


## Static engineering workbench — CV draft verification
The CV01–CV10 developer campaign uses a shared SVG viewport, exact graph/section/property editors and explicit benchmark records. The browser methods remain screening or bounded diagnostics: FIT empirical and 1D modal FEA, FIP empirical/analytical/acoustic FEA, AIV empirical source/analytical attenuation/empirical fatigue, TRANS analytical and source candidates, cavitation source candidates, TW historical EI and beam FEA, SBC supplied-score arithmetic/nominal analytic beam, MECH analytical SDOF, REC direct DFT and acoustic proximity, RS measured-order proximity. Advanced Diagnostics contains 2D FVM, acoustic FEA and TRT LBM. No static diagnostic is asserted equivalent to native OpenFOAM/3D FSI or qualified plant design.
See [workreport and open qualification gates](agents/CV_workreport.md) and [integrated validation record](frontend/qualification/cv10/validation-record.json) for actual comparisons, refusals, explicit source discrepancies and current limits.
