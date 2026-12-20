import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {chromium} from "playwright";

const base=new URL(process.env.CFDEI_TEST_URL??"http://127.0.0.1:4274/CFDEI/");
const dist=new URL("../dist/",import.meta.url);
const files=new Set(["index.html",...(await readdir(new URL("assets/",dist))).map(name=>"assets/"+name)]);
const executablePath=process.env.CHROMIUM_EXECUTABLE;
const browser=await chromium.launch({executablePath,args:["--no-sandbox","--disable-dev-shm-usage"]});
const cases=[
 ["FIT","EI08-FIT-SUPPORT-L1","support","stiff"],["FIP","FIP-record-4","lof","1"],
 ["TW","TW-TT-001","lof","0.29"],["AIV","EI08-AIV-D2-RELIEF","source_pwl_db"],
 ["TRANS","EI08-TRANS-D4","joukowsky_dp_pa"],["CAV/FLASH","EI08-CAV-FLASH-1","lof","0.7"],
 ["SBC","EI08-SBC-D5","lof","0.66"],
];
try{
  for(const width of [1440,390]){
    const context=await browser.newContext({viewport:{width,height:900},acceptDownloads:true});
    const page=await context.newPage(),blocked=[],errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await context.route("**/*",async route=>{
      const url=new URL(route.request().url());
      const relative=url.pathname.slice(base.pathname.length)||"index.html";
      if(url.origin===base.origin&&url.pathname.startsWith(base.pathname)&&files.has(relative)){
        if(process.env.CFDEI_TEST_URL)return route.continue();
        const extension=relative.split(".").at(-1);
        const contentType={html:"text/html",js:"application/javascript",css:"text/css"}[extension];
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
      await choose(tab);
      await page.getByLabel("Local benchmark",{exact:true}).selectOption(id);
      await button("Load benchmark").click();
      assert.equal(await page.locator("[data-result]").count(),0);
      await button("Calculate locally").click();
      const cell=page.locator('[data-result="'+key+'"]');
      await cell.waitFor();
      if(target!==undefined){const shown=(await cell.textContent()).trim(); assert.equal(Number.isNaN(Number(target))?shown:Number(shown),Number.isNaN(Number(target))?target:Number(target),id);}
      assert.ok((await comparison.textContent()).includes("Pass"),id);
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
    assert.equal(await page.getByRole("tab",{name:"FIP",exact:true}).getAttribute("aria-selected"),"true");
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    await button("1. EI Screening Register").click();
    await page.getByRole("tab",{name:"FIT",exact:true}).waitFor();
    assert.equal(await page.getByRole("tablist",{name:"Screening mechanisms"}).getByRole("tab").count(),10);
    assert.deepEqual(errors,[]);
    assert.deepEqual(blocked,[]);
    console.log(width+" px: seven EI worker cases, reference views, keyboard, persistence and both exports passed");
    await context.close();
  }
}finally{await browser.close();}
