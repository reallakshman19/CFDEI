import assert from "node:assert/strict";
import {readFile,readdir,mkdir} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {fit} from "../src/engineering/fit.ts";
const upstream=process.env.CFDEI_UXML_SOURCE;
assert.ok(upstream,"Set CFDEI_UXML_SOURCE to pinned 3D_Converters checkout");
const {fromUxmlXml}=await import(pathToFileURL(path.join(upstream,"vendor/from-uxml-xml.js")));
const {toUxmlXml}=await import(pathToFileURL(path.join(upstream,"converters/uxml-cii/uxml-writer.js")));
const {validateUxmlDocument}=await import(pathToFileURL(path.join(upstream,"vendor/UxmlValidationGate.js")));
const fixture=await readFile(path.join(upstream,"tests/fixtures/uxml-cii/WT01_C2.uxml"));
assert.equal(createHash("sha256").update(fixture).digest("hex"),"1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c");
const syntheticGraph=JSON.parse(await readFile(new URL("../tests/fixtures/uxml/synthetic-straight.json",import.meta.url),"utf8"));
const synthetic=Buffer.from(toUxmlXml(syntheticGraph));
const root=new URL("http://127.0.0.1:4280/CFDEI/"),dist=new URL("../dist/",import.meta.url),files=new Set(["index.html","cfdei.webmanifest","pwa/icon-192.png","pwa/icon-512.png",...(await readdir(new URL("assets/",dist))).map(n=>"assets/"+n)]);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]}),blocked=[],errors=[];
const evidence=process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence";await mkdir(evidence,{recursive:true});
async function setup(){
 const context=await browser.newContext({serviceWorkers:"block",viewport:{width:1440,height:900},acceptDownloads:true});
 await context.route("**/*",async route=>{
  const url=new URL(route.request().url()),rel=url.pathname.slice(root.pathname.length)||"index.html";
  if(url.origin===root.origin&&url.pathname.startsWith(root.pathname)&&files.has(rel))return route.fulfill({body:await readFile(new URL(rel,dist)),contentType:{html:"text/html",js:"application/javascript",css:"text/css",webmanifest:"application/manifest+json",png:"image/png"}[rel.split(".").at(-1)]});
  blocked.push(url.pathname);return route.abort();
 });
 const page=await context.newPage();page.on("pageerror",e=>errors.push(e.message));await page.goto(root.href);
 const btn=name=>page.getByRole("button",{name,exact:true}),field=key=>page.locator('[data-field="'+key+'"]'),label=name=>page.getByLabel(name,{exact:true});
 const panel=page.getByRole("region",{name:"Geometry and Supports"});
 const upload=async(name,bytes)=>{await label("Import local UXML").setInputFiles({name,mimeType:"application/xml",buffer:bytes});};
 const download=async(name)=>{const p=page.waitForEvent("download");await btn(name).click();return readFile(await(await p).path());};
 const choose=async id=>label("Geometry element").selectOption(id);
 const waitSummary=async re=>page.locator("[data-uxml-summary]").filter({hasText:re}).waitFor();
 return {page,context,btn,field,label,panel,upload,download,choose,waitSummary};
}
const near=(a,b)=>assert.ok(Math.abs(Number(a)-b)<1e-8,`${a} != ${b}`);
try{
 const {page,context,btn,field,label,panel,upload,download,waitSummary}=await setup();
 await btn("Use editable example").click();await field("velocity_m_s").fill("5");
 const start=performance.now();await upload("WT01_C2.uxml",fixture);await waitSummary(/36 components · 69 anchors · 55 ports · 32 segments · 11 supports/);const importMs=performance.now()-start;
 assert.match(await panel.textContent(),/AXES_NOT_STATED/);
 assert.equal(await page.locator('[data-geometry-status="visual-corner-only"]').count(),4);
 assert.equal(await page.locator("[data-support-id]").count(),11);
 for(const view of ["Plan","Elevation","Isometric"]){await btn(view).click();await page.getByRole("group",{name:view+" normalized UXML piping geometry"}).waitFor();}
 assert.ok(await btn("Apply selected FIT span").isDisabled());await panel.getByRole("checkbox",{name:/explicitly adopt this length/}).check();await btn("Apply selected FIT span").click();
 near(await field("od_m").inputValue(),.2191);near(await field("wall_m").inputValue(),.00818);near(await field("id_m").inputValue(),.20274);near(await field("span_m").inputValue(),.7508);assert.equal(await field("fn_hz").inputValue(),"");
 await btn("Calculate locally").click();await page.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor();
 const expected=fit({units:"SI",od_m:.2191,wall_m:.00818,id_m:.20274,span_m:.7508,phase:"liquid",density_kg_m3:1000,velocity_m_s:5,fn_hz:2}).values.governing_lof;
 assert.ok(Math.abs(Number(await page.locator('[data-result="governing_lof"]').textContent())-Number(expected))<1e-6);
 assert.equal(await page.locator('[data-result="support"]').textContent(),"stiff");
 await page.screenshot({path:evidence+"/p2-real-geometry.png",fullPage:true});
 const caseJson=JSON.parse(await download("Export JSON"));assert.equal(caseJson.geometry_binding.span.sourceSha256,createHash("sha256").update(fixture).digest("hex"));assert.equal(caseJson.geometry_binding.stale,false);
 await label("Input units").selectOption("US");near(await field("od_m").inputValue(),.2191/.0254);await label("Input units").selectOption("SI");near(await field("span_m").inputValue(),.7508);assert.equal(await page.locator('[data-geometry-binding="current"]').count(),1);
 await page.getByText("Edit straight dimensions",{exact:true}).click();await label("Draft OD (mm)").fill("220");await btn("Preview draft dimensions").click();await btn("Apply geometry change").click();await waitSummary(/revision 1/);
 assert.ok(await btn("Calculate locally").isDisabled());assert.equal(await page.locator("[data-result]").count(),0);await page.locator('[data-geometry-binding="stale"]').waitFor();assert.ok(await btn("Export edited UXML").isDisabled());await page.locator("[data-uxml-export-lock]").waitFor();
 assert.deepEqual(await download("Download original UXML"),fixture);
 const json=JSON.parse(await download("Export geometry draft JSON"));assert.equal(json.components.find(c=>c.id===caseJson.geometry_binding.span.segmentId.split(":SEG")[0]).section.odMm,220);assert.equal(json.source.sha256,caseJson.geometry_binding.span.sourceSha256);
 await btn("Save geometry draft").click();await page.locator("[data-uxml-status]").filter({hasText:"saved on this browser"}).waitFor();
 for(const [name,data,reason] of [
  ["bad.uxml",Buffer.from("<UXML>"),"XML_INVALID"],
  ["dtd.uxml",Buffer.from('<!DOCTYPE UXML [<!ENTITY p "x">]><UXML/>'),"XML_DTD_FORBIDDEN"],
  ["large.uxml",Buffer.alloc(10*1024*1024+1,65),"FILE_SIZE"],
  ["bad-json.uxml",Buffer.from(synthetic.toString("utf8").replace(/<Header data="[^"]*"/,'<Header data="{oops"')),"JSON_INVALID"],
 ]){await upload(name,data);await page.locator("[data-uxml-error]").filter({hasText:reason}).waitFor();await waitSummary(/revision 1/);}
 await page.reload();await page.locator('[data-geometry-binding="stale"]').waitFor();assert.ok(await btn("Calculate locally").isDisabled());
 await btn("Restore geometry draft").click();await waitSummary(/revision 1/);assert.deepEqual(await download("Download original UXML"),fixture);
 await field("fn_hz").fill("2.1");await panel.getByRole("checkbox",{name:/explicitly adopt this length/}).check();await btn("Apply selected FIT span").click();near(await field("od_m").inputValue(),.22);assert.equal(await field("fn_hz").inputValue(),"2.1");assert.ok(await btn("Calculate locally").isEnabled());
 await context.close();

 // A separate profile proves editable writer semantics using a synthetic graph, not the real fixture or its original bytes.
 const s=await setup();await s.upload("synthetic-straight.uxml",synthetic);await s.waitSummary(/1 components · 2 anchors · 2 ports · 1 segments/);
 await s.page.getByText("Edit straight dimensions",{exact:true}).click();await s.label("Draft OD (mm)").fill("110");await s.label("Draft length (mm)").fill("150");await s.btn("Preview draft dimensions").click();await s.btn("Apply geometry change").click();await s.waitSummary(/revision 1/);
 await s.page.getByText("Add or move a source support",{exact:true}).click();
 await s.label("Support station from EP1 (mm)").fill("25");await s.label("Gap (mm; blank or null allowed)").fill("0");await s.label("Stiffness (N/mm; blank or null allowed)").fill("null");await s.btn("Preview add support").click();await s.btn("Apply geometry change").click();await s.waitSummary(/1 supports · revision 2/);
 const supportId=await s.label("Existing support to move").locator("option").nth(1).getAttribute("value");await s.label("Existing support to move").selectOption(supportId);await s.label("Support station from EP1 (mm)").fill("50");await s.btn("Preview support move").click();await s.btn("Apply geometry change").click();await s.waitSummary(/revision 3/);
 await s.label("Support station from EP1 (mm)").fill("125");await s.label("Draft support kind").selectOption("GUIDE");await s.btn("Preview add support").click();await s.btn("Apply geometry change").click();await s.waitSummary(/2 supports · revision 4/);
 await s.label("FIT span basis").selectOption("pair");await s.label("First support").selectOption({index:1});assert.ok(await s.btn("Apply selected FIT span").isDisabled());await s.label("Second support").selectOption({index:2});await s.panel.getByRole("checkbox",{name:/explicitly adopt this length/}).check();await s.btn("Apply selected FIT span").click();near(await s.field("span_m").inputValue(),.075);
 await s.page.getByText("Add straight, elbow or branch at a free endpoint",{exact:true}).click();await s.label("Extension length (mm)").fill("300");await s.btn("Preview straight extension").click();await s.btn("Apply geometry change").click();await s.waitSummary(/4 components.*revision 5/);assert.ok(await s.btn("Calculate locally").isDisabled());
 const edited=await s.download("Export edited UXML"),read=fromUxmlXml(edited.toString("utf8"));assert.deepEqual(validateUxmlDocument(read).blockers,[]);assert.equal(read.components[0].derived.engineeringGeometry.odMm,110);assert.equal(read.supports[0].hostCandidates[0].stationMm,50);assert.equal(read.supports[0].restraint.gap,0);assert.equal(read.supports[0].restraint.stiffness,null);assert.equal(read.segments.at(-1).length,300);
 await s.btn("Undo geometry edit").click();await s.waitSummary(/3 components.*revision 6/);
 await s.context.close();
 // Independent arc and tee authoring profiles and receiver checks.
 for(const type of ["elbow","tee"]){
   const u=await setup();await u.upload("synthetic-straight.uxml",synthetic);await u.waitSummary(/revision 0/);
   await u.page.getByText("Add straight, elbow or branch at a free endpoint",{exact:true}).click();
   await u.btn(type==="elbow"?"Preview elbow":"Preview branch tee").click();await u.btn("Apply geometry change").click();await u.waitSummary(/2 components.*revision 1/);
   const id=await u.label("Geometry element").locator("option").nth(1).getAttribute("value");await u.choose(id);
   await u.page.getByText(type==="elbow"?/Verified centerline arc radius/:/Branch physical OD/).waitFor();
   const r=fromUxmlXml((await u.download("Export edited UXML")).toString("utf8"));assert.deepEqual(validateUxmlDocument(r).blockers,[]);assert.equal(r.components[1].normalizedType,type==="elbow"?"ELBOW":"TEE");
   await u.context.close();
 }
 const unknown=await setup();await unknown.upload("unknown.uxml",Buffer.from(synthetic.toString("utf8").replace("</UXML>",'<Unknown><Item data="{&quot;id&quot;:&quot;unmapped&quot;}"/></Unknown></UXML>')));await unknown.waitSummary(/revision 0/);await unknown.page.locator("[data-uxml-export-lock]").waitFor();assert.ok(await unknown.btn("Export edited UXML").isDisabled());assert.ok(await unknown.btn("Apply selected FIT span").isDisabled());await unknown.context.close();
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({desktop:"1440x900",realFixtureBytes:fixture.length,importMs,fitLof:expected,checkedOriginalDigest:true,invalidBrowserImports:4,syntheticReceiverJourneys:3,staleGeometryGuard:true,unknownXmlLocked:true,apiRequests:0,modalSolver:"not exercised in P2 test"}));
}finally{await browser.close();}
