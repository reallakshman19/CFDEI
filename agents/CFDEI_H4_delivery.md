# CFDEI H4 — desktop offline delivery

Base: `ff7173b50cef34cc2cd033f99318f987fa595e11` (H3 review branch).

## What changed

- The Vite Pages build at `/CFDEI/` now includes a scoped standalone app manifest and service worker. A regular connected root build does not register an offline worker.
- Wait for **Ready to open offline** on the first connected visit. The shell, CSS, app JavaScript, icons, manifest and calculation Worker are cached as one verified revision. A missing or mismatched asset cannot activate an incomplete revision. API requests, uploads, and authenticated downloads remain on the network.
- Browser installation is optional. The install button appears if the browser offers its native prompt; the workbench can also reopen offline in an ordinary tab. A fresh profile still needs a connected first load. Clearing browser data or storage eviction can remove offline access.
- On a new build, **Apply downloaded update** is blocked during a browser calculation and while another CFDEI window is open. Activation doesn't reload the page. Use **Reload updated app** when ready, after exporting any native draft or batch you need. Browser case drafts stay in the same origin's storage. Only the previous generation's immutable JS/CSS can serve an older open document; HTML only comes from the active generation.

See [Chrome's desktop web app installation guidance](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app) and the [service-worker lifecycle](https://web.dev/articles/service-worker-lifecycle) for the platform behavior behind the optional install and waiting update.

## Evidence

- Actual 1440-px Chromium using an HTTP loopback origin and real Service Workers. The manifest had no Chromium installability warnings. Closed the original tab, disconnected the test browser, then reopened the app and ran FIT, FIP and thermowell, including JSON and CSV exports. A clean profile could not start offline.
- A corrupt update served a mismatched Worker with HTTP 200 and was rejected. The next valid update waited during a DFG calculation and did not apply while another CFDEI tab was open. It did not reload any tab automatically. The already-prepared replacement reopened offline, the new Worker calculated a case, and all pilot drafts remained. Verified cache contents matched the two static asset lists exactly; an unrelated project cache on the same origin was untouched.
- Nine mock network-only requests covered reads, an authenticated artifact, an upload, and unmatched paths. None was saved or served as offline app content.
- Existing desktop EI, H2 DFG and H3 native preflight browser regressions passed. EI numerics: 54 fixtures, 9 boundary checks. Pages and connected root builds passed with the existing large-bundle warning.
- Not verified in this run: installing a Windows shortcut, a real GitHub Pages deployment, native jobs, or mobile behavior. No merge, deployment, or solver-default change.

## Run locally

From `frontend/` with Node 24, npm dependencies and Playwright Chromium available:

```sh
npm run build:pages
npm run preview -- --base /CFDEI/ --host 127.0.0.1 --port 4173
# In a separate shell; builds two real isolated revisions without changing the checkout.
node scripts/verify-offline-desktop.mjs
```

The Pages artifact includes `cfdei-offline-build.json`, which records the exact static cache manifest and checksums for review. It is not itself cached.
