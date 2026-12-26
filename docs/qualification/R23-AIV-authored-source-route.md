# R23 AIV exact-authored-source route proof

Provisional on integrated local industrial candidate `5567382522d3ea083df38e8dd63340f55673eb6c`. Does not expand ordinary AIV graph/source limits, change solver defaults, or claim acoustic propagation or engineering LOF.

## Exact shared source

Only byte-exact independently verified synthetic authored batch files with the three frozen SHA256s and recipe basis `Independent frozen synthetic authoring geometry` are admitted. No arbitrary edited/imported industrial file. Worker decodes the existing strict batch XML dialect (64 MiB / 100,000-record limit), normalizes its original geometry, reconstructs actual connected physical source topology with support-host station splits, and rejects any issue/repair/incorrect count. It does not regenerate an unrelated synthetic graph. All original source anchor IDs, reciprocal port identities, physical working node/edge IDs, component/segment IDs, and source support rows remain in the working receipt. Separate route envelope 12,000 working nodes permits the verified 11,029-node batch; ordinary 200/400 graph and 20-source/60-point limits remain unchanged.

Explicit synthetic case reviewed: every physical branch free-end port is a declared active synthetic source label, the trunk inlet is explicitly inactive. Two assessment anchors are the final tee outlet (Tn:EP2) and downstream trunk endpoint (MAIN(n+1):EP2). Every unique physical tree edge is explicitly oriented toward this declared trunk sink, separately from original source from/to fields; no plant flow inference. A root traversal and bounded assessment descendant pass yield signed geometric routes with exact source IDs. All routes retain source SHA, anchor/port/node identities; selected next-hop trace verifies edge lengths and signed delta and reports actual source support station row IDs. Raw 160 dB source label is illustrative only; no source sizing, attenuation or point acoustic power, sum, LOF or engineering result.

## Independent freeze and numerical results

Python stdlib XML oracle `frontend/scripts/freeze-r23-aiv-authored-route.py` parsed the exact three supplied authored UXMLs, verified reciprocal port links, identified explicit branch free-end ports and target anchors directly from XML, and calculated independent orthogonal Y-then-X path distances/signs without CFDEI topology/traversal code. Committed before candidate in `b751070`. Reference file SHA256 `e14a1e8eedfd04e37d8cbee5f37137c0fbcbfbbf84394aa5930b391ff8e0c87c`.

| Authored joints | Exact working nodes/edges | Source SHA256 | Active/inactive source rows | Support rows |
|---:|---:|---|---:|---:|
|1000|1101/1100|22cdf17e6ee49567b4048423a07955e6f9b0b39a2527279af3f7c27955e07049|29/1|101|
|5000|5514/5513|c42b6cccc1b697cb10101b1b92030fb5085ecab4f67beeef36f4f392ff4df71f|147/1|514|
|10000|11029/11028|b55580d9b22d0e44e506f3893e3fc4fd32040e15974fd3a8dd664e6969256d2a|294/1|1029|

Three numerical groups passed: all exact source custody, all 940 active source-to-two-target distances and signed XYZ controls matched independently, actual source edge/station IDs extracted in selected traces, changed source bytes/tier/case/group/review/inactive-source refusal. Physical tree edge visits 2200/11026/22056; cumulative explicit typed-array allocations 24,222/121,308/242,638 bytes (not whole process memory). Actual local source parse/hash/normalize/route elapsed 588/3584/5288 ms. 10k geometric bounds: T294:EP2 30.286–1203.286 m, MAIN295:EP2 34.143–1207.143 m; not acoustic energy bounds.

## Actual desktop route

Collapsed separate AIV editor diagnostic accepts the exact frozen authored UXML files, explicit review and tier. Separate worker, exact graph and source inventory receipt export, source/target anchor trace including source support station rows, cancellation and stale source/tier/review guard. Input state does not replace or alter the existing AIV workspace. Tests use the authored batch evidence directory explicitly; default co-located browser-evidence/r23-large-authoring path for cumulative hosted run. Re-run `CFDEI_AUTHORED_BATCH_SOURCE=/path/to/exact/batch CFDEI_BROWSER_EVIDENCE=/tmp/aiv-source node --experimental-strip-types scripts/test-r23-aiv-authored-route.mjs`; build static Pages; run `CFDEI_TEST_URL=http://127.0.0.1:4225/CFDEI/ CHROMIUM_EXECUTABLE=/path/to/chromium CFDEI_AUTHORED_BATCH_SOURCE=/path/to/exact/batch CFDEI_BROWSER_EVIDENCE=/tmp/aiv-source node scripts/test-r23-aiv-authored-route-browser.mjs`.

The exact synthetic shared source graph is now reused for **route-only** proof. Full branched acoustic propagation, real pressure/flow/source device authority, fitting/acoustic transfer behavior, fatigue local stress, actual measured duty and plant qualification remain HOLD. No merge, deploy, release or solver-default change.
