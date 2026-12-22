// R12-P0 acceptance: actual production Pages files and UI, desktop only.
// Reuses the exact pinned public fixture and prior P5 synthetic scene.
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {profiles} from "../src/engineering/profiles.ts";
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","r12-p0");
await mkdir(out,{recursive:true});
const base=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block",acceptDownloads:true});
const page=await ctx.newPage(),errors=[],blocked=[],roundtrips=[],checks=[];
page.on("pageerror",e=>errors.push(e.message));
await ctx.route("**/*",async route=>{const u=new URL(route.request().url());if(u.origin===new URL(base).origin&&u.pathname.startsWith("/CFDEI/")&&!u.pathname.includes("/api/"))return route.continue();blocked.push(u.href);return route.abort();});
const btn=n=>page.getByRole("button",{name:n,exact:true}),label=n=>page.getByLabel(n,{exact:true}),field=k=>page.locator('[data-field="'+k+'"]'),panel=()=>page.getByRole("tabpanel"),caseId=()=>panel().locator("[data-workbench-case-id]").textContent(),ref=()=>panel().locator("[data-workbench-reference]").textContent(),decision=()=>panel().locator("[data-case-decision]"),status=()=>panel().locator("[data-local-status]");
const download=async n=>{const event=page.waitForEvent("download");await btn(n).click();return readFile(await(await event).path());};
const exportCase=async()=>JSON.parse(await download("Export JSON"));
const importCase=async j=>{await label("Import any local case JSON").setInputFiles({name:"roundtrip.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(j))});await status().filter({hasText:"Inputs loaded; recompute to verify"}).waitFor();};
const calc=async()=>{await btn("Calculate locally").click();await status().filter({hasText:"Calculated"}).waitFor();};
const shot=async n=>{await page.screenshot({path:join(out,n+".png")});};
const bench=async(family,id)=>{await page.getByRole("tab",{name:family,exact:true}).click();await btn("Open a benchmark").click();await label("Local benchmark").selectOption(id);await btn("Load benchmark").click();await calc();};
const checkReceipt=(j,expected)=>{assert.equal(j.assessment.engineering_qualified,false);assert.equal(j.assessment.scope,"SCREENING_OR_BOUNDED_DIAGNOSTIC_ONLY");assert.equal(j.assessment.lof_status,expected);assert.ok(/^CASE-[A-Z0-9]+$/.test(j.case_context.id));};
try{
 await page.goto(base);await label("Local method").waitFor();
 const first=await field("od_m").boundingBox();assert.ok(first&&first.y+first.height<=900,JSON.stringify(first));await shot("01-scalar-first");checks.push({name:"scalar-first",firstInputBottom:first.y+first.height});
 const checks7=[["FIT","EI08-FIT-SUPPORT-L1","NOT_ASSESSED"],["FIP","FIP-record-4","SCORE_AVAILABLE"],["TW","TW-TT-001","SCORE_AVAILABLE"],["AIV","EI08-AIV-D2-RELIEF","NOT_ASSESSED"],["TRANS","EI08-TRANS-D4","NOT_ASSESSED"],["CAV/FLASH","EI08-CAV-FLASH-1","SCORE_AVAILABLE"],["SBC","EI08-SBC-D5","SCORE_AVAILABLE"]];
 for(const [family,id,expected] of checks7){
  await bench(family,id);const identity=await caseId();assert.notEqual(identity,id);
  await label("Case name").fill("Review "+family);const j=await exportCase();checkReceipt(j,expected);
  assert.equal(j.case_context.id,identity);assert.equal(j.case_context.reference.id,id);assert.equal(j.benchmark.comparison_scope,"REFERENCE_REPRODUCTION_ONLY");assert.ok(j.benchmark.comparisons.some(x=>x.verdict==="Pass"&&x.reference_match==="Match"));
  assert.ok(await page.getByRole("table",{name:"Benchmark comparison"}).locator('[data-reference-match="Pass"]').count());assert.doesNotMatch(await page.getByRole("table",{name:"Benchmark comparison"}).textContent(),/\bPass\b/);
  if(expected==="NOT_ASSESSED")assert.match(await decision().textContent(),/LOF not assessed/);
  if(family==="AIV"||family==="TRANS"){await shot("reference-"+family);assert.match((await download("Export CSV")).toString(),/REFERENCE_REPRODUCTION_ONLY/);}
  await importCase(j);const k=await exportCase();assert.deepEqual(k.case_context,j.case_context);assert.equal(k.benchmark,undefined);assert.equal(k.result,null);assert.equal(k.assessment.current_result,false);assert.ok(await btn("Export CSV").isDisabled());assert.match(await ref(),/no active comparison/);
  await calc();const v=await exportCase();assert.deepEqual(v.result,j.result);assert.equal(v.input_sha256,j.input_sha256);roundtrips.push({family,id,caseId:identity,match:true,metadataPreserved:true,notAppliedOnImport:true});
 }
 // Legacy input source is not identity; imported benchmark is historical only.
 await page.getByRole("tab",{name:"FIT",exact:true}).click();
 await importCase({schema:"CFDEI-local-case/1",method:"FIT",inputs:{...profiles.FIT.reference,source:"OLD-REFERENCE-INPUT"},benchmark:{id:"HISTORICAL-FIXTURE"}});
 const legacy=await exportCase();assert.notEqual(legacy.case_context.id,"OLD-REFERENCE-INPUT");assert.equal(legacy.case_context.reference.id,"HISTORICAL-FIXTURE");assert.equal(legacy.benchmark,undefined);roundtrips.push({case:"legacy import",id:legacy.case_context.id});
 await bench("FIT","EI08-FIT-SUPPORT-L1");const benchmarkCaseId=await caseId();await label("Case name").fill("WT01 engineer review");
 // Keep active case identity while replacing benchmark geometry, and preserve original lineage.
 await label("Local method").selectOption("FIT");await btn("Use editable example").click();await label("Case name").fill("WT01 engineer review");
 const manualId=await caseId(),original=await readFile(join(process.env.CFDEI_UXML_SOURCE,"tests/fixtures/uxml-cii/WT01_C2.uxml"));
 assert.equal(createHash("sha256").update(original).digest("hex"),"1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c");
 await label("Import local UXML").setInputFiles({name:"WT01_C2.uxml",mimeType:"application/xml",buffer:original});await page.locator("[data-uxml-summary]").waitFor();
 const supportOption=await label("Geometry element").locator("option").filter({hasText:/SUPPORT · S-05/}).getAttribute("value");await label("Geometry element").selectOption(supportOption);
 const table=page.getByRole("table",{name:"All source restraint rows"});await table.waitFor();const primary=table.locator('[data-source-restraint-row="S-05:SUPPORT#0"]'),additional=table.locator('[data-source-restraint-row="S-05:SUPPORT#1"]');
 assert.equal(await primary.locator("[data-row-clearance]").getAttribute("data-row-clearance"),"null");assert.equal(await additional.locator("[data-row-clearance]").getAttribute("data-row-clearance"),"value");assert.match(await additional.textContent(),/3 mm/);assert.equal(await table.getByText("Engagement not inferred",{exact:true}).count(),2);
 const box1=await primary.boundingBox(),box2=await additional.boundingBox();assert.ok(box1&&box2&&box2.y+box2.height-box1.y<360);await table.scrollIntoViewIfNeeded();await shot("02-s05-both-source-rows");
 const firstSegment=await label("Geometry element").locator("option").filter({hasText:/PIPE.*straight/}).first().getAttribute("value");await label("Geometry element").selectOption(firstSegment);
 await page.getByRole("region",{name:"Geometry and Supports"}).getByRole("checkbox",{name:/explicitly adopt this length/}).check();await btn("Apply selected FIT span").click();await field("velocity_m_s").fill("5");await calc();const applied=await exportCase();
 assert.equal(applied.case_context.id,manualId);assert.equal(applied.case_context.name,"WT01 engineer review");assert.equal(applied.case_context.reference.kind,"preset");assert.equal(applied.case_context.geometry.sourceFile,"WT01_C2.uxml");assert.equal(applied.case_context.geometry.sourceSha256,applied.geometry_binding.span.sourceSha256);assert.equal(applied.benchmark,undefined);assert.notEqual(manualId,benchmarkCaseId);
 await btn("Save case").click();if(await btn("Replace previous case").count())await btn("Replace previous case").click();
 await btn("View local result").click();const result=page.getByRole("region",{name:"Local result"});assert.match(await result.locator("[data-case-identity]").textContent(),new RegExp(manualId));assert.match(await result.locator("[data-geometry-provenance]").textContent(),/WT01_C2.uxml/);await shot("03-current-case-provenance");await page.emulateMedia({media:"print"});assert.match(await result.getByLabel("Case identity and input provenance").textContent(),/not engineering qualified/i);assert.ok(await result.locator("[data-case-decision]").isVisible());await shot("04-print-provenance");await page.emulateMedia({media:"screen"});await btn("Return to inputs").click();
 await field("density_kg_m3").fill("");assert.equal(await field("density_kg_m3").inputValue(),"","Cleared density must be applied after returning from Results");await status().filter({hasText:"Inputs edited"}).waitFor();await btn("Calculate locally").click();try{await status().filter({hasText:"Review input"}).waitFor();}catch(e){await shot("failure-return-to-inputs");console.error("FIT invalid input witness",{density:await field("density_kg_m3").inputValue(),status:await status().textContent(),errors});throw e;}assert.equal(await decision().getAttribute("data-case-decision"),"no-current");assert.ok(await btn("Export CSV").isDisabled());roundtrips.push({case:"WT01 applied then invalidated",identity:manualId});
 await btn("Restore saved case").click();await calc();const restored=await exportCase();assert.equal(restored.case_context.id,manualId);assert.deepEqual(restored.case_context,applied.case_context);assert.deepEqual(restored.result,applied.result);roundtrips.push({case:"save restore",identity:manualId});
 await field("span_m").fill("0.8");const edited=await exportCase();assert.equal(edited.case_context.id,manualId);assert.equal(edited.geometry_binding,undefined);assert.deepEqual(edited.case_context.geometry,applied.case_context.geometry);assert.equal(edited.result,null);
 await btn("View local result").click();assert.match(await result.locator("[data-geometry-provenance]").textContent(),/Historical geometry.*not active/);assert.ok(await result.getByRole("button",{name:"Export local result CSV"}).isDisabled());await btn("Return to inputs").click();roundtrips.push({case:"manual geometry override retains history",identity:manualId});
 await importCase(applied);const final=await exportCase();assert.deepEqual(final.case_context,applied.case_context);assert.equal(final.result,null);roundtrips.push({case:"applied UXML JSON round trip",identity:manualId});
 assert.equal(roundtrips.length,12);
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const evidence={desktop:"1440x900",roundtrips,checks,sourceRows:true,staleCsvDisabled:true,notQualified:true,networkBlocked:blocked.length,pageErrors:errors.length};
 await writeFile(join(out,"r12-p0-browser.json"),JSON.stringify(evidence,null,2));console.log(JSON.stringify(evidence));
}finally{await ctx.close();await browser.close();}
