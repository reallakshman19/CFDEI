# CFDEI Pages-only H4 release candidate

## Scope and gate

Main baseline: `95bd02b507a274ffb7000c064fa53892f54fc3af` (the served public app's JS matched an independent build of this commit before H4). Offline implementation source: `b452868b07dad90952c62320758e1999d57086a6`.

The candidate takes the tested frontend tree, including its H1–H3 frontend prerequisites, without the review stack's backend changes. No `backend/` files, native solver defaults, native worker operations, or Pages deployment workflow changes are included. Native mesh receipt fields remain optional in the browser; this release does not claim connected native validation.

The Pages verification workflow has read-only contents permission and runs on the dedicated candidate branch. It builds and rehearses desktop offline, update and rollback operation and emits separate candidate and rollback artifacts. Do not interpret artifact upload as deployment. A push to `main` also runs the separate public Pages deploy workflow, so approval to merge must explicitly include its deployment effect. Recheck the current main SHA, expected change set, and green hosted checks on the exact candidate before asking for that approval.

## Rollback to the pre-H4 build

**A plain Git revert is insufficient:** an existing profile can keep serving the cached H4 shell if `/CFDEI/cfdei-sw.js` turns into a 404. A clean profile does not reveal this failure.

1. Keep the `cfdei-pages-rollback-pre-h4` artifact from the exact verified candidate. Its receipt pins the old commit and hashes the restored assets and retirement Worker.
2. **Only with separate rollback authorization**, release that whole artifact to the same Pages path. The previous static app and `/CFDEI/cfdei-sw.js` must go together. The retirement Worker removes only CFDEI's versioned precache, unregisters itself, and does not reload tabs or erase case drafts. Do not place it inside the normal H4 artifact.
3. Ask returning pilot users to reconnect and close all CFDEI tabs/windows after the update, then reopen. Do not ask them to clear all browser data. Check both a returning profile and a clean profile, and verify the old shell and current asset hashes. Existing local case data remains stored, but the old UI may not expose newer case features; export valuable drafts before planned changes when possible.
4. Keep the retirement Worker available at its original URL while previously installed profiles may still return. A later offline-capable release can replace it with its own scoped Worker. Until rollback has been deployed and checked publicly, the rehearsal is local/CI evidence only.

Rehearse with Node 24, npm dependencies and Playwright Chromium available. From `frontend/`:

```sh
npm run build:pages
node scripts/verify-offline-desktop.mjs
node scripts/verify-pages-rollback.mjs 95bd02b507a274ffb7000c064fa53892f54fc3af
```

No merge, deployment, hosted native job, or Windows restart is part of this candidate preparation.
