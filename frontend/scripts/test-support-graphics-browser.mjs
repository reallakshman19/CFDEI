import assert from "node:assert/strict";
import {readFile,readdir,mkdir} from "node:fs/promises";
import {pathToFileURL} from "node:url";
import path from "node:path";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
import {normalizeGraph} from "../src/engineering/uxml/model.ts";
import {addSupport} from "../src/engineering/uxml/edit.ts";
const upstream=process.env.CFDEI_UXML_SOURCE;assert.ok(upstream,"Set pinned UXML source checkout");
const fixture=await readFile(path.join(upstream,"tests/fixtures/uxml-cii/WT01_C2.uxml"));
assert.equal(createHash("sha256").update(fixture).digest("hex"),"1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c");
const {fromUxmlXml}=await import(pathToFileURL(path.join(upstream,"vendor/from-uxml-xml.js")));
const {toUxmlXml}=await import(pathToFileURL(path.join(upstream,"converters/uxml-cii/uxml-writer.js")));
const root=new URL("http://127.0.0.1:4282/CFDEI/"),dist=new URL("../dist/",import.meta.url),files=new Set(["index.html","cfdei.webmanifest","pwa/icon-192.png","pwa/icon-512.png",...(await readdir(new URL("assets/",dist))).map(n=>"assets/"+n)]);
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
 const btn=name=>page.getByRole("button",{name,exact:true}),label=name=>page.getByLabel(name,{exact:true}),tab=name=>page.getByRole("tab",{name,exact:true});
 const panel=page.getByRole("region",{name:"Geometry and Supports"});
 const upload=async(name,bytes)=>{await label("Import local UXML").setInputFiles({name,mimeType:"application/xml",buffer:bytes});await page.locator("[data-uxml-summary]").waitFor();};
 const download=async(name)=>{const p=page.waitForEvent("download");await btn(name).click();return readFile(await(await p).path());};
 return {page,context,btn,label,tab,panel,upload,download};
}
try{
 const {page,context,btn,label,tab,panel,upload,download}=await setup();
 await btn("Use editable example").click();await upload("WT01_C2.uxml",fixture);
 const svg=page.getByRole("group",{name:"Isometric normalized UXML piping geometry"});
 assert.equal(await svg.locator("[data-support-id]").count(),11);assert.equal(await svg.locator("[data-support-row-id]").count(),12);
 for(const [family,count] of [["REST",4],["GUIDE",3],["ANCHOR",3],["LINE_STOP",1],["SPRING_CAN",1]])assert.equal(await svg.locator('[data-family="'+family+'"]').count(),count,family);
 assert.equal(await svg.locator('[data-geometry-status="visual-corner-only"]').count(),4);
 assert.ok(await svg.locator("text").filter({hasText:"S-05"}).isVisible());
 await panel.getByRole("checkbox",{name:/explicitly adopt this length/}).check();await btn("Apply selected FIT span").click();await btn("Calculate locally").click();await page.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor();
 // The keyboard-operable native selector and graphic row mark the same source support.
 const element=label("Geometry element");await element.focus();assert.equal(await element.evaluate(x=>x===document.activeElement),true);await element.selectOption("S-05");
 const inspector=page.getByRole("region",{name:"Selected support source and engineering review"});
 await inspector.locator("[data-support-host-state=accepted]").waitFor();
 assert.equal(await inspector.locator("[data-gap-state]").getAttribute("data-gap-state"),"null");
 await label("Source restraint row").selectOption("S-05:SUPPORT#1");
 assert.match(await inspector.locator("[data-gap-state]").textContent(),/3 mm/);
 assert.equal(await svg.locator('[data-support-row-id="S-05:SUPPORT#1"]').getAttribute("data-selected"),"true");
 await page.getByText("Explicit engineering restraint review (P4 input only)",{exact:true}).click();
 // An explicit global Z direction is out of plane for this horizontal guide.
 await label("Transverse X").fill("0");await label("Transverse Y").fill("0");await label("Transverse Z").fill("1");
 await label("Equivalent restraint condition").selectOption("pinned-translation");
 await label("Basis for equivalent operating condition").fill("Synthetic review only: assume equivalent bilateral engagement at selected operating state.");
 await inspector.getByRole("checkbox",{name:/explicitly adopt an equivalent bilateral/}).check();
 await btn("Review equivalent restraint").click();await page.locator("[data-support-review-error]").filter({hasText:/out of the selected bending plane|orthogonal/}).waitFor();
 await inspector.getByRole("button",{name:/Choose source axis 1/}).click();await btn("Review equivalent restraint").click();await page.locator('[data-engineering-review="user-reviewed-equivalent"]').waitFor();
 const review=JSON.parse(await download("Export restraint review JSON"));assert.equal(review.review.geometryRevision,0);assert.equal(review.review.rowId,"S-05:SUPPORT#1");assert.equal(review.review.dofs.length,1);assert.equal(review.review.state,"user-reviewed-equivalent");assert.ok(!("modeHz" in review.review));
 // An edited review basis immediately hides the previous receipt, even before effects flush.
 await label("Basis for equivalent operating condition").fill("Updated explicit operating basis; must re-review.");
 assert.equal(await page.locator("[data-engineering-review]").count(),0);
 assert.equal(await btn("Export restraint review JSON").count(),0);
 await btn("Review equivalent restraint").click();await page.locator('[data-engineering-review="user-reviewed-equivalent"]').waitFor();
 await btn("Plan").click();const plan=page.getByRole("group",{name:"Plan normalized UXML piping geometry"});assert.ok(await plan.locator('[data-end-on="toward"]').count()>0);
 await btn("Elevation").click();await page.getByRole("group",{name:"Elevation normalized UXML piping geometry"}).waitFor();
 await btn("Isometric").click();await label("Support display zoom").selectOption("1.25");await label("Support labels").uncheck();
 assert.equal(await page.locator("[data-engineering-review]").count(),1);assert.equal(await page.locator('[data-geometry-binding="current"]').count(),1);assert.match(await page.locator("[data-uxml-summary]").textContent(),/revision 0/);
 await label("Support display zoom").selectOption("1");await label("Support labels").check();
 await page.screenshot({path:evidence+"/p3-support-review.png",fullPage:true});
 // Canonical draft quantity edit is explicit and invalidates both engineering review and FIT binding.
 await page.getByText("Override physical gap / stiffness in this draft",{exact:true}).click();await label("Draft support gap mm").fill("0");await label("Draft support stiffness N/mm").fill("0");await inspector.getByRole("checkbox",{name:/Explicitly replace this row/}).check();await btn("Preview support quantity override").click();await btn("Apply geometry change").click();
 await page.locator("[data-uxml-summary]").filter({hasText:"revision 1"}).waitFor();assert.equal(await page.locator("[data-engineering-review]").count(),0);assert.equal(await page.locator('[data-geometry-binding="stale"]').count(),1);assert.ok(await btn("Calculate locally").isDisabled());
 assert.equal(await inspector.locator("[data-gap-state]").getAttribute("data-gap-state"),"zero");assert.equal(await inspector.locator("[data-stiffness-state]").getAttribute("data-stiffness-state"),"zero");
 // Same source support model observed in FIP/TW without applying scalar or solver input.
 for(const name of ["FIP","TW"]){await tab(name).click();await page.getByText("Shared support geometry (read-only)",{exact:true}).click();const shared=page.locator("details[aria-label='Shared support geometry reference']");await shared.locator("[data-shared-geometry-revision]").filter({hasText:"revision 1"}).waitFor();assert.equal(await shared.locator("[data-support-id]").count(),11);assert.equal(await shared.locator("[data-support-row-id]").count(),12);assert.equal(await shared.getByRole("button",{name:"Apply selected FIT span"}).count(),0);}
 await tab("FIT").click();await page.locator("[data-uxml-summary]").filter({hasText:"revision 1"}).waitFor();
 await btn("Save geometry draft").click();await page.locator("[data-uxml-status]").filter({hasText:"saved on this browser"}).waitFor();
 await page.reload();await btn("Restore geometry draft").click();await page.locator("[data-uxml-summary]").filter({hasText:"revision 1"}).waitFor();assert.deepEqual(await download("Download original UXML"),fixture);
 await context.close();

 // Ambiguous source host and explicit inch-valued gap remain auditable and no solver mapping is possible.
 const p=await setup(),graph=fromUxmlXml(fixture.toString("utf8"));const raw=graph.supports.find(s=>s.id==="S-01:SUPPORT");raw.hostCandidates.push({...raw.hostCandidates[0]});raw.restraint.gap=.125;raw.restraint.gapUnit="in";
 await p.upload("ambiguous-synthetic.uxml",Buffer.from(toUxmlXml(graph)));await p.label("Geometry element").selectOption("S-01");
 const ins=p.page.getByRole("region",{name:"Selected support source and engineering review"});
 assert.equal(await ins.locator("[data-support-host-state]").getAttribute("data-support-host-state"),"unresolved");
 assert.match(await ins.locator("[data-gap-state]").textContent(),/3.175 mm/);
 assert.equal(await p.page.locator('[data-support-id="S-01:SUPPORT"] [data-graphic-role="WARNING"]').count(),1);
 await p.page.getByText("Explicit engineering restraint review (P4 input only)",{exact:true}).click();await p.page.locator("[data-mapping-blocked]").waitFor();
 assert.equal(await p.btn("Review equivalent restraint").count(),0);await p.context.close();
 // Independently labelled synthetic gallery exercises SVG families that the
 // real fixture does not contain. No imported support type is invented.
 const sg=JSON.parse(await readFile(new URL("../tests/fixtures/uxml/synthetic-straight.json",import.meta.url),"utf8"));sg.anchors[1].point={x:1000,y:0,z:0};sg.segments[0].length=1200;
 const source={fileName:"synthetic-gallery.uxml",sha256:"b".repeat(64),sizeBytes:0,profile:"UXML-TOPOLOGY-FULL",assumptions:[],unknownXml:[],synthetic:true};
 let synthetic=normalizeGraph(sg,source,"gallery");
 const declarations=[
   ["HOLDDOWN",{kind:"HOLDDOWN",frame:"GLOBAL",direction:"Z",unilateral:false,gap:0}],
   ["RESTRAINT",{kind:"RESTRAINT",frame:"GLOBAL",direction:"X-",unilateral:true,gap:5}],
   ["SPRING_HANGER",{kind:"SPRING_HANGER",frame:"GLOBAL",direction:"Z",unilateral:false,gap:0}],
   ["SINGLE_AXIS",{kind:"SINGLE_AXIS",frame:"GLOBAL",direction:"Y",unilateral:false}],
   ["VENDOR_UNKNOWN",{kind:"VENDOR_UNKNOWN",frame:"GLOBAL",direction:"Z",unilateral:true}],
 ];
 for(const [i,[kind,restraint]] of declarations.entries()){synthetic=addSupport(synthetic,"P1:SEG",{kind:"REST",stationMm:150+i*200,unilateral:true});const g=structuredClone(synthetic.graph),q=g.supports.at(-1);q.supportKind=kind;q.restraint=restraint;synthetic=normalizeGraph(g,source,"gallery",synthetic.revision);}
 const gallery=await setup();await gallery.upload("synthetic-gallery.uxml",Buffer.from(toUxmlXml(synthetic.graph)));
 const gsvg=gallery.page.getByRole("group",{name:"Isometric normalized UXML piping geometry"});
 assert.equal(await gsvg.locator('[data-family="HOLDDOWN"] [data-graphic-role^="HOLDDOWN_"]').count(),2);
 assert.equal(await gsvg.locator('[data-family="AXIS_SIGNED"] [data-graphic-role="SIGNED_REACTION"]').count(),1);
 assert.equal(await gsvg.locator('[data-family="SPRING_HANGER"] [data-spring-warning="true"]').count(),1);
 assert.equal(await gsvg.locator('[data-family="SINGLE_AXIS_WARNING"] [data-graphic-role="UNRESOLVED_AXIS"]').count(),1);
 assert.equal(await gsvg.locator('[data-family="UNKNOWN"] [data-graphic-role="WARNING"]').count(),1);
 const signed=synthetic.supports[1];await gallery.label("Geometry element").selectOption(signed.componentId);
 assert.equal(await gallery.page.locator("[data-reaction-direction]").textContent(),"(-1, 0, 0)");
 assert.equal(await gallery.page.locator("[data-blocked-direction]").textContent(),"(1, 0, 0)");
 await gallery.page.screenshot({path:evidence+"/p3-synthetic-support-gallery.png",fullPage:true});await gallery.context.close();
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({desktop:"1440x900",supportRecords:11,restraintRows:12,views:["Plan","Elevation","Isometric"],linkedSelection:true,revisionInvalidatesReview:true,projectionKeepsReview:true,sharedViews:["FIP","TW"],explicitReviewOnly:true,ambiguousHostBlocked:true,inchGapMm:3.175,syntheticSvgFamilies:5,apiRequests:0,solver:"not exercised in P3 test"}));
}finally{await browser.close();}
