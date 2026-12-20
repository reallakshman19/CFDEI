import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
const out=process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence";
await fs.mkdir(out,{recursive:true});
const base=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/";
const launch={headless:true};if(process.env.CHROMIUM_EXECUTABLE){launch.executablePath=process.env.CHROMIUM_EXECUTABLE;launch.args=["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"];}
const browser=await chromium.launch(launch),results=[];
for(const width of [1440,390]){
 const context=await browser.newContext({viewport:{width,height:width===390?844:1000}});
 const page=await context.newPage(),errors=[],posts=[];
 page.on("pageerror",e=>errors.push(String(e)));page.on("request",r=>{if(r.method()==="POST")posts.push(r.url());});
 const check=async(id,fn)=>{try{results.push({width,id,status:"PASS",actual:await fn()});}catch(e){results.push({width,id,status:"FAIL",error:String(e)});await page.screenshot({path:path.join(out,width+"-"+id+"-fail.png"),fullPage:true});}};
 const field=k=>page.locator(`[data-field="${k}"]`);
 const select=page.getByLabel("Local benchmark",{exact:true});
 const method=page.getByLabel("Local method",{exact:true});
 const table=page.getByRole("table",{name:"Benchmark comparison"});
 const load=async id=>{await select.selectOption(id);await page.getByRole("button",{name:"Load benchmark",exact:true}).click();};
 const calculate=async key=>{await page.getByRole("button",{name:"Calculate locally",exact:true}).click();await page.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor({timeout:60000});return Number(await page.locator(`[data-result="${key}"]`).textContent());};
 const nativeLoad=async id=>{await page.getByLabel("Native benchmark",{exact:true}).selectOption(id);await page.getByRole("button",{name:"Load native benchmark",exact:true}).click();};
 await page.goto(base,{waitUntil:"networkidle"});await page.getByRole("button",{name:"Local engineering workbench",exact:true}).click();
 await check("C1-explicit-load",async()=>{assert.equal(await method.inputValue(),"");assert.equal(await select.locator("option").count(),50);await select.selectOption("EI-D2-FIT-RECYCLE-SUCTION-6IN");assert.equal(await method.inputValue(),"");await page.getByRole("button",{name:"Load benchmark",exact:true}).click();assert.equal(await method.inputValue(),"FIT");assert.equal(await field("units").inputValue(),"SI");assert.equal(Number(await field("od_m").inputValue()),.1683);assert.equal(await page.locator("[data-result]").count(),0);assert.ok((await table.textContent()).includes("—"));return {presets:49,OD_m:.1683};});
 await check("C2-actual-worker-and-edit",async()=>{const actual=await calculate("standard_lof");assert.ok(Math.abs(actual-.27668688083478665)<1e-7);assert.match(await table.textContent(),/0.000%/);await page.screenshot({path:path.join(out,width+"-local-FIT.png"),fullPage:true});await field("span_m").fill("8");assert.equal(await table.count(),0);assert.equal(await page.locator("[data-result]").count(),0);return {standard_lof:actual,staleResultRemoved:true};});
 await check("C3-units",async()=>{await load("FIT-HAND-GAS-UNIT-INVARIANCE-005");assert.equal(await field("units").inputValue(),"US");assert.ok(Math.abs(Number(await field("span_m").inputValue())-26.246719160104984)<1e-10);const actual=await calculate("rho_v2_pa");assert.ok(Math.abs(actual-4800)<1e-6);return {rho_v2_pa:actual};});
 await check("C4-method-switch",async()=>{await load("FIP-QUARTER-WAVE");assert.equal(await method.inputValue(),"FIP");assert.equal(await field("od_m").count(),0);assert.equal(await page.locator("[data-result]").count(),0);const f=await calculate("fundamental_hz");assert.ok(Math.abs(f-85)<1e-8);await load("TW-UNIFORM-BEAM");assert.equal(await method.inputValue(),"TW");assert.equal(await page.locator("[data-result]").count(),0);const tw=await calculate("fundamental_hz");assert.ok(Math.abs(tw-369.795687742)<.001);return {FIP_Hz:f,TW_Hz:tw};});
 await check("C5-DFG-prefill",async()=>{await load("DFG-100-N30-U0.08");assert.equal(await method.inputValue(),"DFG2D");assert.equal(await field("reynolds").inputValue(),"100");assert.equal(await field("cells_per_diameter").inputValue(),"30");assert.equal(await field("duration_s").inputValue(),"12");assert.equal(await page.locator("[data-result]").count(),0);await page.screenshot({path:path.join(out,width+"-local-DFG.png"),fullPage:true});return {Re:100,cellsPerD:30,duration_s:12,calculated:false};});
 await page.getByRole("button",{name:"2. CFD / FSI Case Builder",exact:true}).click();
 await check("C6-native-config-and-no-launch",async()=>{const mode=page.getByRole("checkbox",{name:/Synthetic regression mode/});assert.ok(await mode.isChecked());assert.equal(await page.getByLabel("Native benchmark",{exact:true}).locator("option").count(),40);await nativeLoad("FIP-sweep-L0.22-U10-medium");assert.equal(await page.getByLabel("Tee fluid geometry").inputValue(),"circular_saddle");assert.equal(await page.getByLabel("Mesh resolution").inputValue(),"medium");assert.equal(await page.getByLabel("Additional pressure probe fractions",{exact:true}).inputValue(),"0.15, 0.5, 0.85");assert.equal(await page.getByLabel("Pipe ID (m)",{exact:true}).inputValue(),"0.12");const seconds=Number(await page.getByLabel("Duration (s)",{exact:true}).inputValue());assert.ok(Math.abs(seconds-18*4*.22/347.2)<1e-10);assert.equal(await mode.isChecked(),false);assert.equal(posts.length,0);await page.screenshot({path:path.join(out,width+"-native-FIP.png"),fullPage:true});return {presets:39,duration_s:seconds,solverJobPosts:0};});
 await check("C7-native-TW-switch",async()=>{await nativeLoad("TW-fine");assert.equal(await page.getByLabel("Pipe ID (m)",{exact:true}).inputValue(),"0.3334");assert.equal(await page.getByLabel("Root OD (m)",{exact:true}).inputValue(),"0.024");assert.equal(await page.getByLabel("Bore ID (m)",{exact:true}).inputValue(),"0.008");assert.equal(await page.getByLabel(/Solid circumferential sectors/).inputValue(),"24");assert.equal(await page.getByLabel(/Solid axial cells/).inputValue(),"16");assert.equal(posts.length,0);await page.screenshot({path:path.join(out,width+"-native-TW.png"),fullPage:true});return {sectors:24,axial:16};});
 await check("G1-layout",async()=>{const native=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));await page.getByRole("button",{name:"Local engineering workbench",exact:true}).click();await load("FIT-HAND-GAS-UNIT-INVARIANCE-005");const local=await page.evaluate(()=>({viewport:innerWidth,document:document.documentElement.scrollWidth}));assert.ok(native.document<=native.viewport+1,JSON.stringify(native));assert.ok(local.document<=local.viewport+1,JSON.stringify(local));return {native,local};});
 await check("G2-no-runtime-errors",async()=>{assert.deepEqual(errors,[]);assert.deepEqual(posts,[]);return {errors,posts};});
 await context.close();
}
await browser.close();await fs.writeFile(path.join(out,"benchmark-browser-results.json"),JSON.stringify(results,null,2));
console.log(JSON.stringify({total:results.length,passed:results.filter(x=>x.status==="PASS").length,failed:results.filter(x=>x.status==="FAIL").length,failures:results.filter(x=>x.status==="FAIL")},null,2));
if(results.some(x=>x.status==="FAIL"))process.exitCode=1;
