# R05 — immutable source binding for selected shared FIV

Baseline: exact PR #33 head `cac539e640f9058030710c96d00ed5cc676a20ab`. R05 is a source-selection/receipt containment change, not a new solver or empirical-method qualification. No merge or deploy.

## Before / after

FIV-01 demonstrated that a same ID and equal length could be accepted from an unrelated SHA, locator and endpoints if the caller provided a constructed reach. The selected-reach adapter previously had no custody of nominal section or source revision. It now issues an immutable binding only while projecting a real source GeometryDraft. The binding fixes source file SHA/name/revision, geometry ID and canonical geometry/repair digests, original component/segment IDs, physical endpoint XYZ and host stations, section, material, full undirected projection membership and group identity. Its synchronous SHA-256 is independently cross-checked using Node crypto. The legacy SourceRef schema is preserved: the string revision carries the original numeric revision plus the exact binding SHA, and the numeric source revision is explicit in the receipt.

A source-linked ID/length alone is no longer sufficient. In-memory copied reaches, modified source metadata, graph endpoint association, nominal geometry or material mutations, missing/foreign group coverage, reimported graphs and manual reconstructed edges cannot inherit FIV authority. The full physical projection must still match its immutable binding; reverse orientation can match the undirected geometry only after explicit renewed flow/span review. Engineering undo/redo creates a new revision and cannot reactivate a previous receipt. Viewport-only operations are excluded from identity. A newly shared source (including a renamed actual source file with identical bytes) requires explicit re-adoption. Graph-based FIP remains a separate draft and method.

The review key is bound to graph engineering identity, source selection and the exact fluid/flow/span declaration. The selected unsupported span is a hypothetical separately reviewed screening input constrained to a positive length no greater than its physical straight reach; no support engagement, damping, structural mode or physical support-to-support span is inferred. The version-2 receipt exposes the digest, full source binding, declared review and effective numerical inputs; overlays and the separate FIV inventory row can be current only on that exact source. Old history is labelled STALE/HISTORICAL, not an active score. No combined FIP/FIV risk score.

## Frozen independent controls

- Original FIV-01 same ID/equal length but wrong source file/locator/endpoints: explicit refusal, no worker input/receipt.
- FIT-01 OD 168.3 mm, wall 7.11 mm, hypothetical span 2 m, liquid density 800 kg/m³, velocity 10 m/s: existing LOF remains exactly **2.1832632874182893**. This is frozen arithmetic regression, not qualification of the empirical EI correlation.
- Canonical source digest checks against independent Node SHA-256, including UTF-8 and SHA block boundary.
- Distinct equal-length pipes and disconnected source group fixture, wrong orientation/document/group/repair/section mutations, deleted/split/recreated reach, reimport, flow review and stale inventory/export.

Dedicated verification:
```sh
node --experimental-strip-types scripts/test-r05-fiv-binding-numerics.mjs
node --experimental-strip-types scripts/test-shared-fip-fiv-numerics.mjs
node scripts/test-r05-fiv-binding-browser.mjs
```
The first test creates the small synthetic UXML used by the third test in the browser evidence directory. Both tests must use the same `CFDEI_BROWSER_EVIDENCE` root. Existing historical FIP/FIV arithmetic controls use adapter-issued source reach and explicit current review, not naked declarations. The original audit harness and sealed PR30 outputs must remain unchanged; extend the cumulative active runner to assert FIV-01 refusal and retain all previously fixed failures.

The model still requires independently reviewed real plant geometry, actual support states and unsupported span, source material/operating provenance and method applicability. This phase does not qualify a general FIV network response or supply missing real fixture/engineering-authority evidence.

## Local execution evidence

- TypeScript no-emit and Pages production build: PASS. All eight compiled PR33 worker file SHA-256 values matched byte-for-byte (no numerical worker or solver defaults changed).
- Dedicated numerical suite: 9/9 grouped checks passed, including exact frozen LOF. Seven inherited numerical suites: 75/75 grouped checks pass (V5 FIP 18, shared AIV 4, shared FIP/FIV 4, PR31 audit geometry 4, industrial authoring scale 4, V3 AIV point 32, V16 FIP gas 9).
- Actual offline-origin desktop Chromium UI: 6/6 R05 grouped checks, exact same LOF, no page errors and no external requests. Tested actual source UXML import/share/adopt, selected Worker run and version-2 receipt, viewport zoom/fit preserving evidence, reverse requiring renewed review, undo/redo refusing old review, split/delete and new same-length manual reach, draft reimport, and explicit new adoption when the original file name changes with identical bytes.
- Standalone G0 script needs complete retained PR30 Git history and cumulative acceptance harness. This isolated shallow clone cannot run its prior catalogue mapping section; do not claim G0 requalification from this local branch. Parent stack qualification must run G0 and all previously fixed audit gates after integration.
