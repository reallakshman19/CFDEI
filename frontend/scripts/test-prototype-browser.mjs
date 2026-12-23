// Integrated desktop operator-equivalent replay, not a human usability study.
// Uses the production Pages assets, no connected API or fake numerical worker.
import assert from "node:assert/strict";
import {readFile,readdir,mkdir,writeFile} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {normalizeGraph} from "../src/engineering/uxml/model.ts";
import {addSupport} from "../src/engineering/uxml/edit.ts";
import {nativePreflight} from "../src/engineering/nativePreflight.ts";
const upstream=process.env.CFDEI_UXML_SOURCE;assert.ok(upstream,"Pin 3D_Converters checkout");
const {toUxmlXml}=await import(pathToFileURL(path.join(upstream,"converters/uxml-cii/uxml-writer.js")));
const original=await readFile(path.join(upstream,"tests/fixtures/uxml-cii/WT01_C2.uxml"));
const digest=b=>createHash("sha256").update(b).digest("hex");
assert.equal(digest(original),"1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c");
const raw=JSON.parse(await readFile(new URL("../tests/fixtures/uxml/synthetic-straight.json",import.meta.url),"utf8"));raw.anchors[1].point={x:13800,y:0,z:0};raw.segments[0].length=14000;raw.components[0].derived.engineeringGeometry={odMm:168.3,wallThicknessMm:7.11};raw.components[0].derived.dimensions={odMm:168.3,wallThicknessMm:7.11,boreMm:154.08};
const source={fileName:"pilot-synthetic-14m.uxml",sha256:"a".repeat(64),sizeBytes:0,profile:"UXML-TOPOLOGY-FULL",assumptions:[],unknownXml:[],synthetic:true};
let draft=normalizeGraph(raw,source,"pilot-synthetic-14m");
for(const stationMm of [0,14000])draft=addSupport(draft,"P1:SEG",{kind:"GUIDE",stationMm,unilateral:false,gap:0});
const synthetic=Buffer.from(toUxmlXml(draft.graph));
const root=new URL("http://127.0.0.1:4284/CFDEI/"),dist=new URL("../dist/",import.meta.url),files=new Set(["index.html","cfdei.webmanifest","pwa/icon-192.png","pwa/icon-512.png",...(await readdir(new URL("assets/",dist))).map(n=>"assets/"+n)]);
const out=path.join(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","p5-pilot");await mkdir(out,{recursive:true});
await writeFile(path.join(out,"pilot-synthetic-14m.uxml"),synthetic);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
const context=await browser.newContext({serviceWorkers:"block",viewport:{width:1440,height:900},acceptDownloads:true});
const page=await context.newPage(),errors=[],blocked=[],steps=[],exports=[],benchmarks=[],nativeDrafts=[];
page.on("pageerror",e=>errors.push(e.message));
const near=(actual,expected,tol=1e-7)=>assert.ok(Math.abs(Number(actual)-expected)<=tol*Math.max(Math.abs(expected),1e-12),`${actual} != ${expected}`);
const btn=name=>page.getByRole("button",{name,exact:true}),tab=name=>page.getByRole("tab",{name,exact:true}),label=name=>page.getByLabel(name,{exact:true}),field=key=>page.locator('[data-field="'+key+'"]'),status=page.locator("[data-local-status]"),result=key=>page.locator('[data-result="'+key+'"]'),modal=page.locator('details[aria-label="FIT pipe-span modal solver"]'),geometry=page.getByRole("region",{name:"Geometry and Supports"}),shared=page.locator('details[aria-label="Shared support geometry reference"]');
const note=async(name,fn)=>{const start=performance.now(),info=await fn();steps.push({name,elapsedMs:Math.round(performance.now()-start),...info});console.log(name,info??"PASS");};
const shot=async name=>{await page.screenshot({path:path.join(out,name+".png"),fullPage:true});return name+".png";};
const choose=async name=>{await tab(name).click();assert.equal(await tab(name).getAttribute("aria-selected"),"true");};
const calc=async()=>{await btn("Calculate locally").click();await status.filter({hasText:"Calculated"}).waitFor();};
const save=async()=>{await btn("Save case").click();if(await btn("Replace previous case").isVisible())await btn("Replace previous case").click();await status.filter({hasText:"saved on this device"}).waitFor();};
const file=async(name,buttonName)=>{const pending=page.waitForEvent("download");await btn(buttonName).click();const bytes=await readFile(await(await pending).path());await writeFile(path.join(out,name),bytes);exports.push({name,bytes:bytes.length,sha256:digest(bytes)});return bytes;};
const json=async(name,buttonName="Export JSON")=>JSON.parse(await file(name,buttonName));
const upload=async(name,bytes)=>{await label("Import local UXML").setInputFiles({name,mimeType:"application/xml",buffer:bytes});await page.locator("[data-uxml-summary]").filter({hasText:name}).waitFor();};
const applySpan=async()=>{await geometry.getByRole("checkbox",{name:/explicitly adopt this length/}).check();await btn("Apply selected FIT span").click();await page.locator('[data-geometry-binding="current"]').waitFor();};
const openShared=async()=>{if(await shared.getAttribute("open")===null)await shared.locator(":scope > summary").click();};
const roundTrip=async(name,key,expected,edited,expectedValue)=>{
 await save();await btn("View local result").click();const local=page.getByRole("region",{name:"Local result"});await local.getByText(/Current calculation/).waitFor();
 const bytes=await file(name+".json","Export local case JSON"),j=JSON.parse(bytes);assert.equal(j.inputs[key],edited);near(j.result.values[expected],expectedValue,1e-6);
 const csv=await file(name+".csv","Export local result CSV");assert.match(csv.toString(),new RegExp(expected));
 await btn("Return to inputs").click();await field(key).fill("");assert.equal(await page.locator("[data-result]").count(),0);
 await btn("Restore saved case").click();assert.equal(await field(key).inputValue(),edited);
 await label("Import any local case JSON").setInputFiles({name:name+".json",mimeType:"application/json",buffer:bytes});await status.filter({hasText:"Inputs loaded; recompute to verify"}).waitFor();assert.equal(await page.locator("[data-result]").count(),0);
 await calc();near(await result(expected).textContent(),expectedValue,1e-6);
 return j;
};
async function benchmark(family,id,key,expected){
 await choose(family);await btn("Open a benchmark").click();assert.equal(await label("Local benchmark").evaluate(x=>x===document.activeElement),true);
 await label("Local benchmark").selectOption(id);await btn("Load benchmark").click();await calc();
 const comparison=page.getByRole("table",{name:"Benchmark comparison"});assert.match(await comparison.textContent(),/Match/);assert.ok(await comparison.locator('[data-reference-match="Pass"]').count());assert.doesNotMatch(await comparison.textContent(),/Outside tolerance|Unavailable|Different/);
 const j=await json("benchmark-"+family.replace("/","_")+".json");assert.equal(j.benchmark.id,id);
 if(expected!==undefined){if(typeof expected==="number")near(j.result.values[key],expected);else assert.equal(j.result.values[key],expected);}
 benchmarks.push({family,id,key,observed:j.result.values[key],comparisons:j.benchmark.comparisons});return j;
}
try{
 await context.route("**/*",async route=>{
  const url=new URL(route.request().url()),rel=url.pathname.slice(root.pathname.length)||"index.html";
  if(url.origin===root.origin&&url.pathname.startsWith(root.pathname)&&files.has(rel))return route.fulfill({body:await readFile(new URL(rel,dist)),contentType:{html:"text/html",js:"application/javascript",css:"text/css",webmanifest:"application/manifest+json",png:"image/png"}[rel.split(".").at(-1)]});
  blocked.push(url.pathname);return route.abort();
 });
 await note("01 Desktop case entry and reference FIT benchmark",async()=>{
  await page.goto(root.href);assert.equal(await btn("Work on a case").getAttribute("aria-current"),"page");assert.equal(await tab("FIT").getAttribute("aria-selected"),"true");
  const actions=await Promise.all([btn("Open a benchmark").boundingBox(),btn("Start a case").boundingBox(),label("Import any local case JSON").boundingBox()]);assert.ok(actions.every(a=>a&&a.y<500));
  await page.screenshot({path:path.join(out,"01-entry.png"),fullPage:false});
  await benchmark("FIT","EI08-FIT-SUPPORT-L1","support","stiff");
  return {firstActionY:actions.map(x=>x.y),screenshot:"01-entry.png"};
 });
 await note("02 Actual UXML FIT screening, save, source custody and failure replay",async()=>{
  await btn("Start a case").click();await label("Local method").selectOption("FIT");await btn("Use editable example").click();await field("velocity_m_s").fill("5");
  await upload("WT01_C2.uxml",original);const counts=await page.locator("[data-uxml-summary]").textContent();assert.match(counts,/36 components · 69 anchors · 55 ports · 32 segments · 11 supports/);
  assert.equal(await page.locator("[data-support-row-id]").count(),12);await btn("Plan").click();await btn("Elevation").click();await btn("Isometric").click();await applySpan();
  assert.equal(await field("fn_hz").inputValue(),"");await calc();near(await result("governing_lof").textContent(),.6514906781241058,1e-6);assert.equal(await result("support").textContent(),"stiff");
  await btn("Save geometry draft").click();await page.locator("[data-uxml-status]").filter({hasText:"saved on this browser"}).waitFor();await save();
  const real=await json("fit-real-uxml-screening.json");await file("fit-real-uxml-screening.csv","Export CSV");assert.equal(real.geometry_binding.span.sourceSha256,digest(original));near(real.geometry_binding.span.spanMm,750.8);
  const d=page.waitForEvent("download");await btn("Download original UXML").click();assert.deepEqual(await readFile(await(await d).path()),original);
  const screenshot=await shot("02-fit-real");
  await field("density_kg_m3").fill("");await btn("Calculate locally").click();await field("density_kg_m3").locator("..").getByRole("alert").waitFor();assert.equal(await page.locator("[data-result]").count(),0);
  const failure=await json("failure-fit-missing-density.json");assert.equal(failure.result,null);assert.match(failure.error,/density_kg_m3/);await shot("03-fit-visible-failure");
  await btn("Restore saved case").click();await calc();near(await result("governing_lof").textContent(),.6514906781241058,1e-6);
  return {fixtureSha256:digest(original),counts,expectedLOF:.6514906781241058,observedLOF:real.result.values.governing_lof,failure:failure.error,screenshot};
 });
 await note("03 FIP benchmark and edited acoustic model; shared support reference",async()=>{
  await benchmark("FIP","FIP-record-4","lof",1);await btn("Start a case").click();await label("Local method").selectOption("FIP");await btn("Use editable example").click();await field("length_m").fill("2");await field("sound_m_s").fill("340");
  await openShared();await shared.locator("[data-shared-geometry-revision]").filter({hasText:"WT01_C2.uxml"}).waitFor();assert.equal(await shared.locator("[data-support-id]").count(),11);
  assert.equal(await btn("Run pipe modal solver").count(),0);await calc();near(await result("fundamental_hz").textContent(),42.5);
  const j=await roundTrip("fip-edited-acoustic","length_m","fundamental_hz","2",42.5);
  await openShared();return {expectedHz:340/(4*2),observedHz:j.result.values.fundamental_hz,screeningLOF:1,screenshot:await shot("04-fip-acoustic")};
 });
 await note("04 Thermowell benchmark and edited beam; independent mounting and mass",async()=>{
  await benchmark("TW","TW-TT-001","lof",.29);await btn("Start a case").click();await label("Local method").selectOption("TW");await btn("Use editable example").click();await field("tip_force_n").fill("-15");await openShared();assert.equal(await shared.locator("[data-support-id]").count(),11);await calc();
  const I=Math.PI*(.02**4-.006**4)/64,A=Math.PI*(.02**2-.006**2)/4,L=.2,E=2e11,rho=7800,beta=1.875104068711961,expected=-15*L**3/(3*E*I),hz=beta**2/(2*Math.PI*L*L)*Math.sqrt(E*I/(rho*A));
  near(await result("tip_deflection_m").textContent(),expected,1e-6);near(await result("fundamental_hz").textContent(),hz,.001);
  const j=await roundTrip("tw-edited-beam","tip_force_n","tip_deflection_m","-15",expected);
  await openShared();return {expectedDeflectionM:expected,observedDeflectionM:j.result.values.tip_deflection_m,expectedHz:hz,observedHz:j.result.values.fundamental_hz,screenshot:await shot("05-tw-beam")};
 });
 await note("05 Other four mechanism reference benchmarks",async()=>{
  await benchmark("AIV","EI08-AIV-D2-RELIEF","source_pwl_db");await benchmark("TRANS","EI08-TRANS-D4","joukowsky_dp_pa");await benchmark("CAV/FLASH","EI08-CAV-FLASH-1","lof",.7);await benchmark("SBC","EI08-SBC-D5","lof",.66);
  assert.equal(benchmarks.length,7);return {benchmarkCount:benchmarks.length};
 });
 await note("06 Synthetic FIT first mode, failed plane, explicit adoption and reproducible exports",async()=>{
  await choose("FIT");await btn("Start a case").click();await label("Local method").selectOption("FIT");await btn("Use editable example").click();await upload("pilot-synthetic-14m.uxml",synthetic);await applySpan();await field("velocity_m_s").fill("2");await calc();
  near(await result("governing_lof").textContent(),1.5261162917617273,1e-6);assert.equal(await result("band").textContent(),"VERY_HIGH");
  await modal.locator("summary").click();await btn("Modal transverse +Z").click();await label("Modal Young modulus Pa").fill("2e11");await label("Modal metal density kg/m3").fill("7850");await label("Modal mass basis").selectOption("filled");await label("Modal fluid density kg/m3").fill("1000");
  for(let i=0;i<2;i++){await btn("Add modal restraint").click();await label("Modal restraint "+(i+1)+" source").selectOption(draft.supports[i].id+"#0");await label("Modal restraint "+(i+1)+" condition").selectOption("pin");await label("Modal restraint "+(i+1)+" basis").fill("Synthetic explicitly bilateral guide restraint for analytic pinned span, not plant assessment");}
  const engagement=()=>modal.getByRole("checkbox",{name:/explicitly adopt these linear equivalent/}).check();await engagement();await page.locator("[data-modal-validation]").filter({hasText:"out of the selected bending plane"}).waitFor();assert.ok(await btn("Run pipe modal solver").isDisabled());
  const failed=await json("failure-modal-out-of-plane.json");assert.ok(!failed.effective_inputs&&failed.modal_form.plane[2]==="1");await shot("06-modal-invalid-plane");
  await btn("Modal transverse +Y").click();await label("Modal mesh levels").selectOption("64");await engagement();
  // Observe a real running Worker and cancel at its first running state.
  const cancelMs=await page.evaluate(()=>new Promise((resolve,reject)=>{
   const status=document.querySelector("[data-modal-status]"),buttons=[...document.querySelectorAll("button")],run=buttons.find(x=>x.textContent==="Run pipe modal solver"),cancel=buttons.find(x=>x.textContent==="Cancel pipe modal worker");
   let t=0;const obs=new MutationObserver(()=>{
    if(status.dataset.modalStatus==="running"&&!t){t=performance.now();cancel.click();}
    if(status.dataset.modalStatus==="cancelled"&&t){obs.disconnect();clearTimeout(timer);resolve(performance.now()-t);}
    if(status.dataset.modalStatus==="completed"&&!t){obs.disconnect();clearTimeout(timer);reject(Error("Worker finished before cancellation observation"));}
   });obs.observe(status,{attributes:true,childList:true,subtree:true,characterData:true});const timer=setTimeout(()=>{obs.disconnect();reject(Error("No cancellation feedback"));},10000);run.click();
  }));
  assert.ok(cancelMs<250);assert.equal(await label("Modal Young modulus Pa").inputValue(),"2e11");await page.waitForTimeout(350);assert.equal(await page.locator("[data-modal-hz]").count(),0);
  const cancelled=JSON.parse(await file("fit-synthetic-modal-cancelled.json","Export modal receipt JSON"));assert.equal(cancelled.status,"cancelled");
  await label("Modal mesh levels").selectOption("32");await engagement();let start=performance.now();await btn("Run pipe modal solver").click();await page.locator('[data-modal-status="completed"]').waitFor();const wallMs=performance.now()-start;
  const receipt=JSON.parse(await file("fit-synthetic-modal-receipt.json","Export modal receipt JSON"));near(receipt.solution.modeHz,1.7911940131785489,1e-6);
  const standard=await json("fit-synthetic-before-apply.json");assert.equal(standard.result.values.band,"VERY_HIGH");assert.equal(standard.modal_evidence.application,"not-applied");
  await modal.getByRole("checkbox",{name:/Adopt .* Hz from this current/}).check();await btn("Apply frequency to FIT").click();await calc();near(await result("governing_lof").textContent(),.9122270737851328,1e-6);assert.equal(await result("band").textContent(),"HIGH");
  await btn("Save geometry draft").click();await page.locator("[data-uxml-status]").filter({hasText:"saved on this browser"}).waitFor();await save();
  const active=await json("fit-synthetic-modal-applied.json");await file("fit-synthetic-modal-applied.csv","Export CSV");assert.equal(active.modal_evidence.application,"active");assert.equal(active.effective_inputs.fn_hz,receipt.solution.modeHz);assert.equal(active.modal_evidence.receipt.runId,receipt.runId);
  await btn("View local result").click();await page.locator("[data-results-modal-basis]").filter({hasText:"Explicitly applied to FIT"}).waitFor();await btn("Return to inputs").click();
  return {expectedHz:1.7911940131785489,observedHz:receipt.solution.modeHz,standardLOF:standard.result.values.governing_lof,appliedLOF:active.result.values.governing_lof,wallMs,solverMs:receipt.solveMs,cancelFeedbackMs:cancelMs,screenshot:await shot("07-modal-applied")};
 });
 await note("07 Cross-mechanism observation; no frequency transfer or solver changes",async()=>{
  const results={};
  for(const [id,key,expected] of [["FIP","fundamental_hz",42.5],["TW","tip_force_n",-15]]){
   await choose(id);await openShared();await shared.locator('[data-fit-modal-observation="geometry-matched-history"]').waitFor();assert.match(await shared.locator("[data-fit-modal-observation]").textContent(),/1\.791194 Hz/);
   assert.match(await shared.locator("[data-fit-modal-observation]").textContent(),id==="FIP"?/not an acoustic resonance/:/not the thermowell/);
   assert.equal(await btn("Apply frequency to FIT").count(),0);assert.equal(await page.locator("[data-fit-model-frequency]").count(),0);
   await calc();if(id==="FIP")near(await result(key).textContent(),expected);else assert.equal(Number(await field(key).inputValue()),expected);
   const j=await json("observation-"+id+"-unchanged.json");assert.equal(j.effective_inputs,undefined);assert.equal(j.modal_evidence,undefined);results[id]={frequency:j.result.values.fundamental_hz,source:j.input_origin};
  }
  return {observationOnly:true,results,screenshot:await shot("08-separate-frequencies")};
 });
 await note("08 All local destinations and bounded diagnostic prototypes",async()=>{
  const views=["FIT","FIP","TW","AIV","TRANS","CAV/FLASH","SBC","MECH","REC","RS","Advanced Diagnostics"];
  for(const name of views){
   await choose(name);if(name==="FIT"){assert.equal(await page.locator("[data-fit-model-frequency]").count(),0);assert.equal(await page.locator("[data-result]").count(),0);assert.match(await status.textContent(),/fresh modal run/);}if(["MECH","REC","RS"].includes(name)){assert.match(await page.getByRole("tabpanel").textContent(),/Bounded diagnostic prototype/);assert.equal(await btn("Calculate locally").count(),1);}
   else{assert.ok(await label("Local method").isVisible());if(name==="Advanced Diagnostics"){for(const m of ["FLOW2D","DFG2D","ACOUSTIC2D"])assert.equal(await label("Local method").locator('option[value="'+m+'"]').count(),1);}}
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
  }
  return {views:views.length,diagnosticPrototypes:3,advancedDiagnostics:3};
 });
 await note("09 Screening register and all ten screening views",async()=>{
  await btn("Screening Register").click();await btn("Run local reference batch").click();await page.locator("[data-batch-status]").filter({hasText:"Reference batch complete"}).waitFor();const summary=await page.locator("[data-screen-summary]").textContent();assert.match(summary,/Assessed: \d+.*Unassessed/);
  await page.getByText("Screening methods and reference views",{exact:true}).click();const names=["FIT","FIP","TW","AIV","TRANS","CAV/FLASH","SBC","MECH","REC","RS"];
  const nav=page.getByRole("tablist",{name:"Screening mechanisms"});await nav.getByRole("tab",{name:"FIT",exact:true}).waitFor();assert.equal(await nav.getByRole("tab").count(),10);
  for(const name of names){await choose(name);assert.equal(await btn("Run pipe modal solver").count(),0);assert.equal(await btn("Calculate locally").count(),0);assert.equal(await label("Local method").count(),0);if(["MECH","REC","RS"].includes(name))assert.match(await page.getByRole("tabpanel").textContent(),/Bounded diagnostic prototype/);assert.ok(await page.locator("[data-open-register-method]").first().isVisible());}
  await choose("FIT");await btn("Open FIT in Work on a case").click();await label("Local method").waitFor();assert.equal(await label("Local method").inputValue(),"FIT");assert.equal(await page.locator("[data-result]").count(),0);await btn("Screening Register").click();return {screeningViews:names.length,summary,screenshot:await shot("09-screening")};
 });
 await note("10 All four native request drafts; no upload or native launch",async()=>{
  assert.equal(await btn("Native case builder").count(),0);await btn("Enable Native 3D Mode").click();await label("Backend API").waitFor();await btn("Native case builder").click();
  for(const family of ["elbow_fit_des","deadleg_fip_les","thermowell_viv_fsi","stl_spool_des"]){
   await label("Native case family").selectOption(family);assert.ok(await btn("Launch Solver Job").isDisabled());assert.match(await page.locator("[data-launch-reason]").textContent(),/Not ready/);
   if(family!=="stl_spool_des")await label("Mesh resolution").selectOption("coarse");
   const request=await json("native-draft-"+family+".json","Export native case JSON");assert.equal(request.case_type,family);
   if(family==="stl_spool_des"){assert.equal(request.stl_spool_spec,null);await page.locator('[data-stl-draft-state="incomplete"]').waitFor();assert.ok(await page.locator('input[accept=".stl"]').isDisabled());}
   else{const p=nativePreflight(request);assert.deepEqual(p.issues,[]);for(const entry of p.entries)near(await page.locator('[data-preflight="'+entry.key+'"]').getAttribute("data-value"),entry.value,1e-12);}
   nativeDrafts.push({family,status:family==="stl_spool_des"?"incomplete-connected-upload-required":"local-preflight-draft",launch:false});
  }
  return {nativeDrafts,screenshot:await shot("10-native-stl-incomplete")};
 });
 await note("11 Disconnected monitor and results destinations",async()=>{
  await btn("Compute monitor").click();await btn("Return to workbench").waitFor();assert.match(await page.getByText(/No active job selected/).textContent(),/No active job selected/);
  await btn("Results & exports").click();await page.getByRole("region",{name:"Native packages"}).waitFor();assert.equal(await btn("Download Full OpenFOAM/preCICE Case (.zip)").count(),0);return {primaryDestinations:5,nativeOperation:"not executed",screenshot:await shot("11-results-no-native")};
 });
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 const summary={desktop:"1440x900",type:"scripted operator-equivalent replay",steps,benchmarks,nativeDrafts,exports,localViews:11,screeningViews:10,primaryDestinations:5,staticPrimaryDestinations:3,syntheticFixture:{name:"pilot-synthetic-14m.uxml",sha256:digest(synthetic),bytes:synthetic.length},apiRequests:blocked.length,pageErrors:errors.length,manualPCInstallOrUsability:"not verified; owner pilot pending"};
 await writeFile(path.join(out,"pilot-replay.json"),JSON.stringify(summary,null,2)+"\n");
 const md=["# CFDEI P5 desktop pilot walkthrough","", "Scripted operator-equivalent interactions on the production static build. Not a human user study. No API or native execution.", "",...steps.flatMap((s,i)=>["## "+s.name, s.screenshot?"!["+s.name+"]("+s.screenshot+")":"", "Observed: `"+JSON.stringify(Object.fromEntries(Object.entries(s).filter(([k])=>!["name","screenshot","elapsedMs"].includes(k))))+"`",""]), "Successful case JSON/CSV, exported modal receipt, original synthetic geometry and failure drafts are in this directory. For human pilot steps use the repository P5 handover."].join("\n");
 await writeFile(path.join(out,"walkthrough.md"),md);
 console.log(JSON.stringify({pilotSteps:steps.length,benchmarks:benchmarks.length,localViews:11,screeningViews:10,primaryDestinations:5,nativeDrafts:nativeDrafts.length,successFailureExports:exports.length,sourceCustody:true,modalObservation:true,apiRequests:0,pageErrors:0,results:steps.filter(s=>s.expectedHz||s.expectedLOF||s.expectedDeflectionM).map(s=>({name:s.name,elapsedMs:s.elapsedMs,expectedHz:s.expectedHz,observedHz:s.observedHz,expectedLOF:s.expectedLOF,observedLOF:s.observedLOF,expectedDeflectionM:s.expectedDeflectionM,observedDeflectionM:s.observedDeflectionM,standardLOF:s.standardLOF,appliedLOF:s.appliedLOF,cancelFeedbackMs:s.cancelFeedbackMs}))}));
}finally{await context.close();await browser.close();}
