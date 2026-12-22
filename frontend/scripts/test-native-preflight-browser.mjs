import assert from "node:assert/strict";
import {readFile,readdir} from "node:fs/promises";
import {chromium} from "playwright";
import {nativePreflight} from "../src/engineering/nativePreflight.ts";
const base=new URL("http://127.0.0.1:4274/CFDEI/");
const dist=new URL("../dist/",import.meta.url);
const files=new Set(["index.html","cfdei.webmanifest","pwa/icon-192.png","pwa/icon-512.png",...(await readdir(new URL("assets/",dist))).map(x=>"assets/"+x)]);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
const unsupported=[],errors=[];
let deckChecks=0,edits=0;
async function contextWithRoutes(api){
  const context=await browser.newContext({serviceWorkers:"block",viewport:{width:1440,height:900},acceptDownloads:true});
  await context.route("**/*",async route=>{
    const url=new URL(route.request().url()),relative=url.pathname.slice(base.pathname.length)||"index.html";
    if(url.origin===base.origin&&url.pathname.startsWith(base.pathname)&&files.has(relative)){
      const contentType={html:"text/html",js:"application/javascript",css:"text/css",webmanifest:"application/manifest+json",png:"image/png"}[relative.split(".").at(-1)];
      return route.fulfill({body:await readFile(new URL(relative,dist)),contentType});
    }
    // An explicit, intercepted receipt fixture; there is no actual API connection.
    if(api&&url.origin===base.origin&&url.pathname.startsWith("/api/v1/"))return api(route,url);
    unsupported.push(url.pathname);
    return route.abort();
  });
  if(api)await context.addInitScript(origin=>localStorage.setItem("ei_api_base",origin+"/api/v1"),base.origin);
  const page=await context.newPage();
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(base.href);
  if(api){await page.getByRole("button",{name:"Enable Native 3D Mode",exact:true}).click();await page.getByRole("status").filter({hasText:"Authenticated API"}).waitFor();}
  return {context,page};
}
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const text=(page,key)=>page.getByLabel(key,{exact:true});
async function exported(page){
  const pending=page.waitForEvent("download");
  await button(page,"Export native case JSON").click();
  return JSON.parse(await readFile(await (await pending).path(),"utf8"));
}
async function assertSameDraft(page,family,profile){
  const req=await exported(page);assert.equal(req.case_type,family);assert.equal(req.mesh_profile,profile||null);
  const p=nativePreflight(req);assert.deepEqual(p.issues,[]);
  for(const item of p.entries){
    assert.equal(Number(await page.locator('[data-preflight="'+item.key+'"]').getAttribute("data-value")),item.value,item.key);
  }
  deckChecks++;
  await page.getByRole("region",{name:"Geometry and mesh preflight"}).getByRole("img").waitFor();
  return req;
}
try {
  // Families do not share case inputs. Use separate browser profiles so a
  // burst of rapid downloads from another family cannot throttle this journey.
  for(const family of ["elbow_fit_des","deadleg_fip_les","thermowell_viv_fsi"]){
    const {context,page}=await contextWithRoutes();
    await button(page,"Open native case builder").click();
    const selectFamily=family=>text(page,"Native case family").selectOption(family);
    const setProfile=profile=>text(page,"Mesh resolution").selectOption(profile);
    const noLive=()=>button(page,"Launch Solver Job").isDisabled();
    await selectFamily(family);
    if(family==="deadleg_fip_les"){
      await text(page,"Tee fluid geometry").selectOption("circular_saddle");
      await text(page,"Additional pressure probe fractions").fill("0.8, 0.15, 0.5");
    }
    for(const profile of ["","coarse","medium","fine"]){
      await setProfile(profile);
      await assertSameDraft(page,family,profile);
      assert.equal(await noLive(),true);
    }
    if(family==="elbow_fit_des"){
      await text(page,"Bend Radius (xD)").fill("2");
      const e=await assertSameDraft(page,family,"fine");
      assert.equal(e.bend_radius_d,2);edits++;
      await text(page,"Bend Radius (xD)").fill(".5");
      assert.match(await page.getByRole("alert").textContent(),/Bend radius/);
    }else if(family==="deadleg_fip_les"){
      await text(page,"Stub Length (m)").fill(".44");
      const e=await assertSameDraft(page,family,"fine");
      assert.equal(e.dead_leg_spec.branch_length_m,.44);
      assert.deepEqual(e.dead_leg_spec.pressure_probe_fractions,[.8,.15,.5]);
      const rows=await page.getByRole("table",{name:"Native pressure probe order"}).getByRole("row").allTextContents();
      assert.equal(rows.length,5);
      assert.match(rows[1],/^Cap probe0\.99/);
      assert.match(rows[2],/^Extra 10\.8/);
      assert.match(rows[3],/^Extra 20\.15/);
      assert.match(rows[4],/^Extra 30\.5/);edits++;
      await text(page,"Additional pressure probe fractions").fill(".3, .3");
      assert.match(await page.getByRole("alert").textContent(),/unique probe fractions/);
      await text(page,"Additional pressure probe fractions").fill(".8, .15, .5");
      await text(page,"Tee fluid geometry").selectOption("square_surrogate");
      await assertSameDraft(page,family,"fine");
    }else{
      await text(page,"Insertion Length (m)").fill(".21");
      await text(page,"Bore ID (m)").fill(".007");
      await text(page,"Solid axial cells (optional)").fill("24");
      const e=await assertSameDraft(page,family,"fine");
      assert.equal(e.thermowell_spec.insertion_length_m,.21);
      assert.equal(e.thermowell_spec.bore_id_m,.007);
      assert.equal(e.thermowell_spec.solid_axial_cells,24);edits++;
      await text(page,"Insertion Length (m)").fill(".6");
      assert.match(await page.getByRole("alert").textContent(),/positive clearance/);
    }
    await selectFamily("stl_spool_des");
    assert.equal(await page.getByRole("region",{name:"Geometry and mesh preflight"}).count(),0);
    await page.getByText("Upload a fluid-volume STL to preview its actual geometry.").waitFor();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    await context.close();
  }
  assert.deepEqual(unsupported,[]);

  let posted;
  let fixture={job_id:"h3-mock-receipt",line_id:"H3-FIXTURE",case_type:"elbow_fit_des",mesh_profile:"coarse",stage:"COMPLETED",
    celery_state:"SUCCESS",progress_pct:100,run_kind:"LIVE_SOLVER",qa_metrics:{passed:true,cells:2080,min_volume_m3:.001,max_non_orthogonality_deg:31}};
  const fixtureRoute=async(route,url)=>{
    if(url.pathname.endsWith("/health"))return route.fulfill({json:{status:"ok",auth_enabled:false}});
    if(url.pathname.endsWith("/jobs/des")){
      posted=route.request().postDataJSON();return route.fulfill({status:202,json:fixture});
    }
    if(url.pathname===("/api/v1/jobs/"+fixture.job_id))return route.fulfill({json:fixture});
    return route.fulfill({json:[]});
  };
  const online=await contextWithRoutes(fixtureRoute),p=online.page;
  await button(p,"Native case builder").click();
  await text(p,"Mesh resolution").selectOption("coarse");
  await p.getByRole("checkbox",{name:/Synthetic regression mode/}).uncheck();
  const expected=await exported(p);
  await button(p,"Launch Solver Job").click();
  await p.locator('[data-mesh-qa="observed"]').waitFor();
  assert.deepEqual(posted,expected);
  await button(p,"Native case builder").click();
  await p.locator('[data-mesh-qa="observed"]').waitFor();
  await text(p,"Mesh resolution").selectOption("fine");
  await p.locator('[data-mesh-qa="stale"]').waitFor();
  assert.equal(await p.locator('[data-mesh-qa="observed"]').count(),0);
  await text(p,"Mesh resolution").selectOption("coarse");
  await p.locator('[data-mesh-qa="observed"]').waitFor();
  fixture={...fixture,job_id:"h3-mock-synthetic",run_kind:"SYNTHETIC_REGRESSION"};
  await p.getByRole("checkbox",{name:/Synthetic regression mode/}).check();
  await button(p,"Launch Solver Job").click();
  const unverified=p.locator('[data-mesh-qa="unverified"]');
  await unverified.waitFor();
  assert.match(await unverified.textContent(),/synthetic regression/);
  assert.equal(await p.locator('[data-mesh-qa="observed"]').count(),0);
  await online.context.close();
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({desktopWidth:1440,previewExportChecks:deckChecks,dimensionEdits:edits,offlineRequests:unsupported.length,staleReceipt:"mocked HTTP only",errors}));
}finally{await browser.close();}
