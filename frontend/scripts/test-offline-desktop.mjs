import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {createServer} from "node:http";
import path from "node:path";
import {chromium} from "playwright";

const first=path.resolve(process.argv[2]??"dist"),nextArg=process.argv[3];
assert.ok(nextArg,"Pass the directories of two distinct Pages builds");
const next=path.resolve(nextArg),buildAt=async dir=>JSON.parse(await readFile(path.join(dir,"cfdei-offline-build.json"),"utf8"));
const a=await buildAt(first),b=await buildAt(next);
const workerName=build=>Object.keys(build.entries).find(x=>/^assets\/worker-.*\.js$/.test(x));
assert.notEqual(a.version,b.version,"Update must represent a different real build");
assert.notEqual(workerName(a),workerName(b),"Update must exercise a new compiled calculation Worker");
for(const [dir,build] of [[first,a],[next,b]]){
 for(const [file,digest] of Object.entries(build.entries))
   assert.equal(createHash("sha256").update(await readFile(path.join(dir,file))).digest("hex"),digest,file);
}
let served=first,damaged=false;
const apiHits=[],filesServed=[];
const mime={".html":"text/html",".js":"application/javascript",".css":"text/css",".png":"image/png",".webmanifest":"application/manifest+json",".json":"application/json"};
const server=createServer(async (req,res)=>{
 const url=new URL(req.url,"http://127.0.0.1"),urlPath=url.pathname;
 res.setHeader("Cache-Control","no-store");
 if(urlPath.startsWith("/api/v1/")||urlPath==="/CFDEI/api-probe"||urlPath==="/other-project"){
   apiHits.push({method:req.method,path:urlPath,auth:req.headers.authorization??null});
   req.resume();res.setHeader("Content-Type","application/json");res.end(JSON.stringify({attempt:apiHits.length}));return;
 }
 if(!urlPath.startsWith("/CFDEI/")){res.writeHead(404).end();return;}
 const file=urlPath.slice("/CFDEI/".length)||"index.html";
 if(file.includes("..")){res.writeHead(404).end();return;}
 try{
   const bytes=await readFile(path.join(served,file));
   filesServed.push({file,dir:served,damaged});
   res.setHeader("Content-Type",mime[path.extname(file)]??"application/octet-stream");
   // Return a 200, wrong-content worker to verify digest checking, not just HTTP errors.
   res.end(damaged&&file===workerName(b)?Buffer.concat([bytes,Buffer.from("\n// corrupt deployment\n")]):bytes);
 }catch{res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const origin="http://127.0.0.1:"+server.address().port,app=origin+"/CFDEI/";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
const errors=[],onlineNotes=[];
const opts={viewport:{width:1440,height:900},acceptDownloads:true};
const button=(page,name)=>page.getByRole("button",{name,exact:true});
const tab=(page,name)=>page.getByRole("tab",{name,exact:true});
const field=(page,key)=>page.locator('[data-field="'+key+'"]');
const buildStatus=(p,v)=>p.locator('[data-offline-ready="yes"][data-offline-build="'+v+'"]');
const watch=page=>page.on("pageerror",e=>errors.push(e.message));
const exportFile=async(page,label)=>{const d=page.waitForEvent("download");await button(page,label).click();return readFile(await (await d).path(),"utf8");};
const fetchDirect=(page,route,method="GET")=>page.evaluate(async ([url,m])=>{
 try {const r=await fetch(url,{method:m,headers:{"Authorization":"Bearer offline-regression-fixture"},body:m==="POST"?"test upload":undefined});return await r.json();}
 catch{return null;}
},[route,method]);
async function workerState(page){
 return page.evaluate(()=>new Promise(async (resolve,reject)=>{
   const reg=await navigator.serviceWorker.getRegistration();
   if(reg?.waiting){resolve(reg.waiting.state);return;}
   const timeout=setTimeout(()=>reject(new Error("Update did not reach a terminal install state")),15000);
   const watch=(worker)=>{
     const check=()=>{if(["installed","redundant"].includes(worker.state)){clearTimeout(timeout);resolve(worker.state);}};
     worker.addEventListener("statechange",check);check();
   };
   if(reg?.installing)watch(reg.installing);
   else {
     reg.addEventListener("updatefound",()=>watch(reg.installing),{once:true});
     reg.update().catch(error=>{clearTimeout(timeout);reject(error);});
   }
 }));
}
async function keys(page){
 return page.evaluate(async ()=>Object.fromEntries(await Promise.all((await caches.keys()).map(async k=>[
   k,(await (await caches.open(k)).keys()).map(req=>new URL(req.url).pathname).sort()
 ]))));
}
try{
 const cold=await browser.newContext(opts);
 await cold.setOffline(true);
 const empty=await cold.newPage();
 await assert.rejects(()=>empty.goto(app),/ERR_INTERNET_DISCONNECTED|NS_ERROR_OFFLINE/);
 await cold.close();

 const context=await browser.newContext(opts);
 let page=await context.newPage();watch(page);
 await page.goto(app);
 await buildStatus(page,a.version).waitFor({timeout:20000});
 const manifest=await page.evaluate(async ()=>await(await fetch(document.querySelector('link[rel="manifest"]').href)).json());
 assert.equal(manifest.id,"./");assert.equal(manifest.scope,"./");assert.equal(manifest.start_url,"./");assert.equal(manifest.display,"standalone");
 assert.deepEqual(manifest.icons.map(x=>x.sizes),["192x192","512x512"]);
 const cdp=await context.newCDPSession(page);
 const installability=await cdp.send("Page.getInstallabilityErrors");
 onlineNotes.push(...installability.installabilityErrors.map(x=>x.errorId));
 assert.ok(!onlineNotes.some(x=>/manifest|icon|worker/.test(x)),onlineNotes.join(","));
 await page.evaluate(async ()=>{const c=await caches.open("other-project-cache");await c.put("/other-project",new Response("untouched"));});
 for(const target of ["/api/v1/read","/api/v1/jobs/demo/artifact","/CFDEI/api-probe","/other-project"]){
   const one=await fetchDirect(page,target),two=await fetchDirect(page,target);
   assert.notEqual(one.attempt,two.attempt,target);
 }
 assert.ok((await fetchDirect(page,"/api/v1/upload","POST")).attempt);
 assert.ok(apiHits.every(x=>x.auth==="Bearer offline-regression-fixture"));
 const before=apiHits.length;

 // Actually go offline, close the first tab and open from the saved scope.
 await context.setOffline(true);
 await page.close();page=await context.newPage();watch(page);
 await page.goto(app);
 await buildStatus(page,a.version).waitFor();
 assert.match(await page.locator("[data-offline-status]").textContent(),/Offline: using/);
 const caseRows=[
   ["FIT","FIT","velocity_m_s","4","rho_v2_pa",16000],
   ["FIP","FIP","length_m","2","fundamental_hz",42.5],
   ["TW","TW","tip_force_n","-15","tip_deflection_m",-0.00002567274],
 ];
 for(const [name,method,key,value,result,expected] of caseRows){
   await page.getByRole("tab",{name:name==="CAV_FLASH"?"CAV/FLASH":name,exact:true}).click();
   await button(page,"Start a case").click();
   await page.getByLabel("Local method",{exact:true}).selectOption(method);
   await button(page,"Use editable example").click();
   await field(page,key).fill(value);
   await button(page,"Calculate locally").click();
   const reading=page.locator('[data-result="'+result+'"]');await reading.waitFor();
   assert.ok(Math.abs(Number(await reading.textContent())-expected)<5e-9,name);
   await button(page,"Save case").click();
   assert.equal(JSON.parse(await exportFile(page,"Export JSON")).inputs[key],value);
   assert.match(await exportFile(page,"Export CSV"),new RegExp('"result","'+result+'"'));
 }
 for(const target of ["/api/v1/read","/api/v1/jobs/demo/artifact","/CFDEI/api-probe","/other-project"])
   assert.equal(await fetchDirect(page,target),null,target);
 assert.equal(await fetchDirect(page,"/api/v1/upload","POST"),null);
 assert.equal(apiHits.length,before,"Offline API calls must not reach the network or return cached authenticated data");

 // A damaged deployment cannot take control. Then stage a valid update while a real solve is running.
 await context.setOffline(false);
 served=next;damaged=true;
 assert.equal(await workerState(page),"redundant");
 await buildStatus(page,a.version).waitFor();
 assert.equal(await button(page,"Apply downloaded update").count(),0);
 await tab(page,"Advanced Diagnostics").click();
 const local=page.getByLabel("Local method",{exact:true});
 await local.selectOption("DFG2D");await button(page,"Use editable example").click();
 await field(page,"cells_per_diameter").fill("40");await field(page,"duration_s").fill("60");
 await button(page,"Run DFG reference").click();
 await page.getByRole("progressbar",{name:"Completed DFG steps"}).waitFor();
 damaged=false;
 assert.equal(await workerState(page),"installed");
 const apply=button(page,"Apply downloaded update");
 await apply.waitFor();
 assert.equal(await apply.isDisabled(),true,"Running Worker must block update");
 assert.match(await page.locator("[data-offline-update]").textContent(),/current calculation and case stay open/);
 await buildStatus(page,a.version).waitFor();
 await button(page,"Cancel worker").click();
 await page.locator("[data-local-status]").filter({hasText:"Cancelled; inputs retained"}).waitFor();
 assert.equal(await field(page,"duration_s").inputValue(),"60");
 const sibling=await context.newPage();watch(sibling);await sibling.goto(app);await buildStatus(sibling,a.version).waitFor();
 await apply.click();
 await page.getByText(/Close other CFDEI tabs or windows/).waitFor();
 assert.equal(await sibling.locator('meta[name="cfdei-offline-build"]').getAttribute("content"),a.version);
 await sibling.close();
 const reload=button(page,"Reload updated app");
 // Chromium can briefly report a just-closed window in clients.matchAll.
 // Retry only the explicit safe "other tabs" rejection or an acknowledged
 // request while the verified prior controller is still active and the new
 // worker is waiting. Never retry an unknown error or incomplete cache.
 // The first rejection above remains tested.
 for(let attempt=0;attempt<3;attempt++){
   if(await reload.isVisible())break;
   await apply.click();
   try{await reload.waitFor({timeout:5000});break;}
   catch(error){
     const waiting=await page.evaluate(async()=>Boolean((await navigator.serviceWorker.getRegistration())?.waiting));
     const guarded=await page.getByText(/Close other CFDEI tabs or windows/).isVisible();
     const pending=await page.getByText(/Activation requested/).isVisible();
     const prior=(await page.locator("[data-offline-status]").getAttribute("data-offline-build"))===a.version;
     if(attempt===2||!waiting||!prior||(!guarded&&!pending))throw error;
     console.log(guarded?"Activation deferred while closed sibling client is still visible; retrying.":"Browser has not switched controller after acknowledged activation; retrying explicitly.");
   }
 }
 await reload.waitFor();
 assert.equal(await page.locator('meta[name="cfdei-offline-build"]').getAttribute("content"),a.version,"Activation must not auto-reload");
 await context.setOffline(true);
 await Promise.all([page.waitForNavigation(),reload.click()]);
 await buildStatus(page,b.version).waitFor();
 assert.equal(await field(page,"duration_s").inputValue(),"60","Current DFG draft must survive the update");
 const versionWorker=page.waitForEvent("worker",{predicate:w=>w.url().endsWith(workerName(b))});
 await field(page,"duration_s").fill(".12");await field(page,"sample_start_s").fill("0");
 await button(page,"Run DFG reference").click();await versionWorker;
 await page.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor();
 for(const [name,method,key,value] of caseRows){
   await tab(page,name).click();
   assert.equal(await page.getByLabel("Local method",{exact:true}).inputValue(),method);
   assert.equal(await field(page,key).inputValue(),value,name+" draft");
 }
 const cache=await keys(page);
 assert.deepEqual(cache["other-project-cache"],["/other-project"]);
 assert.deepEqual(cache["cfdei:precache:/CFDEI/:"+b.version],Object.keys(b.entries).map(x=>"/CFDEI/"+x).sort());
 assert.deepEqual(cache["cfdei:precache:/CFDEI/:"+a.version],Object.keys(a.entries).map(x=>"/CFDEI/"+x).sort());
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({width:1440,serviceWorkers:"enabled",manifest:{display:manifest.display,installabilityWarnings:onlineNotes},
   coldOfflineRejected:true,offlineCalculations:caseRows.map(x=>x[0]),bothExports:true,networkOnlyRequests:apiHits.length,
   mismatchedWorkerAssetRejected:filesServed.some(x=>x.damaged&&x.file===workerName(b)),busyAndOtherTabsProtected:true,
   updateKeptDrafts:true,updatedWorkerRanOffline:true,previousBuild:a.version,updatedBuild:b.version}));
 await context.close();
}finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
