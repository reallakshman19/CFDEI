# Independent review: V0–V8 desktop graphical work, and release readiness

- Reviewed: `dot/cfdei-v8-transient-reach` at `fa11cd6eed6c2297fdd6ed9929801a18134c7388`
- V0–V8 diff base: `edf10f2` (R16.1 audit). 57 files, +3911/−21.
- Main at review time: `95bd02b`. It is an ancestor of the reviewed commit, so the branch can fast-forward.
- V9 (`7ed0ce1`) and V10 (`a1a787c`) were read at source level only, not independently probed. Hosted CI is green on both.
- Released to main on 2026-12-23 as `9416d97`, then `2885751` (frontend image build fix). No native solver was run.

## Decision

| Scope | Decision |
|---|---|
| Static desktop workbench (R1–V8) to main | **CONDITIONAL**: clear M1 first; fix F1 and F2 before anyone relies on the V3 or V8 candidate figures |
| V3 AIV point power, V8 T2.8 transient candidate, V7 supplied scores | Qualification or arithmetic aids only. No engineering use |
| Connected native mode, real OpenFOAM/preCICE/CalculiX runs | **NOT VERIFIED** in this review |

## Follow-up: fixes applied on top of V10

Based on V10 (`a1a787c`). The findings below describe the code as reviewed.

| Item | Status |
|---|---|
| F1 hidden second route | Fixed, with a regression test. Agrees with brute-force route enumeration on 6,000 random networks; the reviewed code disagreed on 49 |
| F2 closure time and `phi` | Fixed: unit shown, and the closure candidate is refused unless `phi` was entered for the current closure time. Older drafts open but need the new value. No equation changed |
| M1 competing Pages deployment | `jekyll-gh-pages.yml` removed |
| M3 CI base pin | Fixed on `claude/update-main-pin`: the main pin is now `CFDEI_MAIN_BASE`, separate from `CFDEI_ROLLBACK_BASE`, which must stay at `95bd02b`. Update the main pin each time main moves |
| V10 bundle limit | Resolved by the V10 work: 498,325 bytes with these fixes, against a 500,000 limit. About 1.7 kB is left |

## What each phase delivers

| Phase | Result |
|---|---|
| V0 SVG foundation | Delivered. Strict schema, revisions, undo, split/reverse and stale-edit protection hold |
| V1 FIT restraints | Delivered. Feeds the existing modal solver; no solver change |
| V2 AIV flare network | Delivered. See F1 |
| V3 AIV point contributions | Delivered as a qualification candidate. Unknown sources block the sum, as they should. Inherits F1 |
| V4 AIV LOF qualification | **Not delivered.** No branch, commit or code. The V5 and V6 notes say it is blocked on source authority. Do not count it as complete |
| V5 FIP | Delivered. The EI screen stays separate from the acoustic diagnostics |
| V6 Thermowell | Delivered. Historical EI T4 plus beam model; not ASME PTC 19.3 TW |
| V7 SBC | Delivered as arithmetic on supplied scores. Type 3 and unequal end LOFs are refused |
| V8 Transients | Delivered. Bound and ramp use the existing worker; T2.8 is a candidate. See F2 |

V0–V8 change nothing in `frontend/src/engineering`, `App.tsx` or `backend`, so the "no solver change" claim holds.

## Merge conditions

**M1 (blocker): two workflows deploy Pages on every push to main.** `jekyll-gh-pages.yml` and `deploy.yml` use different concurrency groups, so the last to finish wins. After the PR 3 merge a second deployment replaced the app within about 10 seconds, and it returned only after a manual re-run about 27 minutes later. That run has since been deleted; Jekyll is inferred because it is the only other Pages deployer on main. Remove or disable `jekyll-gh-pages.yml` before merging.

**M2: merging is releasing.** `deploy.yml` publishes on every push to main and runs no tests first. Merge only a commit whose "Pages static build verification" run is green.

**M3: the CI guard breaks once main moves.** `pages-build.yml` requires `origin/main` to equal `95bd02b` and `backend` to be unchanged from it. Every later push to a listed branch will fail until the main pin is updated. The same value also selects the rollback baseline, which must not change, so the two need separate settings.

**M4: a pull request starts expensive native jobs.** `p3-live-openfoam`, `p4-stl-native` and `p4-thermowell-native` have no path filter; the browser-native workflows match `frontend/src/**`. A fast-forward push avoids these, but still deploys.

## Findings

### F1 (medium): an unreviewed line can hide a second route (V2, V3)
`frontend/src/workspace/flareNetwork.ts`, `directedPath`. Only edges on the chosen path are checked for a reviewed direction. An unreviewed edge elsewhere is trusted as drawn.

Reproduced with S→J 10 m, J→W 28 m, J→X 5 m and an unreviewed 5 m X/W edge:
- drawn W→X: `resolved`, 38 m
- drawn X→W: `ambiguous`

If the 20 m route is real, V3 at 154 mm bore subtracts 14.8 dB instead of 7.8 dB, understating point sound power by 7 dB. V3 does ask the user to review the route, which limits but does not remove the risk.

Fix: return `unreviewed-direction` if treating unreviewed edges as two-way creates another route. Add this case to `test-v2-flare-numerics.mjs`.

### F2 (medium): closure time does not drive the liquid-closure load (V8)
`frontend/src/workspace/transientReach.ts`, `evaluateCandidate`. Closure time only selects the fast or slow branch; the slow load depends on a separately typed `phi`. With the shipped fixture, 1 s, 5 s and 30 s all give 38,960 Pa and candidate LOF 0.574.

`omega = rho·v·L·phi/P` is dimensionless only if `phi` is in 1/s, so `phi` must already contain the timing. The screen shows no unit and keeps the old `phi` when the time changes.

Fix: label the unit, record the closure time `phi` applies to, and refuse the run when they differ. The published D4.2 mismatch (54,084 Pa against about 4,500 Pa) remains unresolved and is correctly disclosed.

### F3 (low): V8 accepts contradictory flow inputs
The bound uses the signed velocity change and declared wave speed; the candidate uses a separate velocity and computes its own wave speed. A change of −1 m/s with a velocity of 5 m/s is accepted, giving 1.0 MPa and 6.97 MPa for the same case. The fixture itself declares 1000 m/s against a computed 1394 m/s. Show a mismatch warning.

### F4 (medium): network drafts are outside named projects
V0, V2, V3, V5, V7 and V8 each keep one draft in their own `localStorage` slot. R14 named projects do not include them, so a project export omits the network behind a result. Saving a second draft overwrites the first, and there is no unsaved-changes warning on closing the tab. Store them as project assets.

### F5 (low): number and key handling differs between phases
- V5 accepts `0x10` as 16, as does the existing AIV worker used by V2. V7 and V8 refuse it. Use one parser.
- `fipCsv` has its own weaker formula guard. Not exploitable today (its values are numeric); use the shared `csvCell`.
- V2, V3, V7 and V8 sort hashed keys with `localeCompare`, so the same case can hash differently in another browser language. V0 uses code-point order.

### F6 (low): duplicated panel code
V5, V7 and V8 repeat worker, storage, import and row-editor code. Extract the shared part before adding more panels.

### F7 (medium, pre-existing): two thermowell methods
The browser uses historical EI T4; the server register uses ASME PTC 19.3 TW-2016. The same well can get different answers. Port PTC 19.3 to the browser or label the method beside every thermowell result.

## Evidence

All local, on `fa11cd6`, Node 22 (CI uses 24):
- TypeScript and Pages build pass.
- 16 numeric suites pass, including V0, V2, V3 and V5–V8.
- 13 browser suites pass: V0–V3 and V5–V8 journeys, V2 and V8 zoom, plant batch, native bundle, raw history.
- Native bundle: 198 generated files identical to the backend builders; 6 synthetic round trips; 0 API requests; 0 native runs.
- Raw history: 26,921 comparisons with the Python reports pass.
- Hosted CI for `fa11cd6` is green (run 51193829376).

Independent checks on the earlier `df9256d`:
- Browser and server FIT/FIP/AIV: 7,071 random comparisons, worst relative difference 2.1e-15.
- Modal solver against a separate SciPy solver: 136 scenarios, worst error 4.0e-5.

Not verified: native solver runs, the bundle's container recipe, connected login on `fa11cd6`, the live site, and use on the owner's Windows PC.

## Release steps

1. Confirm "Pages static build verification" is green on the final commit.
2. With owner approval, fast-forward main to that commit. This deploys the live page.
3. Check that the live page is the workbench.
4. Update the pinned main commit (M3) on the next development branch.
