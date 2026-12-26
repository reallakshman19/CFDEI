import assert from "node:assert/strict";
import {chromium} from "playwright";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
const base=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/",out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","r21-history");await mkdir(out,{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]}),c=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block",acceptDownloads:true}),p=await c.newPage(),checks=[],errors=[],blocked=[];
p.on("pageerror",e=>errors.push(e.message));await c.route("**/*",r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith("/CFDEI/")&&!u.pathname.includes("/api/")?r.continue():(blocked.push(u.href),r.abort());});const btn=name=>p.getByRole("button",{name,exact:true});
try{
 await p.goto(base);await p.getByRole("tab",{name:"Advanced Diagnostics",exact:true}).click();await p.getByText("R21 · Measured history diagnostics",{exact:true}).click();await btn("Load synthetic B-HIST-01").click();const entry=p.getByLabel("R21 history input JSON");
 const raw=await entry.inputValue();await btn("Calculate measured diagnostic").click();await p.locator('[data-r21-current="yes"]').waitFor();const [file]=await Promise.all([p.waitForEvent("download"),btn("Export R21 history receipt").click()]);const r=JSON.parse(await readFile(await file.path()));assert.equal(r.inputSha256,createHash("sha256").update(raw).digest("hex"));assert.ok(Math.abs(r.result.harmonic.accelerationRms-Math.sqrt(2))<1e-10);assert.ok(Math.abs(r.result.cross.phaseYRelativeToXDeg+45)<1e-10);assert.equal(r.result.engineeringQualified,false);await writeFile(join(out,"receipt.json"),JSON.stringify(r,null,2));await p.screenshot({path:join(out,"diagnostic.png")});checks.push("Actual B-HIST-01 desktop entry, analytic RMS/signed phase, exact receipt");
 const bad=JSON.parse(raw);bad.rows[20][0]+=.001;await entry.fill(JSON.stringify(bad));await p.locator('[data-r21-current="no"]').waitFor();assert.ok(await btn("Export R21 history receipt").isDisabled());checks.push("Changed input invalidates current export");
 await btn("Calculate measured diagnostic").click();await p.getByRole("alert").filter({hasText:"uniform timestamps"}).waitFor();assert.ok(await btn("Export R21 history receipt").isDisabled());checks.push("Nonuniform sampling refused in actual UI");
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);console.log({checks,errors,blocked});await writeFile(join(out,"report.json"),JSON.stringify({checks,errors,blocked},null,2));
}finally{await browser.close();}
