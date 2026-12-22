import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
const out=process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence";
await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]}:{})});
const page=await browser.newPage({viewport:{width:1440,height:1000},acceptDownloads:true});
const rows=[],errors=[],posts=[];
page.on("pageerror",e=>errors.push(String(e)));
page.on("response",r=>{if(r.request().method()==="POST")posts.push({path:new URL(r.url()).pathname,status:r.status()});});
const expect=async(id,fn)=>{try{rows.push({id,status:"PASS",actual:await fn()});}catch(e){rows.push({id,status:"FAIL",error:String(e)});}};
const btn=name=>page.getByRole("button",{name,exact:true});
const api=process.env.CFDEI_REAL_API;
await page.goto(process.env.CFDEI_TEST_URL);
await expect("C1-connect-real-health",async()=>{await btn("Enable Native 3D Mode").click();await page.getByLabel("Backend API").fill(api);await btn("Connect").click();await page.getByRole("status",{exact:true}).filter({hasText:"Sign in required"}).waitFor();await btn("Screening Register").click();assert.ok(await btn("Run server sample batch").isDisabled());return "Actual health check: Redis reachable, auth required";});
await expect("C2-auth-unconnected-local",async()=>{await btn("Work on a case").click();await page.getByLabel("Local method",{exact:true}).waitFor();await btn("Screening Register").click();assert.ok(await btn("Run local reference batch").isEnabled());return "Local workflow available before login";});
await expect("C3-real-auth",async()=>{await btn("Sign in to native backend").click();await page.getByLabel("Username").fill(process.env.ADMIN_USERNAME);await page.getByLabel("Password").fill(process.env.ADMIN_PASSWORD);await btn("Sign In").click();await page.getByRole("status").filter({hasText:"Authenticated API"}).waitFor();await btn("Screening Register").click();assert.ok(await btn("Run server sample batch").isEnabled());return "JWT issued by actual API; server controls enabled";});
await btn("Native case builder").click();
await expect("C4-all-native-preset-exports",async()=>{const select=page.getByLabel("Native benchmark",{exact:true}),ids=await select.locator("option").evaluateAll(opts=>opts.map(o=>o.value).filter(Boolean));const all=[];
 // Chromium automatically throttles repeated downloads in one document.
 // Exercise separate real browser sessions in groups of six.
 for(let start=0;start<ids.length;start+=6){
  const offline=await browser.newPage({acceptDownloads:true});
  await offline.goto(process.env.CFDEI_TEST_URL);await offline.getByRole("button",{name:"Enable Native 3D Mode",exact:true}).click();await offline.getByRole("button",{name:"Native case builder",exact:true}).click();
  for(const id of ids.slice(start,start+6)){
   await offline.getByLabel("Native benchmark",{exact:true}).selectOption(id);await offline.getByRole("button",{name:"Load native benchmark",exact:true}).click();
   const [download]=await Promise.all([offline.waitForEvent("download"),offline.getByRole("button",{name:"Export native case JSON",exact:true}).click()]);const dest=path.join(out,"native-case-"+id+".json");await download.saveAs(dest);all.push({id,request:JSON.parse(await fs.readFile(dest,"utf8"))});
  }await offline.close();
 }
 await fs.writeFile(path.join(out,"all-native-cases.json"),JSON.stringify(all,null,2));assert.equal(all.length,39);return {count:all.length};});
await expect("C5-actual-native-queue",async()=>{await page.getByLabel("Native benchmark",{exact:true}).selectOption("FIP-sweep-L0.22-U10-medium");await btn("Load native benchmark").click();assert.ok(await btn("Launch Solver Job").isEnabled());
 const [res]=await Promise.all([page.waitForResponse(r=>r.url()===api+"/jobs/des"&&r.request().method()==="POST"),btn("Launch Solver Job").click()]);assert.equal(res.status(),202);const job=await res.json();assert.equal(job.run_kind,"LIVE_SOLVER");assert.ok(job.job_id);
 await page.getByText(/Stage:.*QUEUED/).waitFor({timeout:15000});await page.screenshot({path:path.join(out,"actual-queued-job.png")});return {id:job.job_id,stage:"QUEUED",run_kind:job.run_kind};});
await expect("C6-actual-cancel",async()=>{const [res]=await Promise.all([page.waitForResponse(r=>r.url().endsWith("/cancel")&&r.request().method()==="POST"),btn("Cancel Job").click()]);assert.ok(res.ok());await page.getByText(/Stage:.*CANCELLED/).waitFor({timeout:15000});return {httpStatus:res.status(),stage:"CANCELLED"};});
await expect("G1-disconnect",async()=>{await btn("Disconnect").click();await page.getByRole("status").filter({hasText:"Disconnected"}).waitFor();await page.getByLabel("Local method",{exact:true}).waitFor();assert.equal(await page.evaluate(()=>sessionStorage.getItem("ei_jwt")),null);return "Endpoint and token cleared, local tab open";});
await expect("G2-runtime",async()=>{assert.deepEqual(errors,[]);return {posts,errors};});
await fs.writeFile(path.join(out,"native-connection-browser.json"),JSON.stringify(rows,null,2));await browser.close();
console.log(JSON.stringify({total:rows.length,passed:rows.filter(r=>r.status==="PASS").length,failures:rows.filter(r=>r.status==="FAIL")},null,2));if(rows.some(r=>r.status==="FAIL"))process.exitCode=1;
