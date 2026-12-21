# CFDEI prototype handover

## Product decision

Build a browser-first prototype for a piping engineer to screen a case, run an appropriate local model, inspect the basis of the result, and take a reproducible file away. An engineer should be able to complete the basic FIT, FIP, and thermowell journeys from the landing screen, then use the same workflow for AIV, TRANS, cavitation/flashing, and SBC. MECH, REC, and RS remain reference-only at the owner's direction.

The static pilot is the first deliverable. The same application can connect to the authenticated native backend when a worker is available. Treat a completed native job, mesh QA, downstream load transfer, and engineering qualification as distinct evidence claims.

**Start with H1 and H2.** A credible prototype needs clear result meaning and a responsive browser. The project already has seven working calculators, so a new solver or a full UI rewrite would displace useful product work.

## Starting point and constraints

- Check out CFDEI on feature branch `ir02/static-mechanism-benchmarks`. The verified base is `558fe071c3729ea982796f692e2c1c4fbbb6b791`. Record the actual head and worktree status when starting. The static mechanisms entered at `a66fa36`. The next commit recovered native multi-probe FIP processing and bounded broker dispatch.
- **Static trial.** FIT, FIP, and TW passed first. All seven then passed 14 representative edited-case workflows across 1440 px and 390 px with API access blocked. The catalogue passed 54 fixtures and 194 comparisons. The largest linked published-reference difference was 5.99%. These are benchmark-derived inputs and automated Chromium checks. Include an engineer-operated walkthrough in the prototype handoff when a participant is available.
- **The owner’s numerical priority.** Use absolute relative error at or below 10% on each relevant nonzero reference metric as the threshold for further improvement. Use the declared absolute band for near-zero or logarithmic metrics and exact categorical decisions where appropriate. Fix workflow blockers and wrong decisions even when a scalar is within 10%. Formal benchmark verdicts retain their frozen thresholds, reference definitions and scope.
- **DFG update.** All seven requested 25 s runs returned. Re20 N40 at the half-step passed the frozen drag, lift and pressure gates. Re100 N30 pressure waveform NRMS was 5.31%, and N40 at the half-step was 6.39%, against the frozen 5% pressure gate. Those finer results and their force/frequency metrics are within the owner’s prototype cutoff. Re100 N20 pressure NRMS was 45.21%. Treat coarse Re100 as a diagnostic profile for pressure. On the recorded host, Re100 N30 took roughly two hours and N40 at the half-step roughly five hours. Use lightweight examples for live demonstrations and give full verification jobs explicit cost and mode labels.
- **Native evidence.** The recovered 27 FIP pressure histories are actual historical solver outputs. Eight of nine operating points missed the 10% fine-to-medium pressure RMS band. A fresh hosted medium FIT run reproduced its reference force and moment files byte-for-byte, while fine-to-medium dominant RMS shifted about 31%. Neutral export carries six axes and the CalculiX deck applies three force DOFs. Historical TW accepted-window work missed its 1% criterion, and direct native face motion and wet free response are unresolved. Use those receipts to delimit the connected demo. [Historical FIP producer](https://github.com/reallakshman19/CFDEI/actions/runs/50623417088) · [FIT benchmark run](https://github.com/reallakshman19/CFDEI/actions/runs/50623417149)
- **Local runtime.** The connected pilot requires an available authenticated CFDEI backend and native worker. Validate the FIT-coarse request and worker readiness when beginning that milestone.
- Use cleared fixtures and source locators in shared builds. The numerical observations in this handover summarize the project’s trial and benchmark receipts.

## ROI and effort

Effort is estimated engineer time for implementation and focused checks. The ranges exclude solver wall time, external approvals and infrastructure setup. Each item is scoped as a medium-sized coding package. High ROI removes a demonstrable usage or execution bottleneck. Medium ROI adds repeat-use value or covers a specialist deployment need.

| ID | ROI | Package | Effort | Why it matters |
| --- | --- | --- | --- | --- |
| H1 | High | Guided case and result workflow | 2–3 days | Users can find the right method, enter units correctly, and tell which result supports a decision. |
| H2 | High | Browser solver planning, progress and cancel | 3–4 days | Measured DFG jobs can take hours. Set expectations before launch and keep the rest of the workbench responsive. |
| H3 | High | Parametric geometry and mesh preflight | 3–4 days | Users can catch geometry and probe mistakes before building or running a native case. |
| H4 | High | Installable, cached static build | 2–3 days | The same qualified browser workflow opens again when the network is unavailable after initial setup. |
| H5 | High for connected use | Actual worker readiness and bounded native queue | 3–4 days | The API and broker can respond while the solver worker is unavailable. Readiness and admission remove misleading launches. |
| M1 | Medium | Named case library and small comparison set | 2–4 days | Users can resume several case variants and compare matching observables without rebuilding inputs. |
| M2 | Medium | Portable loopback bundle | 2–3 days | Supports a fresh offline workstation or a restricted browser profile. This can substitute for H4 when first-load offline is the pilot requirement. |
| M3 | Medium | Targeted browser performance experiment | 2–3 days | Tests whether transfer and rendering or the kernel consumes the time before changing the solver implementation. |
| M4 | Medium | Native mesh-only recipe and receipt | 3–4 days | Allows actual mesh QA and correction before transient compute, when the native stack is ready. |
| M5 | Medium | Printable case summary | 2–3 days | An engineer can review a case, units, assumptions and result in one page, backed by the existing data export. |

H1–H4 total **10–14 engineer-days**. H1 and H2 alone create the first useful acceptance candidate in **5–7 engineer-days**. H5 is a separate connected milestone. Use M2 in place of H4 if the engineer needs a first run with no internet, and choose the other medium items against the pilot's observed friction.

## H1 · Guided case and result workflow

**Implementation**

- Give the current workbench three entry actions for opening a benchmark, starting a case, and importing case JSON. Show method and execution location together. Examples are **EI correlation · Browser**, **Beam FEM · Browser**, and **OpenFOAM · Native worker**.
- Use the existing ten-entry mechanism registry. Lead with FIT, FIP and TW and give all seven working mechanisms the same flow. Guide input by geometry, fluid/operating conditions, and method-specific options. Show units and absolute/gauge basis beside fields. Use existing conditional fields and validation.
- Preserve in-scope numerical results when a dependent output is unassessed. In the main result area show the controlling value or class, units, method and basis. Put input errors beside the affected field when its identity is known. Editing marks the previous result stale and requires a new calculation. A restored file can present its inputs immediately and recompute on explicit action.
- Keep first-use navigation small. Show the existing JSON/CSV export at the result area and use a single link to the connected native builder for users who need that route. Keep published EI comparison rows, inherited fixture rows, and edited cases traceable through the current comparison features.
- Reuse `App.tsx` and `components/MechanismWorkbench.tsx`, `LocalEngineeringWorkbench.tsx`, `LocalResult.tsx`, and `BenchmarkComparison.tsx` under `frontend/src`. Use the existing profiles and `engineering/project.ts` for editable values and exports.

**Acceptance**

1. With API access blocked, a user can open FIT, FIP, or TW from the entry screen, select the intended method, load a benchmark, edit inputs, rerun, save, reopen and export.
2. Repeat those journeys at 390 px and 1440 px, then cover all seven mechanisms. Confirm readable unit labels, keyboard focus, exact FIT support/LOF decision boundaries, and clear unassessed fields. Keep MECH, REC and RS discoverable as reference views.
3. For the pilot, the engineer explains whether the output came from a correlation, a browser solver, or native evidence, and identifies the current value and reference. Record where they needed help. The first three demonstration values are FIT momentum flux 16,000 Pa and a medium band for the edited trial, FIP 42.5 Hz for the 2 m branch, and TW about −25.67 µm tip deflection for the −15 N beam case.

## H2 · Browser solver planning and responsiveness

**Implementation**

- Run the existing solver entry point in a Worker. Add a small run-state protocol for started, measured progress, completed, failed and cancelled. Carry the run ID with each message. Retain instant execution for the cheap screening methods and provide a progress callback only where the solver can report real steps.
- Add a pure preflight helper shared by the browser UI and DFG solver. Report `nx`, `ny`, physical step `dt`, requested steps, and a work estimate based on grid cells × steps. Show memory and elapsed ranges only when measured against the same solver/profile/device. A heavy preset loads as an editable draft. The user explicitly starts it or chooses the existing CLI benchmark route.
- Offer a short DFG **preview** and an explicit **reference run** using existing controls. Preview shows its actual window, diagnostics, and requested elapsed horizon. A saved long-run history opens with its recorded provenance and time. Fresh results use the actual completed window and measured observables.
- For the pilot, allow one expensive browser run per workbench. Use the current case-owned Worker lifecycle. Switching away cancels that browser run and preserves the draft. Show this behavior in the running state so the user knows what switching will do. The quick calculators remain available. Cancel by stopping the relevant Worker and retaining the current inputs. Use the existing generation check or an equivalent run ID check to discard late results when inputs change or a new run starts. After a reload, restore the draft and reflect an interrupted local run.
- Reuse `frontend/src/engineering/worker.ts`, `runner.ts`, `dfgFlow.ts`, `dfgObservations.ts` and the existing fast model files. Measure startup, elapsed solve time and render time separately.

**Acceptance**

1. A short run is cancellable while the browser remains responsive on the trial machine. At a minimum cover input edit and tab change during a run, immediate restart, and reload. Measure interaction and cancel latency on that machine.
2. Cost estimate and solver use the same dimensions and step count for a declared DFG fixture. Results retain units, actual duration and solver revision. UI-only changes leave the existing expected fixture values as the comparison basis.
3. Run the 54-fixture catalogue and use the existing long-run DFG receipts for evidence. Re-run a multi-hour case only when a targeted change requires its result. For Re100 pressure, reference the fine-grid evidence and clearly identify coarse-profile traces.

## H3 · Parametric geometry and mesh preflight

**Implementation**

- Start with lightweight schematic views. FIT shows an elbow section, pipe ID and bend radius. FIP shows main and branch ID, dead-leg length, closed cap and actual configured probe positions. TW shows shank dimensions, bore, insertion, orientation and support. Include dimensions and units. Existing STL uploads use `StlPreview` and `StlSpoolControls`.
- Show the selected coarse/medium/fine profile and the actual configured divisions. Source native profile metadata from `backend/app/services/mesh_profiles.py` and the existing builders. A small generated static metadata file plus a drift check is one option for keeping the Vite build usable without a Python server. Keep geometry inputs, a preview, and the request export tied to the same case revision.
- Show the checked boundary conditions, probe position and unit sanity, characteristic dimensions, and expected spacing where the builder calculation supports it. Use an explicit estimate label for any cell-count estimate. For DFG show actual grid dimensions and active/solid cells where available. Use `frontend/src/engineering/mesh.ts` where it applies to the existing structured mesh.
- A connected worker receipt can show actual cells, min cell volume, maximum non-orthogonality and the `checkMesh` verdict from native evidence. Display the matching case/profile and worker build with that receipt. Reuse the existing FIT, FIP and TW builders and `openfoam_runtime.py`. M4 extends this to a dedicated mesh-only run.

**Acceptance**

1. Switch all three mesh profiles and change a geometry field for a representative FIT, circular FIP and TW input. The preview, exported case fields and displayed settings agree. For FIP, verify the cap and optional probe order.
2. A user can inspect and export the same geometry and mesh settings in the static build with the API blocked. Changing dimensions or profile makes any prior generated mesh result visibly stale.
3. Compare metadata to one previously generated deck per family. When available, attach a same-case native mesh receipt and compare actual cell count and quality fields. Show solver execution and engineering acceptance from their own evidence fields.

## H4 · Static delivery and browsing options

**Implementation**

- Reuse the Vite Pages build under `/CFDEI/`. Add an installed/offline option using a manifest and a narrowly scoped service worker. Cache versioned app assets including the calculation Worker as one build. Report when the offline build is ready. Let a user finish a current calculation before reloading into an update.
- Serve document and Worker assets from the same build. Limit the app cache to its static manifest. Keep API requests, job uploads and authenticated exports in the direct network path. Use local draft storage and explicit JSON export to carry cases between browsers. Browser storage is origin-scoped and subject to quota and eviction. [Service Worker API](https://developer.mozilla.org/en-US/docs/Web/API/Service_Worker_API) · [Browser storage behavior](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
- Test on loopback before the release decision. The existing Pages build workflow can produce verified artifacts. Use the existing Pages deploy workflow when the owner authorizes a release. [Build workflow](../.github/workflows/pages-build.yml) · [GitHub Pages hosting](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)

| Access option | Best fit | Relative priority |
| --- | --- | --- |
| Existing local preview | Immediate trial and new-agent development using the current build. The last verified URL was `http://127.0.0.1:4173/CFDEI/`. | Available now. |
| Pages plus an offline install | One browser URL for normal access and repeat offline use after the initial build is cached. | H4 for the general pilot. |
| Portable local HTTP bundle | First use on a disconnected or managed workstation. Serve the exact verified build on loopback and use JSON files to move cases. | M2 when that access requirement is real. |
| Alternate static hosting | Useful when a documented response-header or organizational hosting requirement calls for it. Evaluate with the same build, base path and offline tests. | Change host only for an identified need. [Example host configuration](https://developers.cloudflare.com/pages/configuration/headers/) |
| Connected browser plus native worker | Same case UI with an explicitly configured, authenticated endpoint. Suitable for actual native jobs and artifacts. | H5 after local runtime verification. |

**Acceptance.** On a clean browser profile, load once, verify offline readiness, disconnect the network, reload, and complete FIT, FIP and TW with a Worker and JSON/CSV export. Check the authorized static paths on desktop and mobile. Test an update from an older cached version and preserve case drafts. For M2, run the same journeys on first launch with the network blocked from the start.

## H5 · Connected lane and practical scalability

This work can be reviewed and designed locally. Its live acceptance depends on finishing the approved local WSL/Docker setup.

- Extend the connection UI to show API/auth state and a recent capability receipt for the actual worker families. The existing `/api/v1/health` checks database access and Redis reachability. Add bounded worker readiness using the existing queue deployment and measured worker state. Mark missing or old readiness data explicitly.
- Reuse persisted job state, the existing WebSocket plus polling fallback, and the existing atomic worker claim. Offer **Prepare request**, **Submit to native worker**, **View job**, and **Cancel** against recorded states. Only expose native submit when the connected route and requested family are usable. Recover a timed-out submission by looking up its persisted job identity before resubmitting.
- Start with the existing dedicated screening and CFD queues, one active CFD solve per worker, and straightforward replaceable capacity settings. If adding a queue limit, make the reservation and state change atomic, account for dispatch failure and cancel, and preserve existing request compatibility. Bound the connection wait, provide an explicit queued/degraded state, and summarize results without fetching large artifacts on every poll. Retrieve raw case bundles on request.
- Next-agent routes are `frontend/src/components/ApiConnection.tsx`, `apiClient.ts`, `hooks/useJobTelemetry.ts`, and `backend/app/main.py`, `api/jobs.py`, `job_state.py`, `celery_app.py` and `tasks/cfd_des_tasks.py`. Use the existing Docker Compose topology.

**Acceptance.** In the connected pilot, run the staged FIT-coarse case once via the authenticated API with `dry_run=false`. Record the job ID, worker/image, mesh QA, actual solver end, and artifact digest. Exercise a healthy queue, offline worker and broker outage, cancel/reconnect and a repeated submission or duplicate message. The primary live action explicitly submits dry_run=false. Display the resulting LIVE_SOLVER receipt when the worker actually ran. A fixture or synthetic result carries its actual source classification. Keep the static acceptance runnable with the solver stack absent.

## Medium-ROI package details

- **M1 · Named cases and comparison.** Add a small case list using versioned local persistence when the pilot needs multiple drafts. Reuse `CFDEI-local-case/1` imports and existing JSON exports. Show each input revision and calculation method. Start with a comparison of a few completed cases with matching units and observables. Test old-v1 import, two simultaneous drafts, delete and restore, storage failure and export/reimport. A capped, serial batch can use the fast screening methods where one user case warrants it.
- **M2 · Portable bundle.** Package the exact `dist` files and a loopback launcher with a build receipt and fixed project base path. Use the operator’s selected local directory for the portable files and allow file import/export from the user's chosen work directory. Verify the build and worker served at the expected origin with the network blocked from first launch. Reuse the current local Node/Vite route in development.
- **M3 · Performance experiment.** Profile one realistic 2D or history-heavy case. Measure solver, transfer and chart costs before selecting a target. Try transferable typed arrays or decimated display traces first if copy/render is the measured issue. Keep full requested records available in exports. Consider a narrow WebAssembly experiment only for a measured kernel bottleneck. Report same-input accuracy, speed and compatibility on the trial host. [Transferable objects](https://developer.mozilla.org/en-US/docs/Web/API/Transferable_objects)
- **M4 · Mesh-only native run.** Use the existing builder, mesh commands and QA parser for one elbow preset first. Return a job-linked deck and quality receipt with profile, geometry, image/revision and input digest. A new solver job uses that identity for any deliberate mesh reuse. Verify cancelled, failed and completed mesh jobs before expanding to circular FIP or TW.
- **M5 · Printable summary.** Generate a case sheet from the current result model with method, key input units, result and status, reference basis, assumptions and case ID. Retain source JSON/CSV for reproducibility. Validate one-page layout for FIT/FIP/TW in print preview and confirm a restored stale result stays labeled as such.

## Delivery and verification

1. **Baseline and first pilot.** Start at the recorded local candidate and run the existing static smoke. Deliver H1 first and measure user friction on FIT/FIP/TW. Expand the acceptance matrix to all seven. The original browser trial is the replay baseline.
2. **Browser prototype.** Deliver H2 and H3 in separately testable changes. Validate case editing, restart/cancel, geometry preflight and exports at the existing desktop and mobile widths. Use the existing mature DFG evidence to choose meaningful examples. Choose H4 or M2 according to whether the pilot needs repeat offline use or first-launch offline use.
3. **Connected demo when available.** Validate one native FIT-coarse run once the local native runtime is available. Add H5 and then M4 only where the pilot needs native operation. Preserve the distinction between the verified launch, actual solver output and the outstanding FIT convergence, FIP RMS, and TW face-motion qualifications.
4. **Handoff evidence.** Record the exact commit/build, commands, pilot outcomes, actual timing/capacity, API isolation results, and scoped unresolved items. Include a demonstration input and verified export for FIT, FIP and TW. A different reviewer can accept the authored candidate from these receipts. A local preview is usable while the owner considers publication.

From the existing Windows checkout, the baseline build and static mechanism tests are:

```powershell
Set-Location frontend
npm.cmd run build:pages
node --experimental-strip-types scripts/test-ei-mechanism-numerics.mjs
$env:CHROMIUM_EXECUTABLE = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
node scripts/test-ei-mechanism-browser.mjs
```

Use the Playwright provisioning steps in the existing Pages build verification workflow. Run the chart and browser journeys against the production Pages assets.

## Starting brief for the new agent

> Read this handover and the static trial in the existing CFDEI workspace. Verify the local candidate and start with H1, then H2. Reuse the seven existing browser mechanisms and the current case schema. Keep MECH, REC and RS reference-only. Prioritize workflow blockers, wrong decisions and key benchmark errors outside ±10%. Report an exact local build and replayable FIT, FIP and TW journeys, followed by coverage of all seven mechanisms. Keep the connected native lane within the approved host and workflow scope.
