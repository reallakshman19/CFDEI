# R23 AIV explicit branched route-scale diagnostic

Provisional opt-in candidate on exact PR43 `51f3b51148d3df28eb0cff01ed40f21ac7fc5c74`. No general full-network acoustic solve, increase to existing authoring/editor limits, new defaults, deployment, engineering LOF or plant clearance.

## Root cause and scope

Legacy AIV flare editor/source/point power is intentionally bounded (graph, source and point count, reviewed directed paths, single-ID attenuation only). Running it with unmodified caps cannot prove 1k/5k/10k authored and solved branched piping. A separate sparse geometry route diagnostic avoids implying this is a solved acoustic network. It materializes all 1k/5k/10k synthetic XYZ physical nodes and directed straight edges, not a scalar beam mesh or count-only stub. The explicit comb has 2 m header increments and alternate signed ±3 m branch legs, 500/2500/5000 physical leaf sources, 2 assessment points. Every source records explicit active/inactive state, case/group, PWL label and provenance. An active PWL is a synthetic raw source label, not calculated or propagated gas device power. No point power sum or attenuation/LOF is emitted, invariant in all candidate receipts.

A Kahn topological pass detects directed cycles. Reverse target-specific dynamic programming tracks capped path multiplicity (0/1/multiple), exact sum of geometric straight centreline lengths, signed coordinate deltas, next hop. It examines every outgoing reviewed edge, refusing ambiguous routes rather than selecting a shortest path. Source rows with unknown state, unreviewed declaration, wrong case/group, absent PWL, disconnected/ambiguous path block the whole reviewed geometric distance interval at the point, not a partial sum. Unreviewed direction, inconsistent declared straight geometry, incomplete source/point inventory or directed cycle reject graph. A selected route traces exact edge IDs and reconciles signed delta and length from graph. Work is O((V+E) times bounded assessment count), no all-pairs path array. Output graph and route rows retained; typed array allocation is explicitly measured in bytes; graph/JSON objects and process/browser memory separate.

## Frozen controls and results

Independent script `frontend/scripts/freeze-r23-aiv-route.py`, fixture `frontend/tests/fixtures/r23-aiv/independent-route-reference.json` SHA256 `51533c5fc225c1b83d698601f201bd75776e83b264d8b8fa49cd3e32a68447f5` committed before candidate in `6c14de8`. Control formula source leaf i → trunk j: length 3+2(j−i), signed delta (2(j−i), −3 for positive-Y leaf or +3 for negative-Y, 0). Frozen count controls and refusals. Four numerical groups passed. Actual graph direct counts, selected signed route controls, complete source inventory and independent graph digest all matched.

| Explicit nodes | Directed edges | Sources active / inactive | Edge visits | Cumulative typed-array bytes | First/last target distance bounds (m) |
|---:|---:|---:|---:|---:|---|
| 1000 | 999 | 448 / 52 | 2,996 | 97,988 | [5,997] / [7,999] |
| 5000 | 4999 | 2248 / 252 | 14,996 | 489,988 | [5,4997] / [7,4999] |
| 10000 | 9999 | 4498 / 502 | 29,996 | 979,988 | [5,9997] / [7,9999] |

Initial synchronous full-graph JavaScript SHA digest failed the frozen 5 s gate at 10k. Only graph digest was changed to WebCrypto in worker; no numerical tolerance or gate relaxation. Second run 122/258/295 ms, process peak RSS 135,675,904 bytes (not dedicated solver/browser memory). Graph digest and full output validated independently. Adverse cycle, multiple alternate paths, disconnected source, unreviewed edge direction, case mismatch, unknown or unreviewed source, source PWL missing, inconsistent length and inventory omission refuse correctly. Graph receipt retains no point acoustic power or LOF.

## UI and reproduction

Desktop AIV flare editor contains a collapsed separate synthetic diagnostic. No auto-run, explicit reviewed fixture and node tier, separate worker, cancellation, stale tier/review invalidates receipt, signed trace and JSON full graph receipt export. No edit of existing AIV graph/source/point engine. Re-run `CFDEI_BROWSER_EVIDENCE=/tmp/aiv-scale node --experimental-strip-types scripts/test-r23-aiv-route-scale.mjs`; build Pages; run `CFDEI_TEST_URL=http://127.0.0.1:4224/CFDEI/ CHROMIUM_EXECUTABLE=/path/to/chromium CFDEI_BROWSER_EVIDENCE=/tmp/aiv-scale node scripts/test-r23-aiv-route-browser.mjs`.

Actual authored 5k/10k UXML and full solved AIV propagation, pressure/flow/device source qualification, arbitrary physical geometry including reducers/fittings/reflections, shell local stress and plant duty remain HOLD. The scale counterexample is not a design or release decision.
