import assert from "node:assert/strict";
import {readFile,readdir,mkdir} from "node:fs/promises";
import {chromium} from "playwright";
const root=new URL("http://127.0.0.1:4278/CFDEI/"),dist=new URL("../dist/",import.meta.url);
const files=new Set(["index.html","cfdei.webmanifest","pwa/icon-192.png","pwa/icon-512.png",...(await readdir(new URL("assets/",dist))).map(n=>"assets/"+n)]);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
const out=process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence";await mkdir(out,{recursive:true});
const errors=[],blocked=[],posts=[],exports=[];
async function session(api){
 const context=await browser.newContext({serviceWorkers:"block",viewport:{width:1440,height:900},acceptDownloads:true});
 if(api)await context.addInitScript(origin=>localStorage.setItem("ei_api_base",origin+"/api/v1"),root.origin);
 await context.route("**/*",async route=>{
  const url=new URL(route.request().url()),rel=url.pathname.slice(root.pathname.length)||"index.html";
  if(url.origin===root.origin&&url.pathname.startsWith(root.pathname)&&files.has(rel))return route.fulfill({body:await readFile(new URL(rel,dist)),contentType:{html:"text/html",js:"application/javascript",css:"text/css",webmanifest:"application/manifest+json",png:"image/png"}[rel.split(".").at(-1)]});
  if(api&&url.origin===root.origin&&url.pathname.startsWith("/api/v1/"))return api(route,url);
  blocked.push(url.pathname);return route.abort();
 });
 const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(root.href);
 if(api){await page.getByRole("button",{name:"Enable Native 3D Mode",exact:true}).click();await page.getByRole("status").filter({hasText:"Authenticated API"}).waitFor();}
 return {context,page,button:name=>page.getByRole("button",{name,exact:true}),tab:name=>page.getByRole("tab",{name,exact:true}),field:key=>page.locator('[data-field="'+key+'"]')};
}
const box=async locator=>(await locator.boundingBox()).y;
try{
 const {context,page,button,tab,field}=await session();
 assert.equal(await button("Work on a case").getAttribute("aria-current"),"page");
 assert.equal(await tab("FIT").getAttribute("aria-selected"),"true");
 assert.equal(await tab("FIT").getAttribute("aria-selected"),"true");
 await page.screenshot({path:out+"/p1-landing.png",fullPage:false});
 const firstActions=await Promise.all([box(button("Open a benchmark")),box(button("Start a case")),box(page.getByLabel("Import any local case JSON"))]);assert.ok(firstActions.every(y=>y<500),firstActions.join(","));
 const names=await page.getByRole("tablist",{name:"Screening mechanisms"}).getByRole("tab").evaluateAll(els=>els.map(e=>[...e.childNodes].filter(n=>n.nodeType===Node.TEXT_NODE).map(n=>n.textContent).join("").trim()));assert.deepEqual(names.slice(0,3),["FIT","FIP","TW"]);
 await tab("FIT").focus();await tab("FIT").press("ArrowRight");assert.equal(await tab("FIP").getAttribute("aria-selected"),"true");
 await tab("FIP").press("Home");assert.equal(await tab("FIT").getAttribute("aria-selected"),"true");
 await button("Start a case").focus();await button("Start a case").press("Enter");
 assert.equal(await page.getByLabel("Local method",{exact:true}).evaluate(e=>e===document.activeElement),true);
 await button("Use editable example").click();await field("velocity_m_s").fill("5");await field("source").fill("P1 keyboard pilot");
 await page.evaluate(()=>window.scrollTo(0,0));
 const calculateY=await box(button("Calculate locally"));assert.ok(calculateY<820,String(calculateY));
 await page.screenshot({path:out+"/p1-case-first.png",fullPage:false});
 await field("density_kg_m3").fill("");await button("Calculate locally").focus();await button("Calculate locally").press("Enter");
 await field("density_kg_m3").locator("..").getByRole("alert").waitFor();assert.equal(await field("density_kg_m3").evaluate(e=>e===document.activeElement),true);
 await field("density_kg_m3").fill("1000");await button("Calculate locally").click();await page.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor();
 const lof=Number(await page.locator('[data-result="governing_lof"]').textContent());assert.ok(Math.abs(lof-5.152746149865874)<1e-6);
 await button("View local result").click();
 const local=page.getByRole("region",{name:"Local result"});await local.getByText(/Current calculation/).waitFor();
 assert.match(await local.textContent(),/P1 keyboard pilot.*EI 2008 correlation|EI 2008 correlation.*P1 keyboard pilot/);
 const download=page.waitForEvent("download");await local.getByRole("button",{name:"Export local result CSV",exact:true}).click();assert.match(await readFile(await(await download).path(),"utf8"),/"result","governing_lof"/);
 await page.screenshot({path:out+"/p1-local-results.png",fullPage:false});
 await local.getByRole("button",{name:"Return to inputs"}).click();assert.equal(await field("velocity_m_s").inputValue(),"5");
 await field("velocity_m_s").fill("4");await button("View local result").click();await local.getByText(/No current result/).waitFor();assert.ok(await local.getByRole("button",{name:"Export local result CSV"}).isDisabled());await local.getByRole("button",{name:"Return to inputs"}).click();
 // The diagnostic picker is available only from the explicit advanced view.
 assert.equal(await page.getByLabel("Local method",{exact:true}).locator('option[value="DFG2D"]').count(),0);
 await tab("Advanced Diagnostics").click();for(const m of ["FLOW2D","DFG2D","ACOUSTIC2D"])assert.equal(await page.getByLabel("Local method",{exact:true}).locator('option[value="'+m+'"]').count(),1);
 for(const ref of ["MECH","REC","RS"]){await tab(ref).click();assert.match(await page.getByRole("tabpanel").textContent(),/Bounded diagnostic prototype/);assert.equal(await button("Calculate locally").count(),1);}
 await button("Screening Register").click();assert.ok(await box(page.getByLabel("Import plant CSV or XLSX",{exact:true}))<500);assert.ok(await button("Run local reference batch").isEnabled());
 await button("Run local reference batch").click();await page.locator("[data-batch-status]").filter({hasText:"Reference batch complete"}).waitFor();
 assert.match(await page.locator("[data-screen-summary]").textContent(),/Assessed: \d+.*Unassessed/);
 await page.screenshot({path:out+"/p1-screening.png",fullPage:false});
 await page.getByText("Screening methods and reference views",{exact:true}).click();
 await tab("FIT").waitFor();
 assert.equal(await page.getByRole("tablist",{name:"Screening mechanisms"}).getByRole("tab").count(),10);
 for(const name of ["FIT","FIP","TW","AIV","TRANS","CAV/FLASH","SBC","MECH","REC","RS"]){
   await tab(name).click();
   if(["MECH","REC","RS"].includes(name))assert.match(await page.getByRole("tabpanel").textContent(),/Bounded diagnostic prototype/);
   assert.ok(await page.locator("[data-open-register-method]").first().isVisible());
   assert.equal(await page.getByLabel("Local method",{exact:true}).count(),0);assert.equal(await button("Calculate locally").count(),0);
 }
 await page.getByText("Screening methods and reference views",{exact:true}).click();
 await button("Open EI-D2-FIT-RECYCLE-SUCTION-6IN").click();assert.equal(await tab("FIT").getAttribute("aria-selected"),"true");assert.equal(await field("od_m").inputValue(),"0.1683");
 assert.equal(await button("Native case builder").count(),0);assert.equal(await button("Compute monitor").count(),0);await button("Enable Native 3D Mode").click();await page.getByLabel("Backend API",{exact:true}).waitFor();
 await button("Native case builder").click();assert.ok(await button("Launch Solver Job").isDisabled());assert.match(await page.locator("[data-launch-reason]").textContent(),/Not ready/);
 await button("Open browser FIT geometry & supports").click();await page.getByRole("region",{name:"Geometry and Supports"}).waitFor();
 await button("Compute monitor").click();await button("Return to workbench").waitFor();await button("Open connection settings").click();await page.getByLabel("Backend API").waitFor();
 await button("Results & exports").click();await page.getByRole("region",{name:"Native packages"}).waitFor();assert.equal(await button("Download Full OpenFOAM/preCICE Case (.zip)").count(),0);
 assert.deepEqual(blocked,[]);await context.close();

 // Named mock-only connected telemetry and report. No real credentials/API/native execution.
 const jobs=["cancel-fixture","failure-fixture","complete-fixture","fip-fixture","tw-fixture","mismatch-fixture"];
 const stages={"cancel-fixture":"QUEUED","failure-fixture":"FAILED","complete-fixture":"COMPLETED","fip-fixture":"COMPLETED","tw-fixture":"COMPLETED","mismatch-fixture":"COMPLETED"};
 const frame=id=>({job_id:id,case_type:id==="fip-fixture"?"deadleg_fip_les":id==="tw-fixture"?"thermowell_viv_fsi":"elbow_fit_des",run_kind:id==="complete-fixture"?"SYNTHETIC_REGRESSION":"LIVE_SOLVER",stage:stages[id],progress_pct:stages[id]==="COMPLETED"?100:stages[id]==="QUEUED"?0:30,celery_state:"PENDING"});
 const fixtureApi=async(route,url)=>{
   const path=url.pathname;
   if(path.endsWith("/health"))return route.fulfill({json:{status:"ok",auth_enabled:false}});
   if(path==="/api/v1/jobs")return route.fulfill({json:jobs.map(frame)});
   if(path.endsWith("/screening/batches"))return route.fulfill({json:[]});
   const match=path.match(/\/jobs\/([^/]+)(.*)$/);
   if(match){const id=match[1],suffix=match[2];assert.ok(jobs.includes(id));if(suffix==="/cancel"){posts.push(id);stages[id]="CANCEL_REQUESTED";return route.fulfill({json:{ok:true}});}
    if(suffix==="/report"){
      const entry=frame(id),report={job_id:id==="mismatch-fixture"?"other-job":id,case_type:entry.case_type,run_kind:entry.run_kind};
      if(id==="complete-fixture"){const axis={rms_n:1,peak_freq_hz:5,freq_hz:[0,5],psd_n2_hz:[0,1]};Object.assign(report,{bends:{ELB_01:{axes:{fx:axis,fy:axis,fz:axis},momentum_check:{sign_convention_ok:null}}},fs_hz:400,burn_in_s:.4,lowpass_cutoff_hz:180,plant_rotation_deg:{rx_deg:0,ry_deg:0,rz_deg:0}});}
      if(id==="fip-fixture")Object.assign(report,{expected_quarter_wave_hz:100,spectrum:{freq_hz:[0,100],psd_pa2_hz:[0,1]}});
      if(id==="tw-fixture")Object.assign(report,{verdict:"Fixture only"});
      return route.fulfill({json:report});
    }
    if(suffix.startsWith("/export/")){exports.push([id,suffix]);return route.fulfill({body:"mock report package",headers:{"Content-Disposition":'attachment; filename="fixture.zip"'}});}
    return route.fulfill({json:frame(id)});
   }return route.fulfill({json:[]});
 };
 // Server thermowell rows name their own method; a mocked saved batch, no backend run.
 {const row=(line_id,tw_freq_ratio,methodology_revision)=>({line_id,fluid_type:"gas",density_kg_m3:1,viscosity_pa_s:1e-5,sound_speed_m_s:400,velocity_m_s:10,fit_lof:null,fit_band:"UNASSESSED",aiv_pwl_db:null,fip_lockin_risk:false,fip_quarter_wave_hz:null,tw_viv_risk:false,tw_freq_ratio,escalate_to_cfd:false,recommended_module:"none",recommendation:"none",methodology_revision,warnings:[]});
  const tw=await session(async(route,url)=>url.pathname.endsWith("/screening/batches")?route.fulfill({json:[{batch_id:"b1",source_name:"tw-fixture",line_count:3,escalated_count:0}]}):url.pathname.endsWith("/screening/batches/b1")?route.fulfill({json:{results:[row("TW-NEW",.5,"P1-EI2008-PTC2016-provisional"),row("TW-OLD",.5),row("NO-TW",null,"P1-EI2008-PTC2016-provisional")]}}):fixtureApi(route,url));
  await tw.button("Screening Register").click();await tw.page.locator("select",{hasText:"Load Saved Batch"}).selectOption("b1");
  const label=id=>tw.page.locator("tr",{hasText:id}).locator("[data-tw-method]");await label("TW-NEW").waitFor();
  assert.equal(await label("TW-NEW").textContent(),"ASME PTC 19.3 TW-2016 frequency check (server)");assert.match(await label("TW-OLD").textContent(),/not recorded/);assert.equal(await label("NO-TW").count(),0);assert.equal(await tw.page.locator("[data-tw-method-note]").count(),1);await tw.context.close();}
 const connected=await session(fixtureApi);
 const cp=connected.page,cb=connected.button;
 await cb("Screening Register").click();const upload=cp.getByRole('region',{name:'Connected screening'}).locator('input[accept=".csv,.xlsx"]');await upload.waitFor();assert.ok(await upload.isEnabled());await upload.focus();assert.equal(await upload.evaluate(e=>e===document.activeElement),true);
 await cb("Compute monitor").click();const select=cp.getByLabel("Native job",{exact:true});await select.selectOption("cancel-fixture");
 const stage=async x=>cp.getByText(new RegExp("Stage:.*"+x)).waitFor({timeout:15000});
 await stage("QUEUED");assert.equal(await cp.getByRole("progressbar",{name:"Native job progress"}).getAttribute("value"),"0");
 stages["cancel-fixture"]="RUNNING";await stage("RUNNING");await cb("Cancel Job").click();await stage("CANCEL_REQUESTED");assert.equal(await cb("Cancel Job").count(),0);
 stages["cancel-fixture"]="CANCELLED";await stage("CANCELLED");await select.selectOption("failure-fixture");await stage("FAILED");
 await select.selectOption("complete-fixture");await stage("COMPLETED");await cb("Inspect Results & Download Packages →").click();
 await cp.getByText("SYNTHETIC_REGRESSION",{exact:true}).waitFor();const packageButton=cb("Download Full OpenFOAM/preCICE Case (.zip)");await packageButton.waitFor();
 const packageDownload=cp.waitForEvent("download");await packageButton.click();assert.equal((await packageDownload).suggestedFilename(),"fixture.zip");for(const [label,format] of [["CalculiX (.inp)","calculix"],["Neutral load CSV","caesar_csv"],["Neutral XML","neutral_xml"],["PSD JSON","psd_json"]]){
   const d=cp.waitForEvent("download");await cb(label).click();await d;assert.deepEqual(exports.at(-1),["complete-fixture","/export/"+format]);
 }
 assert.deepEqual(posts,["cancel-fixture"]);
 await cp.screenshot({path:out+"/p1-mock-native-results.png",fullPage:false});
 await connected.context.close();
 for(const [id,label,format] of [["fip-fixture","Download FIP SPL Report JSON","fip_spl_json"],["tw-fixture","Download Thermowell VIV Fatigue Report JSON","viv_report_json"]]){
   const profile=await session(fixtureApi);await profile.button("Compute monitor").click();await profile.page.getByLabel("Native job",{exact:true}).selectOption(id);await profile.page.getByText(/Stage:.*COMPLETED/).waitFor();await profile.button("Inspect Results & Download Packages →").click();
   const section=profile.page.getByRole("region",{name:"Native packages"});await section.getByText("LIVE_SOLVER",{exact:true}).waitFor();const before=profile.page.waitForEvent("download");await profile.button(label).click();await before;assert.deepEqual(exports.at(-1),[id,"/export/"+format]);await profile.context.close();
 }
 const mismatch=await session(fixtureApi);await mismatch.button("Compute monitor").click();await mismatch.page.getByLabel("Native job",{exact:true}).selectOption("mismatch-fixture");await mismatch.page.getByText(/Stage:.*COMPLETED/).waitFor();await mismatch.button("Inspect Results & Download Packages →").click();await mismatch.page.getByText(/Native report job ID does not match selected job/).waitFor();assert.equal(await mismatch.button("Download Full OpenFOAM/preCICE Case (.zip)").count(),0);await mismatch.context.close();
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({desktop:"1440x900",entryY:firstActions,calculateY,fitLof:lof,staticPrimaryRoutes:3,nativePrimaryRoutes:5,screeningViews:10,diagnostics:3,diagnosticPrototypes:3,fixtureStages:["QUEUED","RUNNING","CANCEL_REQUESTED","CANCELLED","FAILED","COMPLETED"],fixtureExports:exports,blockedApi:0}));
}finally{await browser.close();}
