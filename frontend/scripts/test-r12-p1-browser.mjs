// Actual desktop static UI acceptance of UX-05 through UX-10 and explicit
// origin reachability. R4/R6/R7/R8 suite independently covers batch/overlay/raw.
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {chromium} from "playwright";
import {profiles} from "../src/engineering/profiles.ts";
import {project} from "../src/engineering/project.ts";
import {run} from "../src/engineering/runner.ts";
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","r12-p1");
await mkdir(out,{recursive:true});
const base=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
await ctx.addInitScript(()=>{window.__cfdeiCaseDownloads=[];document.addEventListener("click",e=>{const target=e.target;if(target instanceof HTMLAnchorElement&&target.download==="cfdei-local-case.json")window.__cfdeiCaseDownloads.push(navigator.userActivation.isActive);},true);});
let page=await ctx.newPage();const errors=[],unexpected=[],checks=[],routing=[],invalid=[];const singleTabStress=process.env.CFDEI_P1_SINGLE_TAB==="1";
ctx.on("request",request=>{const u=new URL(request.url());if((["https:","http:"].includes(u.protocol)&&u.origin!==new URL(base).origin)||u.pathname.includes("/api/"))unexpected.push(request.url());});
const watchPage=p=>p.on("pageerror",e=>errors.push(e.message));watchPage(page);
// Separate independent routing groups into real tabs on the same browser profile.
// The CI Chromium runner intermittently stops emitting downloads after ten rapid
// same-tab downloads; each route/export is still exercised with the same checks.
// CFDEI_P1_SINGLE_TAB=1 retains the stricter local repeated-export stress replay.
const nextTestTab=async()=>{if(singleTabStress)return;await page.close();page=await ctx.newPage();watchPage(page);await page.goto(base);await page.locator('[data-offline-ready="yes"]').waitFor({timeout:60000});};
const btn=n=>page.getByRole("button",{name:n,exact:true}),tab=n=>page.getByRole("tab",{name:n,exact:true}),label=n=>page.getByLabel(n,{exact:true}),field=k=>page.locator('[data-field="'+k+'"]'),status=()=>page.locator("[data-local-status]");
const shot=async n=>{await page.screenshot({path:join(out,n+".png")});};
const download=async button=>{
 const target=btn(button);
 // Scroll the real export control clear of the sticky case bar; do not force a click.
 await target.evaluate(el=>el.scrollIntoView({block:"center",inline:"nearest"}));
 try{const [event]=await Promise.all([page.waitForEvent("download"),target.click()]);return readFile(await event.path());}
 catch(e){await shot("download-failure-"+routing.length);console.error("Export failure",routing.length,await label("Local method").inputValue(),await status().textContent(),errors);throw e;}
};
const exportCase=async()=>{const before=await page.evaluate(()=>window.__cfdeiCaseDownloads.length);const result=JSON.parse(await download("Export JSON"));const events=await page.evaluate(()=>window.__cfdeiCaseDownloads);assert.equal(events.length,before+1,"Exactly one native anchor click per case export");assert.equal(events.at(-1),true,"Case JSON download must retain browser user activation");return result;};
const importCase=async (method,inputs=profiles[method].reference)=>{const j=project(method,inputs,null,"draft");await label("Import any local case JSON").setInputFiles({name:"p1-case.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(j))});await status().filter({hasText:"Inputs loaded; recompute to verify"}).waitFor();await page.waitForFunction(m=>document.querySelector('select[aria-label="Local method"]')?.value===m,method);assert.equal(await label("Local method").inputValue(),method);};
const calculate=async()=>{await btn("Calculate locally").click();await status().filter({hasText:"Calculated"}).waitFor();};
try{
 await page.goto(base);await page.locator('[data-offline-ready="yes"]').waitFor({timeout:60000});
 // Routing from Advanced and other mechanisms via actual import controls.
 const pairs=[["FIT","FIT"],["FIP_EI","FIP"],["TW_EI","TW"],["AIV","AIV"],["TRANS","TRANS"],["CAV_FLASH","CAV/FLASH"],["SBC","SBC"],["FLOW2D","Advanced Diagnostics"],["ACOUSTIC2D","Advanced Diagnostics"],["DFG2D","Advanced Diagnostics"],["BRANCH_ACOUSTIC","FIP"],["FIT_SUPPORT","FIT"],["FIP","FIP"],["TW","TW"]];
 for(const [method,family] of pairs){
  if(routing.length===7)await nextTestTab();
  await tab(family==="Advanced Diagnostics"?"FIT":"Advanced Diagnostics").click();
  await importCase(method);assert.equal(await tab(family).getAttribute("aria-selected"),"true");assert.equal(await page.locator("[data-result]").count(),0);
  const j=await exportCase();assert.deepEqual(j.inputs,profiles[method].reference);assert.equal(j.result,null);routing.push({method,family});
 }
 await nextTestTab();
 // Search by ID and explicit load; no hidden benchmark/default adoption.
 await tab("FIT").click();await btn("Open a benchmark").click();await label("Search reference benchmarks").fill("EI08-FIT-SUPPORT-L1");
 assert.equal(await label("Local benchmark").locator("option").count(),2);assert.equal(await btn("Load benchmark").isDisabled(),true);
 await label("Local benchmark").selectOption("EI08-FIT-SUPPORT-L1");await btn("Load benchmark").click();await calculate();assert.equal(await page.locator('[data-result="support"]').textContent(),"stiff");await shot("01-searchable-benchmark");checks.push("benchmark search and explicit load");
 // Conditional field labels are not a new numerical validator. Check actual errors.
 const bad=[
  ["FIT","density_kg_m3",""],["FIT","od_m","-1"],["FIT","wall_m","1"],["FIT","phase",""],["FIT","velocity_m_s",""],
  ["FIP_EI","viscosity_pa_s","-1"],["FIP_EI","sound_m_s",""],["FIP_EI","length_m","-1"],["FIP_EI","main_id_m","-1"],
  ["TW_EI","young_pa",""],["TW_EI","tip_od_m","-1"],["TW_EI","parent_schedule",""],
  ["TRANS","wave_speed_m_s","-1"],["AIV","up_pa","-1"],["CAV_FLASH","p_up_abs_pa","50000"]
 ];
 for(const [method,key,value] of bad){
  await importCase(method);const f=field(key),aria=await f.getAttribute("aria-label");
  if(await f.evaluate(e=>e.tagName)==="SELECT")await f.selectOption(value);else await f.fill(value);
  await btn("Calculate locally").click();await status().filter({hasText:"Review input"}).waitFor();
  assert.equal(await f.getAttribute("aria-label"),aria,method+" "+key);assert.equal(await f.getAttribute("aria-invalid"),"true",method+" "+key);
  assert.equal(await f.evaluate(e=>e===document.activeElement),true,method+" "+key);
  assert.match(await f.getAttribute("aria-describedby"),/-error-/);assert.equal(await page.locator("[data-result]").count(),0);
  invalid.push({method,key,accessibleName:aria,focus:true});
  if(method==="FIT"&&key==="density_kg_m3"){assert.match(await f.locator("..").textContent(),/Required/);await shot("02-fit-density-required");}
 }
 await importCase("FIT",{...profiles.FIT.reference,phase:"multiphase",gas_mass_kg_s:1});
 assert.match(await field("gas_density_kg_m3").locator("..").textContent(),/Required/);assert.match(await field("density_kg_m3").locator("..").textContent(),/Optional/);
 // Engineering display units change view only unless explicitly edited. SI worker/export preserved.
 await importCase("TW",{...profiles.TW.reference,tip_force_n:-15});await calculate();const before=await exportCase();
 const toggle=label("Engineering display units (where supported)");await toggle.check();
 assert.equal(await field("young_pa").inputValue(),"200");assert.match(await field("young_pa").getAttribute("aria-label"),/GPa/);
 assert.equal(await field("length_m").inputValue(),"200");assert.match(await field("length_m").getAttribute("aria-label"),/mm/);
 const after=await exportCase();assert.equal(after.input_sha256,before.input_sha256);assert.deepEqual(after.inputs,before.inputs);assert.deepEqual(after.result,before.result);
 assert.match(await page.locator('[data-engineering-result="tip_deflection_m"]').textContent(),/-0\.0256727.*mm/);assert.match(await page.locator('[data-result="fundamental_hz"]').locator("..").textContent(),/Structural bending frequency/);
 assert.match(after.quantity_basis.fundamental_hz,/Structural/);await shot("03-engineering-display");
 await field("young_pa").fill("200.5");assert.equal(await field("young_pa").inputValue(),"200.5");await calculate();const edited=await exportCase();assert.equal(Number(edited.inputs.young_pa),200.5e9);assert.deepEqual(edited.result,JSON.parse(JSON.stringify(run("TW",edited.inputs)))); // JSON normalizes -0 to 0; all emitted scalars/series compared exactly.
 await toggle.uncheck();assert.equal(Number(await field("young_pa").inputValue()),200.5e9);assert.equal((await exportCase()).input_sha256,edited.input_sha256);
 await importCase("FIP",{...profiles.FIP.reference,length_m:2,end_correction_m:0});await calculate();const fip=await exportCase();assert.match(fip.quantity_basis.fundamental_hz,/Acoustic eigenfrequency/);assert.match(await page.locator('[data-result="fundamental_hz"]').locator("..").textContent(),/Acoustic eigenfrequency/);
 checks.push("canonical units and typed frequencies");
 // Real origin response via explicit no-store, query-bypassed SW request.
 await page.getByText("Offline access details",{exact:true}).click();await btn("Check origin reachability").click();await page.locator('[data-origin-state="responded"]').waitFor();
 await page.route("**/cfdei-offline-build.json?cfdei-origin-check=*",r=>r.abort());
 await btn("Check origin reachability").click();await page.locator('[data-origin-state="unreachable"]').waitFor();assert.equal(await page.locator("[data-offline-ready]").getAttribute("data-offline-ready"),"yes");await shot("04-cache-ready-origin-unavailable");await calculate();checks.push("origin probe independent of cache");
 // External evidence route discoverable without native enablement or backend.
 await btn("Results & exports").click();await btn("Review external job & evidence").click();await page.getByRole("list",{name:"External evidence workflow"}).waitFor();assert.equal(await label("Import raw history ZIP").isDisabled(),true);assert.equal(await label("Import external result ZIP").isDisabled(),true);assert.equal(await btn("Native case builder").count(),0);await shot("05-external-evidence-entry");checks.push("external evidence instructions and prerequisites");
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const proof={desktop:"1440x900",routing,invalid,checks,routeTestTabs:singleTabStress?1:3,downloadActivationVerified:true,engineeringUnits:true,canonicalDigestUnchanged:true,originReachabilityIndependent:true,typedFrequencies:true,apiOrExternalRequests:unexpected.length,pageErrors:errors.length};
 await writeFile(join(out,"r12-p1-browser.json"),JSON.stringify(proof,null,2));console.log(JSON.stringify(proof));
}finally{await ctx.close();await browser.close();}
