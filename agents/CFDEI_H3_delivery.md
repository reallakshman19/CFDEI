# CFDEI H3 – desktop geometry and mesh preflight

Base: `1695fa6dbf9d9466098fc482e8689c5f8df6556a` (H1/H2 review branch).

## Delivered

- The native case builder exposes offline, dimensioned 2D FIT elbow, circular or square FIP tee, and thermowell schematics. The draft, schematic, and exported/native submission JSON share the same inputs. The existing STL preview is unchanged.
- Geometry, positive SI inputs, explicit thermowell solid divisions, and the existing FIP probe limits are checked before submission. The FIP cap is first, followed by the operator's configured extras in their entered order. FIP circular background spacing is nominal and is not the refined mesh. Structured block counts are labelled as estimates.
- Coarse, medium, fine and builder defaults use generated metadata from the native Python builders. The DFG plan displays active/solid counts from the same cell predicate as the worker. No solver defaults changed.
- The monitor labels persisted native QA for the job it belongs to. The builder displays a submitted receipt only for the matching request; editing geometry/profile marks the prior receipt stale. Synthetic or missing mesh evidence is unverified. Worker build is shown only if reported, and QA does not imply solver completion or engineering qualification.

## Evidence

- Generated-table drift check passed. Browser preflight matched 21 generated OpenFOAM/CalculiX deck configurations, including both tee geometries, square chamfer, all profiles/defaults and an explicit solid override. 13 invalid geometries/inputs were rejected. DFG preflight matched 8,983 active and 78 solid cells on the test grid.
- Desktop Chromium: 16 local preview/export comparisons and 3 geometry edits while API access was blocked. A separate intercepted HTTP fixture verified exact submit/export parity, stale and restored receipt states, and synthetic receipt rejection. That fixture is not an actual native run.
- Pages build passed with the existing bundle-size warning. Existing mechanism replay passed seven cases and three edited round trips at 1440 px. Numerical regression passed 54 EI fixtures, 9 boundary checks and 14 follow-on checks. H2 worker/cancellation/reload and DFG configured-versus-computed cell counts passed.
- Targeted backend regression: 25/25, including persisted HTTP and socket receipt identity (isolated fixture, not a connected worker).
- Not verified: a new live `checkMesh` receipt, a native solver run, native worker build, engineering qualification, or Windows timings. No mobile acceptance, merge or deployment.

## Replay

```sh
# Node 24; Python needs Jinja2 and NumPy for the deck builders.
python frontend/scripts/sync-native-mesh-profiles.py --check
node --experimental-strip-types frontend/scripts/test-native-preflight.mjs
cd frontend
npm run build:pages
node --experimental-strip-types scripts/test-native-preflight-browser.mjs
CFDEI_DESKTOP_ONLY=1 node scripts/test-ei-mechanism-browser.mjs
node scripts/test-guided-dfg-browser.mjs
```
