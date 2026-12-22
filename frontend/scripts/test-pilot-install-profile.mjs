// Real Pages preview, persistent Chromium user-data directory, separate
// browser launches. This verifies browser installability and start URL cache;
// it does not claim an OS desktop shortcut or manual installed-window check.
import assert from "node:assert/strict";
import {mkdtemp,rm,writeFile,mkdir} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {chromium} from "playwright";
const profile=await mkdtemp(path.join(tmpdir(),"cfdei-p5-profile-")),app=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/";
const opts={executablePath:process.env.CHROMIUM_EXECUTABLE,headless:true,viewport:{width:1440,height:900},args:["--no-sandbox","--disable-dev-shm-usage"]};
const evidence=path.join(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","p5-pilot");await mkdir(evidence,{recursive:true});
let context;
try{
 context=await chromium.launchPersistentContext(profile,opts);let page=context.pages()[0]??await context.newPage();
 await page.goto(app);await page.locator('[data-offline-ready="yes"]').waitFor({timeout:20000});
 const manifestHref=await page.locator('link[rel="manifest"]').getAttribute("href");assert.ok(manifestHref);
 const manifest=await page.evaluate(async href=>(await fetch(href)).json(),manifestHref);
 assert.equal(manifest.scope,"./");assert.equal(manifest.start_url,"./");assert.equal(manifest.display,"standalone");
 assert.deepEqual(manifest.icons.map(x=>x.sizes).sort(),["192x192","512x512"]);
 const startUrl=new URL(manifest.start_url,new URL(manifestHref,app)).href;assert.equal(startUrl,app);
 const cdp=await context.newCDPSession(page),installability=await cdp.send("Page.getInstallabilityErrors");assert.deepEqual(installability.installabilityErrors,[]);
 await page.getByRole("button",{name:"Use editable example",exact:true}).click();await page.locator('[data-field="velocity_m_s"]').fill("4.2");
 await page.getByRole("button",{name:"Save case",exact:true}).click();await page.locator("[data-local-status]").filter({hasText:"saved on this device"}).waitFor();
 await page.evaluate(()=>localStorage.setItem("p5-unrelated-storage","sentinel"));
 const version=await page.locator('meta[name="cfdei-offline-build"]').getAttribute("content");
 await page.screenshot({path:path.join(evidence,"12-installable-profile.png")});
 await context.close();context=undefined;
 // Relaunch the same persistent browser profile without connectivity and
 // navigate to the exact manifest start URL (not an asserted OS shortcut).
 context=await chromium.launchPersistentContext(profile,opts);await context.setOffline(true);
 page=context.pages()[0]??await context.newPage();await page.goto(startUrl);
 await page.locator('[data-offline-ready="yes"]').waitFor({timeout:20000});
 assert.equal(await page.locator('meta[name="cfdei-offline-build"]').getAttribute("content"),version);
 assert.equal(await page.locator('[data-field="velocity_m_s"]').inputValue(),"4.2");
 assert.equal(await page.evaluate(()=>localStorage.getItem("p5-unrelated-storage")),"sentinel");
 await page.getByRole("button",{name:"Calculate locally",exact:true}).click();await page.locator('[data-result="governing_lof"]').waitFor();
 assert.match(await page.locator("[data-offline-status]").textContent(),/Offline: using/);
 const expectedLOF=5.152746149865874*(4.2/5)**2,observedLOF=Number(await page.locator('[data-result="governing_lof"]').textContent());assert.ok(Math.abs(observedLOF-expectedLOF)<1e-6);
 await page.screenshot({path:path.join(evidence,"13-offline-reopened-profile.png")});
 const proof={desktop:"1440x900",persistentProfile:true,normalLaunches:2,installabilityErrors:installability.installabilityErrors,manifest:{scope:manifest.scope,display:manifest.display,start_url:manifest.start_url,icons:manifest.icons.map(x=>x.sizes),manifestShortcuts:manifest.shortcuts??[]},manifestStartUrlReopenedOffline:true,caseRestored:true,otherStoragePreserved:true,offlineLOF:observedLOF,expectedLOF,build:version,osShortcut:"not verified; requires owner's installed desktop browser"};
 await writeFile(path.join(evidence,"persistent-profile.json"),JSON.stringify(proof,null,2)+"\n");console.log(JSON.stringify(proof));
}finally{await context?.close();await rm(profile,{recursive:true,force:true});}
