import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
const out=process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence";
await fs.mkdir(out,{recursive:true});
const base=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/";
const params={headless:true};if(process.env.CHROMIUM_EXECUTABLE){params.executablePath=process.env.CHROMIUM_EXECUTABLE;params.args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"];}
const browser=await chromium.launch(params);
const results=[];
const measures=[
 ["FIT","standard_lof",1.05,1e-7],
 ["FIP_EI","lof",.29,1e-10],
 ["FIP","fundamental_hz",85,1e-8],
 ["TW_EI","mounted_frequency_hz",209.12903932615677,1e-7],
 ["TW","fundamental_hz",369.795687742,1e-5],
 ["FLOW2D","mean_axial_velocity_m_s",.0833333333333333,.02],
 ["ACOUSTIC2D","fundamental_hz",85,.002]
];
async function calculate(page,key,expected,tol) {
 await page.getByRole("button",{name:"Calculate locally",exact:true}).click();
 await page.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor({timeout:60000});
 const v=Number(await page.locator(`[data-result="${key}"]`).textContent());
 assert.ok(Math.abs(v-expected)<=tol*Math.max(1e-12,Math.abs(expected)),`${key}: ${v} vs ${expected}`);
 return v;
}
for(const width of (process.env.CFDEI_DESKTOP_ONLY==="1"?[1440]:[1440,390])){
 const context=await browser.newContext({serviceWorkers:"block",viewport:{width,height:width===390?844:1000},acceptDownloads:true});
 const page=await context.newPage();const errors=[],requests=[];
 page.on("pageerror",e=>errors.push(String(e)));
 page.on("request",r=>requests.push(r.url()));
 await page.goto(base,{waitUntil:"networkidle"});await page.getByRole("button",{name:"Work on a case",exact:true}).click();await page.getByRole("tab",{name:"Advanced Diagnostics",exact:true}).click();
 const select=page.getByLabel("Local method",{exact:true});
 for(const [method,key,expected,tol] of measures){
  const started=performance.now();
  try{
   await select.selectOption(method);await page.getByRole("button",{name:"Use editable example",exact:true}).click();
   const actual=await calculate(page,key,expected,tol);
   const layout=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));
   assert.ok(layout.document<=layout.viewport+1,JSON.stringify(layout));
   const shot=path.join(out,`${width}-${method}.png`);await page.screenshot({path:shot,fullPage:true});
   results.push({width,method,key,expected,actual,relativeError:Math.abs(actual-expected)/Math.abs(expected),wall_ms:performance.now()-started,layout,status:"PASS",screenshot:shot});
  }catch(e){results.push({width,method,status:"FAIL",error:String(e)});await page.screenshot({path:path.join(out,`${width}-${method}-fail.png`),fullPage:true});}
 }
 // Actual worker request and DOM result, no network response substitution.
 try{
  await select.selectOption("FIT");await page.getByRole("button",{name:"Use editable example",exact:true}).click();
  await calculate(page,"standard_lof",1.05,1e-7);
  const dl=page.waitForEvent("download");await page.getByRole("button",{name:"Export JSON",exact:true}).click();
  const file=await dl;const target=path.join(out,`${width}-case.json`);await file.saveAs(target);
  const exported=JSON.parse(await fs.readFile(target,"utf-8"));assert.equal(exported.method,"FIT");assert.ok(exported.input_sha256?.length===64);
  await page.locator('[data-field="velocity_m_s"]').fill("0");assert.equal(await page.locator("[data-result=standard_lof]").count(),0);
  await calculate(page,"standard_lof",0,1e-8);
  await page.getByLabel("Import any local case JSON",{exact:true}).setInputFiles(target);
  await page.getByRole("tab",{name:"FIT",exact:true,selected:true}).waitFor();
  await calculate(page,"standard_lof",1.05,1e-7);
  await page.getByRole("button",{name:"Save case",exact:true}).click();
  await page.reload({waitUntil:"networkidle"});await page.getByRole("button",{name:"Work on a case",exact:true}).click();await page.getByRole("tab",{name:"FIT",exact:true,selected:true}).waitFor();
  await page.getByRole("button",{name:"Restore saved case",exact:true}).click();
  await calculate(page,"standard_lof",1.05,1e-7);
  await context.setOffline(true);await page.locator('[data-field="velocity_m_s"]').fill("0");await calculate(page,"standard_lof",0,1e-8);
  await context.setOffline(false);
  await page.locator('[data-field="wall_m"]').fill("1");await page.getByRole("button",{name:"Calculate locally",exact:true}).click();
  await page.locator("[data-local-status]").filter({hasText:"Review input"}).waitFor();
  assert.ok(await page.getByRole("button",{name:"Export CSV",exact:true}).isDisabled());
  const fail=page.waitForEvent("download");await page.getByRole("button",{name:"Export draft/error CSV",exact:true}).click();const invalidPath=path.join(out,`${width}-invalid.csv`);await (await fail).saveAs(invalidPath);
  const invalidCsv=await fs.readFile(invalidPath,"utf8");assert.match(invalidCsv,/"error",""/);assert.doesNotMatch(invalidCsv,/^"result",/m);assert.match(invalidCsv,/SCREENING_OR_BOUNDED_DIAGNOSTIC_ONLY/);
  await page.getByRole("tab",{name:"Advanced Diagnostics",exact:true}).click();
  await select.selectOption("FLOW2D");await page.getByRole("button",{name:"Use editable example",exact:true}).click();
  await page.locator('[data-field="steps"]').fill("20000");
  await page.getByRole("button",{name:"Calculate locally",exact:true}).click();await page.getByRole("button",{name:"Cancel worker",exact:true}).click();
  await page.locator("[data-local-status]").filter({hasText:"Cancelled"}).waitFor();
  await page.getByRole("button",{name:"Use editable example",exact:true}).click();
  await calculate(page,"mean_axial_velocity_m_s",.0833333333333333,.02);
  const mesh=page.waitForEvent("download");await page.getByRole("button",{name:"Export mesh CSV",exact:true}).click();
  await (await mesh).saveAs(path.join(out,`${width}-mesh.csv`));const rows=(await fs.readFile(path.join(out,`${width}-mesh.csv`),"utf8")).trim().split("\n");assert.equal(rows.length,97);
  results.push({width,method:"interop-offline-cancel",status:"PASS",checks:["JSON SHA256","stale invalidation","import recomputation","save/reload","offline worker","invalid export","cancel/restart","mesh CSV 96 cells"]});
 }catch(e){results.push({width,method:"interop-offline-cancel",status:"FAIL",error:String(e)});await page.screenshot({path:path.join(out,`${width}-interop-fail.png`),fullPage:true});}
 // Actual worker performance samples on 5k / 20k / 50k approximate MAC DOFs.
 for(const n of [41,82,130]) for(let repeat=1;repeat<=3;repeat++){
  try{
   await select.selectOption("FLOW2D");await page.getByRole("button",{name:"Use editable example",exact:true}).click();
   for(const [key,value] of Object.entries({nx:n,ny:n,dt_s:.00005,steps:20}))await page.locator(`[data-field="${key}"]`).fill(String(value));
   const t=performance.now();
   await page.getByRole("button",{name:"Calculate locally",exact:true}).click();
   await page.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor({timeout:60000});
   const div=Number(await page.locator("[data-result=max_divergence_s_inv]").textContent()),speed=Number(await page.locator("[data-result=mean_axial_velocity_m_s]").textContent());
   assert.ok(div<1e-8&&speed>0&&speed<.000101);
   const memory=await page.evaluate(()=>performance.memory?.usedJSHeapSize??null);
   results.push({width,method:"FLOW2D-performance",n,repeat,dofs:3*n*n-n-1,steps:20,actual_velocity_m_s:speed,max_divergence_s_inv:div,wall_ms:performance.now()-t,document_heap_bytes:memory,status:"PASS"});
  }catch(e){results.push({width,method:"FLOW2D-performance",n,repeat,status:"FAIL",error:String(e)});}
 }
 results.push({width,method:"network",status:requests.every(x=>x.startsWith(new URL(base).origin)||x.startsWith("blob:")||x.startsWith("data:"))&& !errors.length?"PASS":"FAIL",errors,requests:[...new Set(requests)]});
 await context.close();
}
await browser.close();
await fs.writeFile(path.join(out,"browser-results.json"),JSON.stringify(results,null,2));
console.log(JSON.stringify({total:results.length,passed:results.filter(x=>x.status==="PASS").length,failed:results.filter(x=>x.status==="FAIL")},null,2));
if(results.some(r=>r.status==="FAIL"))process.exitCode=1;
