import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {chromium} from "playwright";
import {dfgPlan,readDfgInputs} from "../src/engineering/dfgFlow.ts";

const root=new URL("http://127.0.0.1:4274/CFDEI/");
const dist=new URL("../dist/",import.meta.url);
const files=new Set(["index.html","cfdei.webmanifest","pwa/icon-192.png","pwa/icon-512.png",...(await readdir(new URL("assets/",dist))).map(name=>"assets/"+name)]);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
try {
  const context=await browser.newContext({serviceWorkers:"block",viewport:{width:1440,height:900},acceptDownloads:true});
  const blocked=[],errors=[];
  await context.route("**/*",async route=>{
    const url=new URL(route.request().url()),relative=url.pathname.slice(root.pathname.length)||"index.html";
    if(url.origin!==root.origin||!url.pathname.startsWith(root.pathname)||!files.has(relative)){
      blocked.push(url.pathname);return route.abort();
    }
    const contentType={html:"text/html",js:"application/javascript",css:"text/css",webmanifest:"application/manifest+json",png:"image/png"}[relative.split(".").at(-1)];
    return route.fulfill({body:await readFile(new URL(relative,dist)),contentType});
  });
  const page=await context.newPage();
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto(root.href);
  const button=name=>page.getByRole("button",{name,exact:true});
  const tab=name=>page.getByRole("tab",{name,exact:true});
  const field=key=>page.locator('[data-field="'+key+'"]');
  const status=page.locator("[data-local-status]");
  const result=key=>page.locator('[data-result="'+key+'"]');
  const progress=page.getByRole("progressbar",{name:"Completed DFG steps"});
  const waits=async message=>status.filter({hasText:message}).waitFor();
  const load=async()=>{
    await page.getByLabel("Local method",{exact:true}).selectOption("DFG2D");
    await button("Use editable example").click();
  };
  const receipt=async()=>{
    const pending=page.waitForEvent("download");
    await button("Export JSON").click();
    return readFile(await (await pending).path());
  };
  const long=async()=>{
    await field("duration_s").fill("60");
    await field("cells_per_diameter").fill("30");
    await button("Run DFG reference").click();
    await waits("Running local worker");
    await progress.waitFor();
  };
  await tab("Advanced Diagnostics").click();
  await load();
  assert.match(await page.locator("[data-dfg-plan]").textContent(),/221 × 41.*2,000 steps/);
  await button("Load short preview").click();
  await button("Run DFG preview").click();
  await waits("Calculated");
  const bytes=await receipt(),preview=JSON.parse(bytes),pre= planFor(preview.inputs);
  assert.equal(preview.run_mode,"preview");
  assert.equal(preview.result.values.steps,pre.steps);
  assert.equal(preview.result.values.nx,pre.nx);
  assert.equal(preview.result.values.ny,pre.ny);
  assert.equal(preview.result.values.dt_s,pre.dt);
  const active=Number(await page.locator("[data-dfg-active]").getAttribute("data-dfg-active"));
  const solid=Number(await page.locator("[data-dfg-solid]").getAttribute("data-dfg-solid"));
  assert.equal(active,preview.result.values.fluid_cells);
  assert.equal(solid,preview.result.mesh.active.filter(n=>!n).length);
  assert.ok(preview.result.values.time_s>=preview.inputs.duration_s);
  assert.ok(pre.steps<=120);
  assert.match(await page.locator("[data-dfg-receipt]").textContent(),/Diagnostic preview/);
  await page.locator("[data-run-timing]").filter({hasText:"Result to render frame"}).waitFor();
  const timing=await page.locator("[data-run-timing]").textContent();

  await page.getByLabel("Import any local case JSON").setInputFiles({name:"preview.json",mimeType:"application/json",buffer:bytes});
  await page.getByText(/Imported history \(not rerun\)/).waitFor();
  assert.equal(await result("steps").count(),0);
  await button("Run DFG preview").waitFor();

  await load();await long();
  const cancelStart=performance.now();
  await button("Cancel worker").click();
  await waits("Cancelled; inputs retained");
  const cancelObservedMs=Number((performance.now()-cancelStart).toFixed(1));
  assert.equal(await field("duration_s").inputValue(),"60");
  assert.equal(await result("steps").count(),0);

  await long();
  await field("duration_s").fill(".12");
  await waits("Run cancelled after input edit");
  await field("sample_start_s").fill("0");
  await button("Run DFG reference").click();
  await waits("Calculated");
  const short=JSON.parse(await receipt()),shortPlan=planFor(short.inputs);
  assert.equal(short.run_mode,"reference");
  assert.equal(short.result.values.steps,shortPlan.steps);
  assert.equal(short.result.values.dt_s,shortPlan.dt);

  await button("Use editable example").click();await long();
  await tab("FIT").click();
  await button("Calculate locally").waitFor();
  await tab("Advanced Diagnostics").click();
  await waits("Previous browser run interrupted");
  assert.equal(await field("duration_s").inputValue(),"60");
  assert.equal(await result("steps").count(),0);
  await button("Run DFG reference").click();
  await progress.waitFor();
  await page.reload();
  await waits("Previous browser run interrupted");
  assert.equal(await field("duration_s").inputValue(),"60");
  assert.equal(await result("steps").count(),0);
  assert.deepEqual(errors,[]);
  assert.deepEqual(blocked,[]);
  console.log(JSON.stringify({verified:["shared preflight and actual step count","explicit preview vs reference","imported history not fresh","measured step progress","cancel","edit and immediate restart","tab switch","reload","no API"],previewSteps:pre.steps,shortReferenceSteps:shortPlan.steps,timing,cancelObservedMs}));
  await context.close();
}finally{await browser.close();}

function planFor(values){return dfgPlan(readDfgInputs(values));}
