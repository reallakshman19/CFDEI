// R13 UI-only vertical slice. Real packaged browser input, downloads and transactions.
import assert from "node:assert/strict";
import {readFile,mkdir,writeFile} from "node:fs/promises";
import {resolve,join} from "node:path";
import {pathToFileURL} from "node:url";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {profiles} from "../src/engineering/profiles.ts";
import {fit} from "../src/engineering/fit.ts";
import {project,withDigest} from "../src/engineering/project.ts";
import {normalizeGraph} from "../src/engineering/uxml/model.ts";
import {addSupport} from "../src/engineering/uxml/edit.ts";
const base=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/";
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","r13-fit");await mkdir(out,{recursive:true});
const upstream=process.env.CFDEI_UXML_SOURCE;assert.ok(upstream,"Set pinned UXML upstream");
const fixture=await readFile(join(upstream,"tests/fixtures/uxml-cii/WT01_C2.uxml"));
assert.equal(createHash("sha256").update(fixture).digest("hex"),"1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c");
const {toUxmlXml}=await import(pathToFileURL(join(upstream,"converters/uxml-cii/uxml-writer.js")));
const graph=JSON.parse(await readFile(new URL("../tests/fixtures/uxml/synthetic-straight.json",import.meta.url),"utf8"));
graph.anchors[1].point={x:0,y:0,z:0};graph.segments[0].length=200;
let draft=normalizeGraph(graph,{fileName:"r13-pair.uxml",sha256:"a".repeat(64),sizeBytes:0,profile:"UXML-TOPOLOGY-FULL",assumptions:[],unknownXml:[],synthetic:true},"r13-pair");
for(const stationMm of [25,125])draft=addSupport(draft,"P1:SEG",{kind:"GUIDE",stationMm,unilateral:false,gap:0});
const synthetic=Buffer.from(toUxmlXml(draft.graph));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
const context=await browser.newContext({serviceWorkers:"block",viewport:{width:1440,height:900},acceptDownloads:true});
const p=await context.newPage(),errors=[],blocked=[],checks=[];p.on("pageerror",e=>errors.push(e.message));
await context.route("**/*",r=>{const u=new URL(r.request().url());if(u.origin===new URL(base).origin&&u.pathname.startsWith("/CFDEI/")&&!u.pathname.includes("/api/"))return r.continue();blocked.push(u.href);return r.abort();});
const button=n=>p.getByRole("button",{name:n,exact:true}),field=k=>p.locator('[data-field="'+k+'"]'),hot=k=>p.locator('[data-scalar-hotspot="'+k+'"]'),label=n=>p.getByLabel(n,{exact:true});
const proposed=label("Proposed canvas value"),menu=()=>p.getByRole("menu"),review=()=>p.getByRole("region",{name:"Proposed geometry revision"});
const status=()=>p.locator("[data-local-status]");
const exportCase=async()=>{await button("Export JSON").waitFor();const e=p.waitForEvent("download");await button("Export JSON").click();return JSON.parse(await readFile(await(await e).path()));};
const calc=async()=>{await button("Calculate locally").click();await status().filter({hasText:"Calculated"}).waitFor();};
const upload=async(name,buffer)=>{await label("Import local UXML").setInputFiles({name,mimeType:"application/xml",buffer});await p.locator("[data-uxml-summary]").filter({hasText:name}).waitFor();};
const shot=async n=>p.screenshot({path:join(out,n+".png"),fullPage:false});
try{
 await p.goto(base);await hot("span_m").waitFor();
 assert.equal(await p.getByLabel("Case family",{exact:true}).count(),0);
 assert.equal(await p.getByRole("tab",{name:"FIT",exact:true}).getAttribute("aria-selected"),"true");
 assert.equal(await p.locator("[data-fit-workspace=yes]").count(),1);
 const blank=await exportCase();assert.deepEqual(blank.inputs,{});assert.equal(blank.result,null);await p.evaluate(()=>scrollTo(0,0));await shot("01-blank-canvas");
 await button("Use editable example").click();await calc();const initial=await exportCase(),oracle=await withDigest(project("FIT",profiles.FIT.reference,fit(profiles.FIT.reference),"Calculated"));
 assert.equal(initial.input_sha256,oracle.input_sha256);assert.equal(initial.canonical_input,oracle.canonical_input);assert.deepEqual(initial.result,oracle.result);checks.push("reference-canonical-and-numeric-parity");
 await p.evaluate(()=>scrollTo(0,0));
 const layout=await p.evaluate(()=>{const a=document.querySelector(".fit-canvas-pane").getBoundingClientRect(),b=document.querySelector(".fit-input-inspector").getBoundingClientRect();return{canvas:{x:a.x,y:a.y,width:a.width},inspector:{x:b.x,y:b.y,width:b.width},overflow:document.documentElement.scrollWidth>innerWidth+1};});
 assert.ok(layout.canvas.x<layout.inspector.x&&Math.abs(layout.canvas.y-layout.inspector.y)<5);assert.equal(layout.overflow,false);assert.ok(layout.canvas.y>=0&&layout.canvas.y<820,"Canvas start below initial desktop viewport");await shot("02-reference-split");
 // Right-click and keyboard context menu; closing restores exact trigger focus.
 await hot("span_m").click({button:"right"});await menu().waitFor();assert.equal(await menu().getByRole("menuitem").count(),2);await p.keyboard.press("Escape");assert.equal(await hot("span_m").evaluate(e=>e===document.activeElement),true);
 await hot("span_m").press("Shift+F10");await menu().waitFor();await menu().getByRole("menuitem",{name:"Edit exact value…"}).press("Enter");
 assert.equal(await proposed.evaluate(e=>e===document.activeElement),true);await proposed.fill("4");await shot("03-scalar-preview");
 assert.equal(await field("span_m").inputValue(),String(initial.inputs.span_m));await p.keyboard.press("Escape");
 assert.equal(await hot("span_m").evaluate(e=>e===document.activeElement),true);
 const cancel=await exportCase();assert.equal(cancel.input_sha256,initial.input_sha256);assert.deepEqual(cancel.result,initial.result);
 await hot("span_m").press("Enter");await proposed.fill("-5");assert.ok(await button("Apply scalar change").isDisabled());await button("Cancel scalar change").click();
 await hot("span_m").press("Enter");await button("Apply scalar change").click();assert.deepEqual((await exportCase()).result,initial.result);
 await hot("span_m").press("Enter");await proposed.fill("4");await button("Apply scalar change").click();assert.equal(await field("span_m").inputValue(),"4");
 const changed=await exportCase();assert.notEqual(changed.input_sha256,initial.input_sha256);assert.equal(changed.result,null);
 await button("Undo scalar edit").click();const restored=await exportCase();assert.equal(restored.input_sha256,initial.input_sha256);assert.equal(restored.result,null);
 await button("Redo scalar edit").click();assert.equal((await exportCase()).input_sha256,changed.input_sha256);
 await calc();assert.deepEqual((await exportCase()).result,fit({...profiles.FIT.reference,span_m:"4"}));checks.push("scalar-preview-cancel-noop-invalid-commit-undo-redo");
 // Display conversion is presentation-only; exact unchanged displayed value does not rewrite numeric input.
 await p.getByRole("checkbox",{name:/Engineering display units/}).check();const before=(await exportCase()).input_sha256;
 await hot("od_m").press("Enter");assert.equal(Number(await proposed.inputValue()),168.3);await button("Apply scalar change").click();assert.equal((await exportCase()).input_sha256,before);
 await hot("od_m").press("Shift+F10");await menu().getByRole("menuitem",{name:"Inspect input field"}).click();assert.equal(await field("od_m").evaluate(e=>e===document.activeElement),true);checks.push("display-and-focus-parity");
 // A new case with equal reference values cannot inherit previous case undo history.
 await button("Use editable example").click();assert.ok(await button("Undo scalar edit").isDisabled());assert.ok(await button("Redo scalar edit").isDisabled());
 // Real source fixture. Selection and view only preserve result and revision.
 await upload("WT01_C2.uxml",fixture);const row=p.locator('[data-support-row-id="S-05:SUPPORT#1"]');
 await row.press("Shift+F10");await menu().getByRole("menuitem",{name:"Inspect source / selection"}).click();
 const table=p.getByRole("table",{name:"All source restraint rows"});await table.waitFor();assert.match(await table.locator('[data-source-restraint-row="S-05:SUPPORT#1"]').textContent(),/3 mm/);
 assert.match(await table.locator('[data-source-restraint-row="S-05:SUPPORT#0"]').textContent(),/null/);
 await label("Support display zoom").selectOption("2");await button("Pan view").click();const viewport=p.getByRole("region",{name:"Scrollable piping geometry viewport"});await viewport.scrollIntoViewIfNeeded();
 const r=await viewport.boundingBox(),beforeScroll=await viewport.evaluate(e=>e.scrollLeft);
 await p.mouse.move(r.x+r.width*.65,r.y+r.height*.5);await p.mouse.down();await p.mouse.move(r.x+r.width*.25,r.y+r.height*.5,{steps:8});await p.mouse.up();assert.ok(await viewport.evaluate(e=>e.scrollLeft)>beforeScroll);
 await button("Pan view").click();await button("Fit geometry").click();assert.equal(await label("Support display zoom").inputValue(),"1");
 assert.match(await p.locator("[data-uxml-summary]").textContent(),/revision 0/);await shot("04-wt01-source-row");checks.push("real-source-row-and-view-invariance");
 // Two accepted stations selected directly on the synthetic drawing.
 await upload("r13-pair.uxml",synthetic);const rows=p.locator("[data-support-row-id]");assert.equal(await rows.count(),2);
 for(const [i,name] of [[0,"Set as span start"],[1,"Set as span end"]]){await rows.nth(i).press("Shift+F10");await menu().getByRole("menuitem",{name}).click();}
 assert.equal(await label("FIT span basis").inputValue(),"pair");assert.equal(Number(await p.locator("[data-selected-span]").getAttribute("data-selected-span")),100);
 assert.ok(await button("Apply selected FIT span").isDisabled());await p.locator("[data-selected-span]").scrollIntoViewIfNeeded();await shot("05-pair-preview");
 await p.getByRole("checkbox",{name:/explicitly adopt this length/}).check();await button("Apply selected FIT span").click();
 assert.equal(Number((await exportCase()).geometry_binding.span.spanMm),100);await calc();const bound=await exportCase();assert.equal(bound.geometry_binding.stale,false);
 // An endpoint action opens an exact supported editor, without silently extending geometry.
 await p.getByRole("button",{name:"EP2 endpoint actions",exact:true}).press("Shift+F10");await menu().getByRole("menuitem",{name:"Review endpoint extension…"}).click();
 assert.equal(await label("Extension endpoint").inputValue(),"EP2");assert.match(await p.locator("[data-uxml-summary]").textContent(),/revision 0/);
 // Open a draft dimension editor with the visible selected-object menu.
 await button("Geometry actions ⋮").click();await menu().getByRole("menuitem",{name:"Edit draft dimensions…"}).click();
 await label("Draft OD (mm)").fill("110");await button("Preview draft dimensions").click();await review().waitFor();
 assert.match(await p.locator("[data-uxml-summary]").textContent(),/revision 0/);assert.equal((await exportCase()).input_sha256,bound.input_sha256);await review().scrollIntoViewIfNeeded();await shot("06-geometry-preview");
 await button("Cancel geometry change").click();assert.equal((await exportCase()).geometry_binding.stale,false);
 await button("Preview draft dimensions").click();await review().waitFor();await button("Apply geometry change").click();
 await p.locator('[data-geometry-binding="stale"]').waitFor();assert.equal((await exportCase()).result,null);assert.ok(await button("Calculate locally").isDisabled());
 await button("Undo geometry edit").click();await p.locator("[data-uxml-summary]").filter({hasText:"revision 2"}).waitFor();
 assert.ok(await button("Calculate locally").isDisabled(),"Undo must not re-adopt a previous span");
 await button("Redo geometry edit").click();await p.locator("[data-uxml-summary]").filter({hasText:"revision 3"}).waitFor();
 const event=p.waitForEvent("download");await button("Download original UXML").click();assert.deepEqual(await readFile(await(await event).path()),synthetic);
 await label("Draft OD (mm)").fill("115");await button("Preview draft dimensions").click();await review().waitFor();
 await button("Use editable example").click();await review().waitFor({state:"detached"});assert.match(await p.locator("[data-uxml-summary]").textContent(),/revision 3/);
 checks.push("context-pair-explicit-adoption-draft-cancel-commit-undo-redo-original");
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 const report={checks,layout,referenceDigest:initial.input_sha256,changedDigest:changed.input_sha256,pairMm:100,revisionAfterRedo:3,blocked:blocked.length,pageErrors:errors.length,humanTrial:false};
 await writeFile(join(out,"r13-fit-desktop.json"),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await context.close();await browser.close();}
