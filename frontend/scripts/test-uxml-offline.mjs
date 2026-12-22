import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {chromium} from "playwright";
const source=process.env.CFDEI_UXML_SOURCE;assert.ok(source,"Pin UXML receiver checkout before offline test");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
 const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});let page=await context.newPage();const app=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/";
 await page.goto(app);await page.locator('[data-offline-ready="yes"]').waitFor({timeout:20000});await page.close();await context.setOffline(true);
 page=await context.newPage();await page.goto(app);await page.locator('[data-offline-ready="yes"]').waitFor({timeout:20000});
 const button=name=>page.getByRole("button",{name,exact:true});await button("Use editable example").click();
 const original=await readFile(source+"/tests/fixtures/uxml-cii/WT01_C2.uxml");
 await page.getByLabel("Import local UXML").setInputFiles({name:"WT01_C2.uxml",mimeType:"application/xml",buffer:original});
 await page.locator("[data-uxml-summary]").filter({hasText:"36 components"}).waitFor();await page.getByRole("checkbox",{name:/explicitly adopt this length/}).check();await button("Apply selected FIT span").click();
 await page.locator('[data-field="velocity_m_s"]').fill("5");await button("Calculate locally").click();await page.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor();assert.equal(await page.locator('[data-result="support"]').textContent(),"stiff");
 await button("Save geometry draft").click();await page.locator("[data-uxml-status]").filter({hasText:"saved on this browser"}).waitFor();
 await page.reload();await button("Restore geometry draft").click();await page.locator("[data-uxml-summary]").filter({hasText:"36 components"}).waitFor();
 const pending=page.waitForEvent("download");await button("Download original UXML").click();assert.deepEqual(await readFile(await(await pending).path()),original);
 // A second compiled Worker must also be runnable from the offline package.
 await page.locator('details[aria-label="FIT pipe-span modal solver"] summary').click();
 const label=name=>page.getByLabel(name,{exact:true});
 await button("Modal transverse +Y").click();
 await label("Modal Young modulus Pa").fill("2e11");await label("Modal metal density kg/m3").fill("7850");await label("Modal mass basis").selectOption("dry");
 await button("Add modal restraint").click();await label("Modal restraint 1 source").selectOption("N1:SUPPORT#0");await label("Modal restraint 1 condition").selectOption("clamp");
 await label("Modal restraint 1 basis").fill("Isolated straight cantilever test with explicitly assumed fully clamped N1; not a whole-piping analysis");
 await page.getByRole("checkbox",{name:/explicitly adopt these linear equivalent/}).check();
 await button("Run pipe modal solver").click();await page.locator('[data-modal-status="completed"]').waitFor();
 const modalHz=Number(await page.locator("[data-modal-hz]").getAttribute("data-modal-hz"));assert.ok(Number.isFinite(modalHz)&&modalHz>0);
 assert.equal(await page.locator("[data-fit-model-frequency]").count(),0);
 assert.match(await page.locator("[data-offline-status]").textContent(),/Offline: using/);
 console.log(JSON.stringify({coldReopenAfterFirstSetup:true,offlineUxmlImport:true,fitSupport:"stiff",originalBytesRestoredAfterReload:true,bytes:original.length,offlineModalWorker:true,modalHz}));await context.close();
}finally{await browser.close();}
