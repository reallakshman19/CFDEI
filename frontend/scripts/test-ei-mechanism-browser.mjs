import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {chromium} from "playwright";

const base=new URL(process.env.CFDEI_TEST_URL??"http://127.0.0.1:4274/CFDEI/");
const dist=new URL("../dist/",import.meta.url);
const files=new Set(["index.html","cfdei.webmanifest","pwa/icon-192.png","pwa/icon-512.png",...(await readdir(new URL("assets/",dist))).map(name=>"assets/"+name)]);
const executablePath=process.env.CHROMIUM_EXECUTABLE;
const browser=await chromium.launch({executablePath,args:["--no-sandbox","--disable-dev-shm-usage"]});
const cases=[
 ["FIT","EI08-FIT-SUPPORT-L1","support","stiff"],["FIP","FIP-record-4","lof","1"],
 ["TW","TW-TT-001","lof","0.29"],["AIV","EI08-AIV-D2-RELIEF","source_pwl_db"],
 ["TRANS","EI08-TRANS-D4","joukowsky_dp_pa"],["CAV/FLASH","EI08-CAV-FLASH-1","historical_candidate_lof","0.7"],
 ["SBC","EI08-SBC-D5","lof","0.66"],
];
try{
  for(const width of (process.env.CFDEI_DESKTOP_ONLY==="1"?[1440]:[1440,390])){
    const context=await browser.newContext({serviceWorkers:"block",viewport:{width,height:900},acceptDownloads:true});
    const page=await context.newPage(),blocked=[],errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await context.route("**/*",async route=>{
      const url=new URL(route.request().url());
      const relative=url.pathname.slice(base.pathname.length)||"index.html";
      if(url.origin===base.origin&&url.pathname.startsWith(base.pathname)&&files.has(relative)){
        if(process.env.CFDEI_TEST_URL)return route.continue();
        const extension=relative.split(".").at(-1);
        const contentType={html:"text/html",js:"application/javascript",css:"text/css",webmanifest:"application/manifest+json",png:"image/png"}[extension];
        return route.fulfill({body:await readFile(new URL(relative,dist)),contentType});
      }
      blocked.push(url.pathname);
      return route.abort();
    });
    await page.goto(base.href);
    const choose=name=>page.getByRole("tab",{name,exact:true}).click();
    const button=name=>page.getByRole("button",{name,exact:true});
    const field=key=>page.locator('[data-field="'+key+'"]');
    const comparison=page.getByRole("table",{name:"Benchmark comparison"});
    for(const [tab,id,key,target] of cases){
      await page.getByRole("tab",{name:tab,exact:true}).click();
      await button("Open a benchmark").click();
      assert.equal(await page.getByLabel("Local benchmark",{exact:true}).evaluate(el=>el===document.activeElement),true);
      await page.getByLabel("Local benchmark",{exact:true}).selectOption(id);
      await button("Load benchmark").click();
      assert.equal(await page.locator("[data-result]").count(),0);
      await button("Calculate locally").click();
      const cell=page.locator('[data-result="'+key+'"]');
      await cell.waitFor();
      if(target!==undefined){const shown=(await cell.textContent()).trim(); assert.equal(Number.isNaN(Number(target))?shown:Number(shown),Number.isNaN(Number(target))?target:Number(target),id);}
      if(tab==="CAV/FLASH"){assert.equal((await page.locator('[data-result="disposition"]').textContent()).trim(),"REVIEW_REQUIRED");}
      assert.ok((await comparison.textContent()).includes("Match"),id);assert.ok(await comparison.locator('[data-reference-match="Pass"]').count(),id);
      assert.doesNotMatch(await comparison.textContent(),/Outside tolerance|Unavailable|Different/,id);
    }
    await choose("FIT");
    assert.equal(await field("span_m").inputValue(),"3.93284");
    let download=page.waitForEvent("download");
    await button("Export JSON").click();
    const body=JSON.parse(await readFile(await (await download).path(),"utf-8"));
    assert.equal(body.benchmark.id,"EI08-FIT-SUPPORT-L1");
    assert.equal(body.benchmark.comparisons[0].verdict,"Pass");
    download=page.waitForEvent("download");
    await button("Export CSV").click();
    assert.match(await readFile(await (await download).path(),"utf-8"),/"comparison","support"/);
    await field("span_m").fill("3.93384");
    await choose("TW");
    await choose("FIT");
    assert.equal(await field("span_m").inputValue(),"3.93384");
    assert.equal(await page.locator("[data-result]").count(),0);
    await page.reload();
    assert.equal(await field("span_m").inputValue(),"3.93384");
    for(const id of ["MECH","REC","RS"]){
      await choose(id);
      assert.match(await page.getByRole("tabpanel").textContent(),/Reference only/);
      assert.equal(await button("Calculate locally").count(),0);
    }
    await page.getByRole("tab",{name:"RS",exact:true}).press("ArrowRight");
    assert.equal(await page.getByRole("tab",{name:"Advanced Diagnostics",exact:true}).getAttribute("aria-selected"),"true");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    // Fresh entry, inline validation, and exact edited-case round trips for the three pilot models.
    for(const [family,methodId,fieldId,edited,resultKey,expected] of [
      ["FIT","FIT","velocity_m_s","4","rho_v2_pa",16000],
      ["FIP","FIP","length_m","2","fundamental_hz",42.5],
      ["TW","TW","tip_force_n","-15","tip_deflection_m",null],
    ]){
      await page.getByRole("tab",{name:family==="CAV_FLASH"?"CAV/FLASH":family,exact:true}).click();
      await button("Start a case").click();
      const method=page.getByLabel("Local method",{exact:true});
      assert.equal(await method.evaluate(el=>el===document.activeElement),true);
      await method.selectOption(methodId);
      await button("Use editable example").click();
      if(family==="FIT")await field("density_kg_m3").fill("");
      if(family==="FIT"){
        await button("Calculate locally").click();
        await field("density_kg_m3").locator("..").getByRole("alert").waitFor();
        await field("density_kg_m3").fill("1000");
      }
      if(family==="FIP")await field("sound_m_s").fill("340");
      await field(fieldId).fill(edited);
      await button("Calculate locally").click();
      const cell=page.locator('[data-result="'+resultKey+'"]');
      await cell.waitFor();
      const value=Number(await cell.textContent());
      if(expected!==null)assert.ok(Math.abs(value-expected)<1e-7,`${family}: ${value}`);
      else assert.ok(value<0,"signed TW tip deflection");
      await button("Save case").click();
      if(await button("Replace previous case").isVisible())await button("Replace previous case").click();
      const json=page.waitForEvent("download");
      await button("Export JSON").click();
      const exported=await readFile(await (await json).path());
      const csv=page.waitForEvent("download");
      await button("Export CSV").click();
      assert.match(await readFile(await (await csv).path(),"utf-8"),new RegExp(resultKey));
      await field(fieldId).fill("");
      assert.equal(await page.locator("[data-result]").count(),0);
      await button("Restore saved case").click();
      assert.equal(await field(fieldId).inputValue(),edited);
      assert.equal(await page.locator("[data-result]").count(),0);
      await page.getByLabel("Import any local case JSON").setInputFiles({
        name:"edited-case.json",mimeType:"application/json",buffer:exported,
      });
      await page.getByText("Inputs loaded; recompute to verify",{exact:true}).waitFor();
      assert.equal(await field(fieldId).inputValue(),edited);
      await button("Calculate locally").click();
      await cell.waitFor();
      assert.equal(Number(await cell.textContent()),value);
    }
    await button("Screening Register").click();
    await page.getByText("Screening methods and reference views",{exact:true}).click();
    await page.getByRole("tab",{name:"FIT",exact:true}).waitFor();
    assert.equal(await page.getByRole("tablist",{name:"Screening mechanisms"}).getByRole("tab").count(),10);assert.equal(await page.getByLabel("Local method",{exact:true}).count(),0);assert.equal(await button("Calculate locally").count(),0);await button("Open FIT in Work on a case").click();await page.getByLabel("Local method",{exact:true}).waitFor();assert.equal(await page.getByLabel("Local method",{exact:true}).inputValue(),"FIT");assert.equal(await page.locator("[data-result]").count(),0);
    assert.deepEqual(errors,[]);
    assert.deepEqual(blocked,[]);
    console.log(width+" px: seven EI worker cases, reference views, keyboard, persistence, both exports and three edited-case round trips passed");
    await context.close();
  }
}finally{await browser.close();}
