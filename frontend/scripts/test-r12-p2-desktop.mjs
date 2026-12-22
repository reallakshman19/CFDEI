import assert from "node:assert/strict";
import {mkdir,mkdtemp,readFile,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join,resolve} from "node:path";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {batchHeaders} from "../src/engineering/plantBatch.ts";
import {testRows} from "./test-plant-batch-numerics.mjs";
const base=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/";
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","r12-p2");await mkdir(out,{recursive:true});
const fixture=await readFile(join(process.env.CFDEI_UXML_SOURCE,"tests/fixtures/uxml-cii/WT01_C2.uxml"));assert.equal(createHash("sha256").update(fixture).digest("hex"),"1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c");
const row={...testRows[0],case_id:"KEYBOARD-VALID",line_id:"VALID-LINE"},bad={...row,case_id:"KEYBOARD-INVALID",line_id:"INVALID-LINE",density_kg_m3:-5};
const csv=Buffer.from([batchHeaders,...[row,bad].map(r=>batchHeaders.map(k=>r[k]??""))].map(a=>a.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(",")).join("\n"));
const scratch=await mkdtemp(join(tmpdir(),"cfdei-p2-")),layoutOnly=process.env.CFDEI_P2_LAYOUT_ONLY==="1";
let context,browser,extension;
const reports=[],unexpected=[],errors=[];
function button(p,name){return p.getByRole("button",{name,exact:true});}
function label(p,name){return p.getByLabel(name,{exact:true});}
async function tabTo(p,target){
 await target.waitFor({state:"visible"});let tabs=0;
 while(!(await target.evaluate(el=>el===document.activeElement))&&tabs<180){await p.keyboard.press("Tab");tabs++;}
 assert.ok(await target.evaluate(el=>el===document.activeElement),"Not keyboard reachable: "+await target.evaluate(e=>e.outerHTML.slice(0,250)));
 assert.ok(await target.evaluate(el=>el.matches(":focus-visible")&&getComputedStyle(el).outlineStyle!=="none"),"No visible focus: "+await target.evaluate(e=>e.outerHTML.slice(0,250)));
 return tabs;
}
const activate=async(p,target)=>{const n=await tabTo(p,target);await p.keyboard.press("Enter");return n;};
async function noOverflow(p){return p.evaluate(()=>{const w=innerWidth,sw=document.documentElement.scrollWidth;return {width:w,scrollWidth:sw,ok:sw<=w+1};});}
async function frameMetrics(p){return p.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,visualScale:visualViewport.scale}));}
async function visibleHit(p,target){return target.evaluate(el=>{const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return r.left>=-1&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&!!hit&&(hit===el||el.contains(hit));});}
async function shot(p,name){await p.screenshot({path:join(out,name+".png"),fullPage:false});}
try{
 if(layoutOnly){
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
  context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:"block"});
 }else{
  const ext=join(scratch,"zoom-extension");await mkdir(ext);
  await writeFile(join(ext,"manifest.json"),JSON.stringify({manifest_version:3,name:"CFDEI test browser zoom",version:"1.0",permissions:["tabs"],background:{service_worker:"background.js"}}));
  await writeFile(join(ext,"background.js"),"chrome.runtime.onInstalled.addListener(()=>{});");
  // Bundled full Chromium, not chromium-headless-shell, with actual browser per-tab zoom.
  context=await chromium.launchPersistentContext(join(scratch,"profile"),{channel:"chromium",headless:true,viewport:null,acceptDownloads:true,serviceWorkers:"allow",args:["--no-sandbox","--disable-dev-shm-usage","--window-size=1440,987",`--disable-extensions-except=${ext}`,`--load-extension=${ext}`]});
  extension=context.serviceWorkers().find(w=>w.url().startsWith("chrome-extension://"))??await context.waitForEvent("serviceworker",{predicate:w=>w.url().startsWith("chrome-extension://"),timeout:30000});
 }
 await context.addInitScript(()=>{localStorage.setItem("ei_api_base","");sessionStorage.removeItem("cfdei-native-mode");});
 await context.route("**/*",r=>{const url=new URL(r.request().url());if(url.origin===new URL(base).origin&&!url.pathname.includes("/api/v1"))return r.continue();unexpected.push(url.origin+url.pathname);return r.abort();});
 const p=context.pages()[0]??await context.newPage();p.on("pageerror",e=>errors.push(e.message));await p.goto(base);
 const nativeZoom=async(z)=>{const actual=await extension.evaluate(async({url,z})=>{const t=(await chrome.tabs.query({})).find(t=>t.url?.startsWith(url));if(!t?.id)throw Error("Candidate tab not found");await chrome.tabs.setZoom(t.id,z);return chrome.tabs.getZoom(t.id);},{url:base,z});assert.ok(Math.abs(actual-z)<1e-7);return actual;};
 let baseline;
 if(!layoutOnly){
   await nativeZoom(1);const cdp=await context.newCDPSession(p),{windowId}=await cdp.send("Browser.getWindowForTarget");
   // Adjust physical browser window until the document viewport is 1440×900 at 100%.
   for(let i=0;i<3;i++){const m=await frameMetrics(p);if(m.width===1440&&m.height===900)break;const {bounds}=await cdp.send("Browser.getWindowBounds",{windowId});await cdp.send("Browser.setWindowBounds",{windowId,bounds:{width:bounds.width+1440-m.width,height:bounds.height+900-m.height}});await p.waitForTimeout(150);}
   baseline=await frameMetrics(p);console.log("Actual 100% browser viewport",JSON.stringify(baseline));assert.equal(baseline.width,1440);assert.equal(baseline.height,900);assert.equal(baseline.visualScale,1);
 }else baseline={width:1440,height:900,dpr:1,visualScale:1};
 for(const z of [1,1.25,1.5]){
  const percent=Math.round(z*100);if(layoutOnly)await p.setViewportSize({width:Math.round(1440/z),height:Math.round(900/z)});
  else{await nativeZoom(z);await p.waitForFunction(({z,b})=>Math.abs(devicePixelRatio/b.dpr-z)<.02&&Math.abs(innerWidth-b.width/z)<=2&&Math.abs(innerHeight-b.height/z)<=2,{z,b:baseline});}
  let metrics=await frameMetrics(p);console.log("Browser viewport",percent,JSON.stringify(metrics));assert.equal(metrics.visualScale,1);assert.ok(Math.abs(metrics.width-1440/z)<=2&&Math.abs(metrics.height-900/z)<=2);
  // Fresh case from current method reference. All actions from here to result use Tab/Enter/typing.
  await p.goto(base);if(!layoutOnly)await nativeZoom(z);
  await p.getByRole("tab",{name:"FIT",exact:true}).waitFor();
  if(!layoutOnly)await p.waitForFunction(({z,b})=>Math.abs(devicePixelRatio/b.dpr-z)<.02&&Math.abs(innerWidth-b.width/z)<=2&&Math.abs(innerHeight-b.height/z)<=2,{z,b:baseline});metrics=await frameMetrics(p);
  let tabs=0;
  tabs+=await activate(p,p.getByRole("link",{name:"Skip to current workspace"}));assert.equal(await p.locator("#current-workspace").evaluate(el=>el===document.activeElement),true);
  tabs+=await activate(p,button(p,"Use editable example"));
  // R13 keyboard context actions at actual desktop zoom: opening and Escape must not modify the case.
  const canvasSpan=p.locator('[data-scalar-hotspot="span_m"]');tabs+=await tabTo(p,canvasSpan);await p.keyboard.press("Shift+F10");
  const contextMenu=p.getByRole("menu",{name:"Unsupported span"});await contextMenu.waitFor();
  assert.ok(await contextMenu.evaluate(el=>{const b=el.getBoundingClientRect();return b.left>=0&&b.top>=0&&b.right<=innerWidth&&b.bottom<=innerHeight;}));
  await p.keyboard.press("Escape");assert.equal(await canvasSpan.evaluate(el=>el===document.activeElement),true);
  assert.equal(await p.locator("[data-scalar-editor]").count(),0);
  const density=p.locator('[data-field="density_kg_m3"]'),first=p.locator(".case-fields [data-field]").first();const original=await density.inputValue();
  tabs+=await activate(p,button(p,"Jump to inputs"));assert.equal(await first.evaluate(e=>e===document.activeElement),true);
  assert.equal(await visibleHit(p,first),true,"First input is obscured");
  tabs+=await tabTo(p,density);await p.keyboard.press("Control+A");await p.keyboard.type("-5");
  tabs+=await activate(p,button(p,"Calculate locally"));
  await density.locator("..").getByRole("alert").waitFor();assert.equal(await density.evaluate(e=>e===document.activeElement),true);assert.equal(await density.getAttribute("aria-invalid"),"true");assert.equal(await visibleHit(p,density),true,"Invalid density focused but obscured");
  await shot(p,`fit-invalid-${percent}`);await p.keyboard.press("Control+A");await p.keyboard.type(original);
  tabs+=await activate(p,button(p,"Calculate locally"));await p.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor();
  tabs+=await activate(p,button(p,"Jump to current result"));assert.equal(await p.locator(".case-review-target").filter({has:p.locator("[data-result]")}).evaluate(e=>e===document.activeElement),true);
  const lof=Number(await p.locator('[data-result="governing_lof"]').textContent());assert.ok(Number.isFinite(lof));assert.ok((await noOverflow(p)).ok);await shot(p,`fit-result-${percent}`);
  // Geometry fixture injection is not an OS file-picker test. The selection uses actual keyboard arrows.
  await label(p,"Import local UXML").setInputFiles({name:"WT01_C2.uxml",mimeType:"application/xml",buffer:fixture});await p.locator("[data-uxml-summary]").waitFor();
  const geometry=p.getByRole("region",{name:"Geometry and Supports"}),row1=geometry.locator('[data-support-row-id="S-05:SUPPORT#0"]'),row2=geometry.locator('[data-support-row-id="S-05:SUPPORT#1"]');
  // Select known tagged support via existing native selector, then keyboard arrow to additional row.
  await label(p,"Geometry element").selectOption("S-05");await row1.focus();await p.keyboard.press("ArrowRight");assert.equal(await row2.getAttribute("data-selected"),"true");assert.equal(await row2.evaluate(e=>e===document.activeElement),true);
  const gap=geometry.locator("[data-gap-state]");assert.match(await gap.textContent(),/3 mm/);
  for(const view of ["Plan","Elevation","Isometric"]){
   await button(p,view).click();const cue=geometry.locator('[data-view-orientation="'+view+'"]');assert.equal(await cue.locator("[data-axis]").count(),3);assert.match(await cue.locator("[data-diagram-selected-row]").textContent(),/S-05.*Additional 1 GUIDE.*3 mm/);
   const expected=view==="Plan"?{axis:"+Z",depth:"toward"}:view==="Elevation"?{axis:"+Y",depth:"away"}:null;
   if(expected)assert.equal(await cue.locator('[data-axis="'+expected.axis+'"]').getAttribute("data-axis-depth"),expected.depth);
   else{const x=JSON.parse(await cue.locator('[data-axis="+X"]').getAttribute("data-axis-direction")),y=JSON.parse(await cue.locator('[data-axis="+Y"]').getAttribute("data-axis-direction")),v=JSON.parse(await cue.locator('[data-axis="+Z"]').getAttribute("data-axis-direction"));assert.ok(x[0]>0&&x[1]>0&&y[0]<0&&y[1]>0&&v[1]<0);}
   assert.equal(await row2.getAttribute("data-selected"),"true");assert.match(await gap.textContent(),/3 mm/);assert.ok((await noOverflow(p)).ok);
   await cue.scrollIntoViewIfNeeded();await shot(p,`geometry-${view.toLowerCase()}-${percent}`);
  }
  await label(p,"Support display zoom").selectOption("1.5");assert.ok(await geometry.locator(".uxml-viewport").evaluate(e=>e.scrollWidth>e.clientWidth));await button(p,"Fit geometry").click();assert.equal(await label(p,"Support display zoom").inputValue(),"1");assert.equal(await row2.getAttribute("data-selected"),"true");
  // Register: keyboard route, disclosure, real local CSV fixture, run, filter, review invalid and export all.
  tabs+=await activate(p,button(p,"Screening Register"));const summary=p.locator('details[aria-label="Local plant screening batch"] > summary');await summary.waitFor();if(!(await summary.evaluate(e=>e.parentElement.open)))tabs+=await activate(p,summary);
  await label(p,"Import plant CSV or XLSX").setInputFiles({name:"keyboard-register.csv",mimeType:"text/csv",buffer:csv});await p.locator("[data-plant-status]").filter({hasText:"Imported"}).waitFor();
  tabs+=await activate(p,button(p,"Run plant batch locally"));await p.locator("[data-plant-status]").filter({hasText:"Batch complete"}).waitFor();
  const filter=label(p,"Plant batch status filter");tabs+=await tabTo(p,filter);await p.keyboard.press("Home");for(let i=0;i<5;i++)await p.keyboard.press("ArrowDown");assert.equal(await filter.inputValue(),"INVALID");
  assert.equal(await p.locator("[data-plant-row]").count(),1);const invalid=p.locator('[data-plant-row="KEYBOARD-INVALID"]');assert.match(await invalid.textContent(),/INVALID.*density_kg_m3/s);
  tabs+=await activate(p,p.getByLabel("Review inputs and warnings for KEYBOARD-INVALID",{exact:true}));const inspect=p.getByRole("region",{name:"Selected case inspection"});await inspect.waitFor();assert.match(await inspect.textContent(),/KEYBOARD-INVALID.*density_kg_m3/s);assert.equal(await p.locator("[data-selected-plant-index]").count(),1);
  assert.equal(await button(p,"Open plant case KEYBOARD-INVALID").isEnabled(),true);
  await shot(p,`register-invalid-${percent}`);
  const exportButton=button(p,"Export plant batch JSON");tabs+=await tabTo(p,exportButton);const d=p.waitForEvent("download");await p.keyboard.press("Enter");const receipt=JSON.parse(await readFile(await(await d).path()));assert.equal(receipt.results.length,2);assert.equal(receipt.summary.ASSESSED,1);assert.equal(receipt.summary.INVALID,1);assert.ok((await noOverflow(p)).ok);
  reports.push({percent,metrics,nativeBrowserZoom:!layoutOnly,contextMenuKeyboard:true,tabPresses:tabs,fitLof:lof,fitErrorFocus:true,resultFocus:true,geometryViews:3,selectedGuideGapMm:3,fitZoomReset:true,invalidReview:true,filteredExport:2,documentOverflow:false});
 }
 // Native workspace opt-in remains a disconnected UI-only rehearsal: no API or native calls.
 if(layoutOnly)await p.setViewportSize({width:1440,height:900});else await nativeZoom(1);
 await p.goto(base);await button(p,"Enable Native 3D Mode").click();assert.equal(await p.getByRole("navigation",{name:"Primary navigation"}).getByRole("button").count(),5);
 await button(p,"Native case builder").click();const launch=button(p,"Launch Solver Job");assert.ok(await launch.isDisabled());assert.match(await p.locator("[data-launch-reason]").textContent(),/Not ready to launch: Disconnected/);assert.equal(await launch.getAttribute("aria-describedby"),"native-launch-reason");assert.match(await p.locator("[data-native-run-intent]").textContent(),/Synthetic regression; no solver or mesh QA/);
 assert.equal(await p.locator("[data-launch-reason]").evaluate(e=>e.getBoundingClientRect().bottom<innerHeight),true);assert.equal(await launch.evaluate(e=>e.getBoundingClientRect().bottom<innerHeight),true);
 await shot(p,"native-disconnected-100");await button(p,"Open connection settings").click();await p.waitForFunction(()=>document.activeElement?.getAttribute("placeholder")==="https://your-api.example/api/v1");
 await button(p,"Disable Native 3D Mode").click();assert.equal(await p.getByRole("navigation",{name:"Primary navigation"}).getByRole("button").count(),3);
 assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
 const report={desktop:"1440x900",mode:layoutOnly?"Layout-equivalent viewport (not physical browser zoom)":"Chromium tabs.setZoom actual browser zoom",baseline,zoom:reports,nativeDisconnected:true,staticRoutes:3,nativeOptInRoutes:5,nativeRuns:0,apiOrExternalRequests:unexpected.length,pageErrors:errors.length,osFilePickersExercised:false,humanTrial:false};
 await writeFile(join(out,"r12-p2-desktop.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await context?.close();await browser?.close();await rm(scratch,{recursive:true,force:true});}
