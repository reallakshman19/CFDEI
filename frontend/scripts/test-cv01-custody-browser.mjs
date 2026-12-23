import assert from "node:assert/strict";
import {mkdir,readFile,writeFile} from "node:fs/promises";
import {join} from "node:path";
import {createHash} from "node:crypto";
import {chromium} from "playwright";
const base=process.env.CFDEI_TEST_URL??"http://127.0.0.1:4173/CFDEI/",out=process.env.CFDEI_BROWSER_EVIDENCE??"browser-evidence/cv01";
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:["--no-sandbox","--disable-dev-shm-usage"]});
const cases=[["FIT","EI-D2-FIT-RECYCLE-SUCTION-6IN"],["FIP","FIP-record-4"],["TW","TW-TT-001"],["AIV","EI08-AIV-D2-RELIEF"],["TRANS","EI08-TRANS-D4"],["CAV/FLASH","EI08-CAV-FLASH-1"],["SBC","EI08-SBC-D5"],["FIT","EI08-FIT-SUPPORT-L1"],["FIP","FIP-QUARTER-WAVE"],["FIP","BRANCH-STAR"],["TW","TW-UNIFORM-BEAM"],["Advanced Diagnostics","FLOW-POISEUILLE"],["Advanced Diagnostics","ACOUSTIC-RECTANGLE"]];
let errors=[],checks=[],downloads=0;
const contexts=[];
async function page(){const c=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:"block"});contexts.push(c);const p=await c.newPage();p.on("pageerror",e=>errors.push(e.message));return p;}
const btn=(p,n)=>p.getByRole("button",{name:n,exact:true});
async function get(p,n,file){let b=btn(p,n);await b.waitFor();await b.scrollIntoViewIfNeeded();await p.waitForFunction(t=>[...document.querySelectorAll("button")].some(e=>e.textContent.trim()===t&&!e.disabled),n);const [d]=await Promise.all([p.waitForEvent("download"),b.click()]);let v=await readFile(await d.path(),"utf8");downloads++;if(file)await writeFile(join(out,file),v);return v;}
async function solved(p){await btn(p,"Calculate locally").click();await p.locator("[data-local-status]").filter({hasText:"Calculated"}).waitFor({timeout:30000});}
async function load(p,t,id){await p.goto(base);await p.getByRole("tab",{name:t,exact:true}).click();if(t==="Advanced Diagnostics")await p.getByText("Frozen reference benchmarks",{exact:true}).click();else await btn(p,"Open a benchmark").click();await p.getByLabel("Local benchmark",{exact:true}).selectOption(id);await btn(p,"Load benchmark").click();await solved(p);}
const sha=s=>createHash("sha256").update(s).digest("hex");
const parse=(s,k)=>{const line=s.split("\n").find(l=>l.startsWith('"case","'+k+'",'));return line?.slice(('"case","'+k+'",').length).replace(/^"|"$/g,"");};
try{
 let fit1,fit2;
 for(const [t,id] of cases){let p=await page();await load(p,t,id);let j=JSON.parse(await get(p,"Export JSON",id+".case.json")),csv=await get(p,"Export CSV",id+".csv"),v=JSON.parse(await get(p,"Export validation record JSON",id+".validation.json"));
 assert.equal(j.input_sha256,sha(j.canonical_input));assert.equal(v.input_sha256,j.input_sha256);assert.equal(v.run_id,j.run_id);assert.equal(v.case_id,j.case_context.id);assert.equal(v.method_class,j.method_class);assert.equal(v.reference.id,id);assert.deepEqual(v.actual,j.result.values);assert.deepEqual(v,j.validation_record);assert.equal(v.engineering_qualified,false);assert.equal(parse(csv,"input_sha256"),j.input_sha256);assert.equal(parse(csv,"run_id"),j.run_id);assert.equal(parse(csv,"case_id"),j.case_context.id);assert.equal(parse(csv,"method_class"),j.method_class);checks.push({id,method_class:j.method_class,reference_status:v.status,comparison_count:v.reference.comparisons.length,case_id:v.case_id,run_id:v.run_id});await p.screenshot({path:join(out,id+".png")});if(id===cases[0][1])fit1=j;
 await p.context().close();}
 let p=await page();await load(p,"FIT",cases[0][1]);fit2=JSON.parse(await get(p,"Export JSON","fit-distinct.case.json"));
 assert.equal(fit1.input_sha256,fit2.input_sha256);assert.notEqual(fit1.case_context.id,fit2.case_context.id);assert.notEqual(fit1.run_id,fit2.run_id);
 const csv2=await get(p,"Export CSV","fit-distinct.csv");assert.equal(parse(csv2,"case_id"),fit2.case_context.id);assert.equal(parse(csv2,"run_id"),fit2.run_id);
 // Edit by user control only. Inventory must retain the previous receipt inputs,
 // in a distinct field from the edited, uncalculated draft.
 await p.getByLabel("Velocity (m/s)",{exact:true}).fill("35");
 await btn(p,"Results & exports").click();const row=p.locator('[data-v10-method="FIT"][data-v10-state="STALE"]').filter({hasText:fit2.case_context.id});await row.waitFor();await row.locator("th button").click();let report=JSON.parse(await get(p,"Export selected result report","fit-stale-report.json"));const x=report.payload.rows[0];assert.equal(x.receiptStatus,"HISTORICAL");assert.equal(x.inputSha256,fit2.input_sha256);assert.deepEqual(x.raw.inputs,fit2.inputs);assert.deepEqual(x.inputs.manual,fit2.inputs);assert.equal(Number(x.draftInputs.manual.velocity_m_s),35);assert.notEqual(x.draftInputSha256,x.inputSha256);checks.push({id:"FIT-CUSTODY",sameInputDistinctCases:true,runIdDistinct:true,staleReceiptSeparate:true});await p.context().close();
 // Controlled synthetic API responses for transfer UI only. No native solver
 // is invoked; the purpose is exact transfer/export custody.
 const rowOf=(id,vel)=>({line_id:id,fluid_type:"gas",fluid_provenance:"Synthetic transfer control; NOT plant",density_kg_m3:48.5,viscosity_pa_s:1.45e-5,sound_speed_m_s:415,velocity_m_s:vel,molar_mass_kg_kmol:18.2,fit_lof:.7,fit_band:"HIGH",aiv_pwl_db:null,fip_lockin_risk:false,fip_quarter_wave_hz:null,tw_viv_risk:false,tw_freq_ratio:null,escalate_to_cfd:true,recommended_module:"elbow_fit_des",recommendation:"Synthetic UI test only",input_data:{pipe_id_m:.3048,press_bara:65,temp_c:45}});
 const fixture=[rowOf("LINE-A",20),rowOf("LINE-B",35)];
 async function native(prior){let p=await page();await p.route("**/api/v1/**",async r=>{const path=new URL(r.request().url()).pathname;const body=path.endsWith("/health")?{status:"ok",demo_mode:true,auth_enabled:false}:path.endsWith("/screening/ei")?{task_id:"test-cv01"}:path.endsWith("/screening/ei/test-cv01")?{status:"SUCCESS",results:fixture}:[];await r.fulfill({json:body,headers:{"access-control-allow-origin":"*"}})});
 await p.goto(base);await btn(p,"Enable Native 3D Mode").click();await p.getByLabel("Backend API").fill(new URL("/api/v1",base).href);await btn(p,"Connect").click();await p.getByRole("status").filter({hasText:"Isolated demo API"}).waitFor();await btn(p,"Screening Register").click();await btn(p,"Run server sample batch").click();let select=async id=>p.getByRole("row").filter({hasText:id}).getByRole("button",{name:"Open native case builder",exact:true}).click();
 if(prior){await select("LINE-A");await p.getByLabel("Bend Radius (xD)").fill("3");await p.getByLabel("FEA Node ID").fill("2020");await p.getByLabel("Plant Z-Rotation (deg)").fill("90");await p.getByLabel("Mesh resolution").selectOption("fine");await p.getByLabel("Duration (s)",{exact:true}).fill("8");await btn(p,"Screening Register").click();}
 await select("LINE-B");assert.ok(await btn(p,"Launch Solver Job").isDisabled());let j=JSON.parse(await get(p,"Export native case JSON",prior?"B-after-A.json":"B-fresh.json"));let evidence=JSON.parse(await get(p,"Export native transfer evidence JSON",prior?"B-after-A-evidence.json":"B-fresh-evidence.json"));assert.deepEqual(evidence.request,j);assert.equal(evidence.reviewed,false);assert.equal(evidence.source.line_id,"LINE-B");await p.context().close();return j;}
 const first=await native(false),second=await native(true);assert.deepEqual(first,second);assert.equal(first.dry_run,true);assert.equal(first.bend_radius_d,1.5);assert.equal(first.plant_rotation_deg.rz_deg,0);assert.equal(first.bends[0].node_id,1050);assert.equal(first.mesh_profile,null);checks.push({id:"NATIVE-TRANSFER",freshEqualsAfterOtherCase:true,reviewRequired:true,nativeExecution:false});
 assert.deepEqual(errors,[]);console.log(JSON.stringify({checks,downloads,pageErrors:errors,nativeSolverExecuted:false},null,2));
 await writeFile(join(out,"summary.json"),JSON.stringify({checks,downloads,pageErrors:errors,nativeSolverExecuted:false},null,2));
}finally{await browser.close()}
