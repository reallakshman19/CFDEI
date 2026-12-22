import assert from "node:assert/strict";
import {readFile,readdir,mkdir} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {normalizeGraph} from "../src/engineering/uxml/model.ts";
import {addSupport} from "../src/engineering/uxml/edit.ts";
const upstream=process.env.CFDEI_UXML_SOURCE;assert.ok(upstream,"Pin UXML checkout");
const {toUxmlXml}=await import(pathToFileURL(path.join(upstream,"converters/uxml-cii/uxml-writer.js")));
const fixture=await readFile(path.join(upstream,"tests/fixtures/uxml-cii/WT01_C2.uxml"));
assert.equal(createHash("sha256").update(fixture).digest("hex"),"1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c");
const g=JSON.parse(await readFile(new URL("../tests/fixtures/uxml/synthetic-straight.json",import.meta.url),"utf8"));
g.anchors[1].point={x:13800,y:0,z:0};g.segments[0].length=14000;g.components[0].derived.engineeringGeometry={odMm:168.3,wallThicknessMm:7.11};g.components[0].derived.dimensions={odMm:168.3,wallThicknessMm:7.11,boreMm:154.08};
const source={fileName:"modal-synthetic-14m.uxml",sha256:"a".repeat(64),sizeBytes:0,profile:"UXML-TOPOLOGY-FULL",assumptions:[],unknownXml:[],synthetic:true};
let d=normalizeGraph(g,source,"modal-synthetic-14m");
for(const stationMm of [0,14000])d=addSupport(d,"P1:SEG",{kind:"GUIDE",stationMm,unilateral:false,gap:0});
const synthetic=Buffer.from(toUxmlXml(d.graph));
const root=new URL("http://127.0.0.1:4283/CFDEI/"),dist=new URL("../dist/",import.meta.url),files=new Set(["index.html","cfdei.webmanifest","pwa/icon-192.png","pwa/icon-512.png",...(await readdir(new URL("assets/",dist))).map(n=>"assets/"+n)]);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]}),blocked=[],errors=[];
const evidence=process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence";await mkdir(evidence,{recursive:true});
const near=(x,y,tol=1e-5)=>assert.ok(Math.abs(Number(x)-y)<=tol*Math.max(1,Math.abs(y)),`${x} != ${y}`);
async function setup(){
 const context=await browser.newContext({serviceWorkers:"block",viewport:{width:1440,height:900},acceptDownloads:true});
 await context.route("**/*",async route=>{
  const url=new URL(route.request().url()),rel=url.pathname.slice(root.pathname.length)||"index.html";
  if(url.origin===root.origin&&url.pathname.startsWith(root.pathname)&&files.has(rel))return route.fulfill({body:await readFile(new URL(rel,dist)),contentType:{html:"text/html",js:"application/javascript",css:"text/css",webmanifest:"application/manifest+json",png:"image/png"}[rel.split(".").at(-1)]});
  blocked.push(url.pathname);return route.abort();
 });
 const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(root.href);
 const btn=name=>page.getByRole("button",{name,exact:true}),label=name=>page.getByLabel(name,{exact:true}),field=k=>page.locator('[data-field="'+k+'"]');
 const modal=page.locator('details[aria-label="FIT pipe-span modal solver"]'),panel=page.getByRole("region",{name:"Geometry and Supports"});
 const upload=async(name,bytes)=>{await label("Import local UXML").setInputFiles({name,mimeType:"application/xml",buffer:bytes});await page.locator("[data-uxml-summary]").waitFor();};
 const applySpan=async()=>{await panel.getByRole("checkbox",{name:/explicitly adopt this length/}).check();await btn("Apply selected FIT span").click();};
 const openModal=async()=>{if(!(await modal.getAttribute("open")!==null))await modal.locator("summary").click();};
 const material=async(wet)=>{await label("Modal Young modulus Pa").fill("2e11");await label("Modal metal density kg/m3").fill("7850");await label("Modal mass basis").selectOption(wet?"filled":"dry");if(wet)await label("Modal fluid density kg/m3").fill("1000");};
 const review=async(i,source,condition,basis)=>{await btn("Add modal restraint").click();await label("Modal restraint "+i+" source").selectOption(source);await label("Modal restraint "+i+" condition").selectOption(condition);await label("Modal restraint "+i+" basis").fill(basis);};
 const engage=()=>modal.getByRole("checkbox",{name:/explicitly adopt these linear equivalent/}).check();
 const run=async()=>{const t=performance.now();await btn("Run pipe modal solver").click();await page.locator('[data-modal-status="completed"]').waitFor({timeout:20000});return performance.now()-t;};
 const calc=async()=>{await btn("Calculate locally").click();await page.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor();};
 const adopt=async()=>{await modal.getByRole("checkbox",{name:/Adopt .* Hz from this current/}).check();await btn("Apply frequency to FIT").click();await page.locator("[data-fit-model-frequency]").waitFor();};
 const download=async name=>{const p=page.waitForEvent("download");await btn(name).click();return readFile(await(await p).path());};
 return {page,context,btn,label,field,modal,panel,upload,applySpan,openModal,material,review,engage,run,calc,adopt,download};
}
try{
 const p=await setup(),{page,btn,label,field,modal}=p;
 await btn("Use editable example").click();await p.upload("modal-synthetic-14m.uxml",synthetic);await p.applySpan();
 await field("velocity_m_s").fill("2");assert.equal(await field("fn_hz").inputValue(),"");
 await p.calc();near(await page.locator('[data-result="governing_lof"]').textContent(),1.526116);assert.equal(await page.locator('[data-result="band"]').textContent(),"VERY_HIGH");
 await field("fn_hz").fill("4.2"); // retained measured input deliberately outside advanced gate
 await p.openModal();await p.material(true);await btn("Modal transverse +Z").click();
 await p.review(1,d.supports[0].id+"#0","pin","Synthetic guide equivalent to fixed translation in qualified transverse plane");
 await p.review(2,d.supports[1].id+"#0","pin","Synthetic guide equivalent to fixed translation in qualified transverse plane");
 await p.engage();await page.locator("[data-modal-validation]").filter({hasText:"out of the selected bending plane"}).waitFor();assert.ok(await btn("Run pipe modal solver").isDisabled());
 await btn("Modal transverse +Y").click();await p.engage();assert.ok(await btn("Run pipe modal solver").isEnabled());
 const run32Ms=await p.run(),receipt=JSON.parse(await p.download("Export modal receipt JSON"));
 near(receipt.solution.modeHz,1.791194);assert.equal(receipt.solution.mesh.length,3);assert.equal(receipt.scenario.restraintsSI[0].source,"UXML-review");assert.equal(receipt.scenario.restraintsSI[1].stationM,14);assert.ok(receipt.solution.residual<1e-6);
 assert.equal(await page.locator("[data-fit-model-frequency]").count(),0);assert.ok(await btn("Apply frequency to FIT").isDisabled());
 await p.adopt();assert.equal(await field("fn_hz").inputValue(),"4.2");assert.match(await page.locator('[data-effective-field="fn_hz"]').textContent(),/1\.791194/);await p.calc();near(await page.locator('[data-result="governing_lof"]').textContent(),.912227);assert.equal(await page.locator('[data-result="band"]').textContent(),"HIGH");
 const activeBytes=await p.download("Export JSON"),active=JSON.parse(activeBytes);assert.equal(active.inputs.fn_hz,"4.2");near(active.effective_inputs.fn_hz,1.791194);assert.equal(active.modal_evidence.application,"active");assert.equal(active.modal_evidence.receipt.runId,receipt.runId);assert.equal(active.result.values.governing_basis,"advanced");assert.ok(active.canonical_input.includes("modal_scenario"));
 const csv=(await p.download("Export CSV")).toString();assert.match(csv,/"effective_input","fn_hz"/);assert.match(csv,/"case","pipe_modal_evidence"/);
 await page.screenshot({path:evidence+"/p4-modal-fit-applied.png",fullPage:true});
 await btn("View local result").click();await page.locator("[data-results-modal-basis]").filter({hasText:"Explicitly applied to FIT"}).waitFor();await btn("Return to inputs").click();assert.equal(await page.locator("[data-fit-model-frequency]").count(),1);
 // Display-only projection changes preserve structural evidence and application.
 await btn("Plan").click();await btn("Isometric").click();assert.equal(await page.locator("[data-fit-model-frequency]").count(),1);
 await label("Input units").selectOption("US");assert.equal(await page.locator("[data-fit-model-frequency]").count(),1);await p.calc();near(await page.locator('[data-result="governing_lof"]').textContent(),.912227);await label("Input units").selectOption("SI");
 // A BC change immediately removes the effective model Hz and result.
 await label("Modal restraint 1 condition").selectOption("clamp");assert.equal(await page.locator("[data-fit-model-frequency]").count(),0);assert.equal(await field("fn_hz").inputValue(),"4.2");assert.equal(await page.locator("[data-result]").count(),0);
 await p.calc();near(await page.locator('[data-result="governing_lof"]').textContent(),1.526116);assert.equal(JSON.parse(await p.download("Export JSON")).effective_inputs,undefined);
 await label("Modal restraint 1 condition").selectOption("pin");await label("Modal mesh levels").selectOption("64");await p.engage();
 // Observe actual worker-start state and cancel synchronously on its first DOM
 // update, before the bounded 64-element work finishes. No fake worker or delay.
 const cancelMs=await page.evaluate(()=>new Promise((resolve,reject)=>{
  const status=document.querySelector("[data-modal-status]"),buttons=[...document.querySelectorAll("button")],run=buttons.find(x=>x.textContent==="Run pipe modal solver"),cancel=buttons.find(x=>x.textContent==="Cancel pipe modal worker");
  let t=0;const obs=new MutationObserver(()=>{
   if(status.dataset.modalStatus==="running"&&!t){t=performance.now();cancel.click();}
   if(status.dataset.modalStatus==="cancelled"&&t){obs.disconnect();clearTimeout(timer);resolve(performance.now()-t);}
   if(status.dataset.modalStatus==="completed"&&!t){obs.disconnect();clearTimeout(timer);reject(Error("Worker completed before cancellation observation"));}
  });obs.observe(status,{attributes:true,childList:true,subtree:true,characterData:true});const timer=setTimeout(()=>{obs.disconnect();reject(Error("No cancellation feedback"));},10000);run.click();
 }));
 await page.locator('[data-modal-status="cancelled"]').waitFor();assert.ok(cancelMs<250,`Cancellation feedback ${cancelMs} ms`);assert.equal(await label("Modal Young modulus Pa").inputValue(),"2e11");
 await page.waitForTimeout(350);assert.equal(await page.locator("[data-modal-hz]").count(),0);assert.equal(JSON.parse(await p.download("Export modal receipt JSON")).status,"cancelled");
 await label("Modal mesh levels").selectOption("32");await p.engage();await p.run();await p.adopt();
 // UXML support edit invalidates both selected scalar binding and modal evidence.
 await label("Geometry element").selectOption(d.supports[0].componentId);
 await page.getByText("Override physical gap / stiffness in this draft",{exact:true}).click();await label("Draft support gap mm").fill("1");await page.getByRole("checkbox",{name:/Explicitly replace this row/}).check();await btn("Preview support quantity override").click();await btn("Apply geometry change").click();
 await page.locator('[data-geometry-binding="stale"]').waitFor();assert.equal(await page.locator("[data-fit-model-frequency]").count(),0);assert.ok(await btn("Calculate locally").isDisabled());assert.equal(await field("fn_hz").inputValue(),"4.2");
 // Import a prior valid case: recorded model frequency is not silently restored
 // as an active frequency. Editable modal form remains, measured input remains.
 await label("Import any local case JSON").setInputFiles({name:"modal-case.json",mimeType:"application/json",buffer:activeBytes});
 assert.equal(await field("fn_hz").inputValue(),"4.2");assert.equal(await page.locator("[data-fit-model-frequency]").count(),0);await p.openModal();assert.equal(await label("Modal Young modulus Pa").inputValue(),"2e11");assert.ok(!(await modal.getByRole("checkbox",{name:/explicitly adopt these linear equivalent/}).isChecked()));
 await p.context.close();
 // Real fixture: explicit reviewed anchor at a vertical straight span endpoint.
 // This is a hypothetical boundary scenario, NOT an analysis of the whole plant.
 const q=await setup();await q.btn("Use editable example").click();await q.upload("WT01_C2.uxml",fixture);
 // Exact real secondary row survives browser parsing and remains independently selectable.
 await q.applySpan();await q.openModal();await q.page.locator("[data-modal-short-span]").filter({hasText:/L\/OD = 3\.42|L\/OD = 3\.43/}).waitFor();
 assert.match(await q.page.locator("[data-modal-short-span]").textContent(),/may overpredict/);
 await q.label("Geometry element").selectOption("route:dbaa1d83-fa91-4858-a08c-e75611a8cf2d:seg:f56939da-ec0f-4db7-a6e6-29f9dc8f78a0");await q.applySpan();await q.openModal();
 await q.btn("Add modal restraint").click();const source=q.label("Modal restraint 1 source");assert.equal(await source.locator('option[value="S-05:SUPPORT#0"]').count(),1);assert.equal(await source.locator('option[value="S-05:SUPPORT#1"]').count(),1);
 await source.selectOption("S-05:SUPPORT#0");assert.match(await q.page.locator("[data-modal-source-gap]").textContent(),/null/);
 await source.selectOption("S-05:SUPPORT#1");assert.match(await q.page.locator("[data-modal-source-gap]").textContent(),/3 mm/);assert.equal(await q.page.locator("[data-modal-source-gap]").getAttribute("data-modal-source-gap"),"value");assert.ok(await q.btn("Run pipe modal solver").isDisabled());
 await q.page.screenshot({path:evidence+"/r2-real-secondary-restraint.png",fullPage:true});await q.btn("Remove restraint 1").click();

 await q.label("Geometry element").selectOption("route:0811cb79-bca8-44fb-979d-3164df78e379:seg:087c782b-63b7-4fe5-a848-ae11b414dc2b");await q.applySpan();await q.openModal();await q.material(false);await q.btn("Modal transverse +X").click();
 await q.review(1,"N3:SUPPORT#0","clamp","Hypothetical isolated-span cantilever; explicitly adopt fully clamped anchor, other end free; not a plant restraint assessment");await q.engage();await q.run();
 const real=JSON.parse(await q.download("Export modal receipt JSON")),s=real.scenario,D=s.sectionSI.odM,di=D-2*s.sectionSI.wallM,I=Math.PI*(D**4-di**4)/64,A=Math.PI*(D*D-di*di)/4,oracle=1.875104068711961**2/(2*Math.PI*s.span.lengthM**2)*Math.sqrt(s.materialSI.youngPa*I/(s.materialSI.metalDensityKgM3*A));
 near(real.solution.modeHz,oracle,.001);assert.equal(s.restraintsSI[0].sourceReview.supportId,"N3:SUPPORT");assert.equal(s.restraintsSI[0].stationM,2.5);assert.equal(await q.page.locator("[data-fit-model-frequency]").count(),0);
 await q.page.screenshot({path:evidence+"/p4-real-uxml-modal.png",fullPage:true});await q.context.close();
 const m=await setup();await m.btn("Use editable example").click();await m.field("od_m").fill(".1");await m.field("wall_m").fill(".005");await m.field("span_m").fill("4");await m.openModal();
 await m.btn("Manual pipe tangent +X").click();await m.btn("Modal transverse +Y").click();await m.material(false);await m.btn("Draft pinned–pinned endpoints").click();
 await m.label("Modal restraint 1 basis").fill("Independent analytical left pin");await m.label("Modal restraint 2 basis").fill("Independent analytical right pin");await m.engage();await m.run();
 const manual=JSON.parse(await m.download("Export modal receipt JSON"));near(manual.solution.modeHz,16.6671,.001);assert.ok(manual.scenario.restraintsSI.every(r=>r.source==="manual"));await m.adopt();await m.calc();await m.btn("Save case").click();await m.page.locator("[data-local-status]").filter({hasText:"saved on this device"}).waitFor();
 await m.page.reload();assert.equal(await m.page.locator("[data-fit-model-frequency]").count(),0);assert.equal(await m.page.locator("[data-result]").count(),0);assert.equal(await m.field("fn_hz").inputValue(),"2");await m.openModal();assert.equal(await m.label("Modal Young modulus Pa").inputValue(),"2e11");assert.ok(!(await m.modal.getByRole("checkbox",{name:/explicitly adopt these linear equivalent/}).isChecked()));await m.context.close();
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({desktop:"1440x900",syntheticHz:receipt.solution.modeHz,standardLOF:1.526116,advancedLOF:active.result.values.governing_lof,run32WallMs:run32Ms,workerSolveMs:receipt.solveMs,cancelFeedbackMs:cancelMs,realUxmlHypotheticalHz:real.solution.modeHz,realOracleHz:oracle,manualDryHz:manual.solution.modeHz,sourceReview:true,realSecondaryRowGapMm:3,shortSpanWarningBeforeSolve:true,unitInvariant:true,staleRemoval:true,manualFrequencyRetained:true,importNotAdopted:true,reloadRequiresRerun:true,apiRequests:0}));
}finally{await browser.close();}
