import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import {chromium} from "playwright";
const out=process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence";await fs.mkdir(out,{recursive:true});
const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_EXECUTABLE?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage","--disable-gpu"]}:{})});
const url=process.env.CFDEI_TEST_URL;
let ids=[],all=[];
for(let start=0;start===0||start<ids.length;start+=6){
 const page=await browser.newPage({acceptDownloads:true});await page.goto(url);await page.getByRole("button",{name:"2. CFD / FSI Case Builder",exact:true}).click();
 const select=page.getByLabel("Native benchmark",{exact:true});if(start===0)ids=await select.locator("option").evaluateAll(opts=>opts.map(o=>o.value).filter(Boolean));
 for(const id of ids.slice(start,start+6)){
  await select.selectOption(id);await page.getByRole("button",{name:"Load native benchmark",exact:true}).click();
  const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"Export native case JSON",exact:true}).click()]);
  const file=path.join(out,"native-case-"+id+".json");await download.saveAs(file);all.push({id,request:JSON.parse(await fs.readFile(file,"utf8"))});
 }
 await page.close();
}
await browser.close();assert.equal(all.length,39);await fs.writeFile(path.join(out,"all-native-cases.json"),JSON.stringify(all,null,2));console.log("39 actual browser exports");
