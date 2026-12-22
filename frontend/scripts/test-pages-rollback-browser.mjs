// Browser rehearsal only: a loopback server swaps artifacts without touching Pages.
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {createServer} from "node:http";
import {chromium} from "playwright";

const [candidate,baseline,rollback]=process.argv.slice(2);
assert.ok(candidate&&baseline&&rollback,"Pass the directory of each built artifact");
const receipt=JSON.parse(await readFile(path.join(rollback,"cfdei-rollback-receipt.json"),"utf8"));
assert.equal(receipt.scope,"/CFDEI/");
for(const [file,hash] of Object.entries(receipt.entries)){
  const bytes=await readFile(path.join(rollback,file));
  assert.equal(createHash("sha256").update(bytes).digest("hex"),hash,file);
  if(file!=="cfdei-sw.js")assert.deepEqual(bytes,await readFile(path.join(baseline,file)),file);
}
assert.equal(receipt.action,"retire-cfdei-offline-worker");
let phase="candidate";
const roots={candidate,baseline,rollback},swRequests=[];
const mime={html:"text/html",js:"application/javascript",css:"text/css",png:"image/png",webmanifest:"application/manifest+json",json:"application/json"};
const server=createServer(async(req,res)=>{
  const url=new URL(req.url,"http://127.0.0.1");
  if(!url.pathname.startsWith("/CFDEI/")){res.writeHead(404).end();return;}
  const file=url.pathname.slice(7)||"index.html";
  if(file.includes("..")){res.writeHead(404).end();return;}
  if(file==="cfdei-sw.js")swRequests.push(phase);
  res.setHeader("Cache-Control","no-store");
  try{
    const bytes=await readFile(path.join(roots[phase],file));
    res.setHeader("Content-Type",mime[file.split(".").at(-1)]??"application/octet-stream");
    res.end(bytes);
  }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const site="http://127.0.0.1:"+server.address().port+"/CFDEI/";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
const viewport={width:1440,height:900};
try{
  const context=await browser.newContext({viewport});
  let page=await context.newPage();
  await page.goto(site);
  await page.locator('[data-offline-ready="yes"]').waitFor({timeout:20000});
  const marker='meta[name="cfdei-offline-build"]',version=await page.locator(marker).getAttribute("content");
  await page.getByLabel("Case family",{exact:true}).selectOption("FIT");
  await page.getByRole("button",{name:"Start a case",exact:true}).click();
  await page.getByRole("button",{name:"Load reference case",exact:true}).click();
  await page.locator('[data-field="velocity_m_s"]').fill("4");
  await page.getByRole("button",{name:"Save case",exact:true}).click();
  const draftKey="cfdei-draft/FIT/FIT";
  const draft=await page.evaluate(async key=>{
    const c=await caches.open("unrelated-release-review");await c.put("/other",new Response("preserve"));
    return localStorage.getItem(key);
  },draftKey);
  assert.ok(draft?.includes('"velocity_m_s":"4"'));

  phase="baseline";
  const plainRevertRejected=await page.evaluate(async()=>{
    try{await(await navigator.serviceWorker.getRegistration()).update();return false;}catch{return true;}
  });
  assert.equal(plainRevertRejected,true);
  await page.reload();
  assert.equal(await page.locator(marker).getAttribute("content"),version,"Plain revert left prior profile on H4");
  assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),true);
  const clean=await browser.newContext({viewport});
  const freshPage=await clean.newPage();await freshPage.goto(site);
  assert.equal(await freshPage.locator(marker).count(),0);
  await clean.close();

  phase="rollback";
  await page.evaluate(async()=>{await(await navigator.serviceWorker.getRegistration()).update();});
  await page.waitForFunction(async()=>!(await navigator.serviceWorker.getRegistration()));
  // Close the now-unregistered controlled tab without destroying the profile.
  await page.close();page=await context.newPage();await page.goto(site,{waitUntil:"domcontentloaded"});
  await page.getByRole("heading",{name:/EI Piping Vibration/}).waitFor();
  assert.equal(await page.locator(marker).count(),0);
  const state=await page.evaluate(async key=>({keys:await caches.keys(),draft:localStorage.getItem(key),worker:!!navigator.serviceWorker.controller}),draftKey);
  assert.deepEqual(state.keys,["unrelated-release-review"]);
  assert.equal(state.draft,draft);
  assert.equal(state.worker,false);
  assert.deepEqual(new Set(swRequests),new Set(["candidate","baseline","rollback"]));
  console.log(JSON.stringify({baseline:receipt.baseline,installedBuild:version,plainRevertRejected,
    returningProfileRestored:true,savedCasePreserved:true,unrelatedCachePreserved:true,desktopWidth:1440}));
  await context.close();
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
