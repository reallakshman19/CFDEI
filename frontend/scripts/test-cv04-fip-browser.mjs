import assert from "node:assert/strict";import {chromium} from "playwright";import {readFile,writeFile,mkdir} from "node:fs/promises";import {join,resolve} from "node:path";import {createHash} from "node:crypto";
const base=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/",out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence","cv04");await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]}),c=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block",acceptDownloads:true}),p=await c.newPage(),errors=[],blocked=[];p.on("pageerror",e=>errors.push(e.message));await c.route("**/*",r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith("/CFDEI/")&&!u.pathname.includes("/api/")?r.continue():(blocked.push(u.href),r.abort());});
const root=p.locator("[data-v5-fip]"),btn=n=>root.getByRole("button",{name:n,exact:true}),lbl=n=>root.getByLabel(n,{exact:true});let downloads=0;
async function get(n,name){const [f]=await Promise.all([p.waitForEvent("download"),btn(n).click()]);downloads++;const data=JSON.parse(await readFile(await f.path(),"utf8"));await writeFile(join(out,name+".json"),JSON.stringify(data,null,2));return data}
async function run(name){await btn("Run FIP network locally").click();await root.locator('[data-v5-current="yes"]').waitFor({timeout:20000});const r=await get("Export FIP receipt JSON",name);assert.equal(r.inputSha256,createHash("sha256").update(r.canonicalInput).digest("hex"));assert.equal(r.engineeringQualified,false);return r}
const source=JSON.parse(await readFile(new URL("../qualification/fip/source-crosswalk.json",import.meta.url),"utf8")),options=[],quick=[];
try{
 await p.goto(base);await p.getByRole("tab",{name:"FIP",exact:true}).click();await p.getByRole("button",{name:"Open FIP acoustic network editor",exact:true}).click();await root.waitFor();
 const ids=(await lbl("FIP network reference benchmark").locator("option").evaluateAll(o=>o.map(x=>x.value))).filter(Boolean);
 assert.equal(ids.length,19);
 for(const id of ids){
  await lbl("FIP network reference benchmark").selectOption(id);await btn("Load FIP network benchmark").click();await btn("Confirm FIP replacement").click();await lbl("Review FIP case").check();
  let r=null; if(await btn("Run FIP network locally").isEnabled())r=await run(id+"-receipt");
  const v=await get("Export FIP network validation JSON",id+"-validation");assert.equal(v.benchmark_id,id);assert.equal(v.engineering_qualified,false);if(r)assert.equal(v.input_sha256,r.inputSha256);options.push({id,status:v.status,metrics:v.comparisons.length});
 }
 assert.equal(options.filter(r=>r.status==="REFERENCE_MATCH").length,15);assert.equal(options.filter(r=>r.status==="SOURCE_DISCREPANCY").length,2);assert.equal(options.filter(r=>r.status==="SOURCE_INPUT_INCOMPLETE").length,2);
 const ei=source.records.find(r=>r.inputsSI&&r.inputsSI.length_m&&r.inputsSI.sound_m_s&&r.inputsSI.viscosity_pa_s&&r.inputsSI.velocity_m_s!==null),x=ei.inputsSI,lof=ei.expectedChecks.find(q=>q.quantity==="Deadleg pulsation LOF").value;
 const cases=[{name:"Open-rigid",method:"FIP",mouth:"open",end:"rigid",length:"1",f:85},{name:"2m",method:"FIP",mouth:"open",end:"rigid",length:"2",f:42.5},{name:"Open-open",method:"FIP",mouth:"open",end:"open",length:"1",f:170},{name:"Rigid-rigid",method:"FIP",mouth:"rigid",end:"rigid",length:"1",f:170},{name:"Star",method:"BRANCH_ACOUSTIC",f:85},{name:"EI source",method:"FIP_EI",lof}];
 for(const k of cases){
  await btn("New FIP graph").click();await btn("Confirm FIP replacement").click();
  const details=root.locator("[data-cv04-quick]");if((await details.getAttribute("open"))===null)await details.locator("summary").click();
  let actions=3,typed=0;const select=async(n,v)=>{await lbl(n).selectOption(v);actions++},fill=async(n,v)=>{await lbl(n).fill(String(v));actions++;typed++};
  await select("Quick FIP method",k.method);await fill("Quick FIP case name","Blank "+k.name);await fill("Quick FIP source basis",k.method==="FIP_EI"?ei.id+" original source inputs":"Independent lossless analytical controls");await select("Quick FIP phase","gas");await fill("Quick FIP gas density kg/m³",k.method==="FIP_EI"?x.density_kg_m3:1.2);await fill("Quick FIP sound speed m/s",k.method==="FIP_EI"?x.sound_m_s:340);await fill("Quick FIP branch bore m",k.method==="FIP_EI"?x.diameter_m:.05);
  if(k.method==="BRANCH_ACOUSTIC"){await fill("Quick FIP three arm lengths m CSV","1,1,1");await lbl("Review three open arm boundaries").check();actions++;await fill("Quick FIP elements per arm",8);await fill("Quick FIP modes",3);await fill("Quick FIP tolerance","1e-10");await fill("Quick FIP sweeps",100)}
  else {await fill("Quick FIP main bore m",k.method==="FIP_EI"?x.main_id_m:.154);await fill("Quick FIP upstream main length m",1);await fill("Quick FIP downstream main length m",1);await fill("Quick FIP branch length m",k.method==="FIP_EI"?x.length_m:k.length);await select("Quick FIP terminal",k.end??"rigid");
   if(k.method==="FIP_EI"){await select("Quick FIP flow basis","velocity");await fill("Quick FIP velocity m/s",x.velocity_m_s);await fill("Quick FIP viscosity Pa s",x.viscosity_pa_s)}
   else{await select("Quick FIP mouth",k.mouth);await fill("Quick FIP end correction m",0);await fill("Quick FIP modes",3)}
  }
  await btn("Preview quick acoustic network").click();await btn("Use proposed acoustic network").click();await btn("Confirm FIP replacement").click();actions+=3;
  assert.ok(await btn("Run FIP network locally").isDisabled());await lbl("Review FIP case").check();actions++;
  const r=await run("blank-"+k.name);actions++;assert.equal(r.request.method,k.method);if(k.f!==undefined)assert.ok(Math.abs(r.result.values.mode_1_hz-k.f)<(k.method==="BRANCH_ACOUSTIC"?.7:1e-7));else assert.equal(r.lof,k.lof);
  quick.push({case:k.name,actions,typed,frequency:r.result.values.mode_1_hz??null,lof:r.lof});
  if(k.name==="Open-rigid"){await root.getByText("Branch sensitivity · actual local Worker study",{exact:true}).click();await lbl("FIP sweep values").fill(".5,1,2");await btn("Run FIP sensitivity study").click();await root.locator('[data-cv04-sweep="current"]').waitFor({timeout:20000});const s=await get("Export FIP sensitivity JSON","length-sweep");assert.deepEqual(s.rows.map(r=>r.receipt.result.values.mode_1_hz),[170,85,42.5]);assert.notEqual(s.rows[0].receipt.inputSha256,s.rows[1].receipt.inputSha256);assert.equal(r.request.lengthM,1);await root.locator('[data-cv04-sweep="current"]').screenshot({path:join(out,"sweep.png")})}
 }
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 const summary={options,quick,downloads,pageErrors:errors.length,externalNetwork:blocked.length,engineeringQualified:false};await writeFile(join(out,"browser-summary.json"),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));
}finally{await c.close();await browser.close()}
