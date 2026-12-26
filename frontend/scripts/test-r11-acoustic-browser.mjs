import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const seed=JSON.parse(await readFile(new URL('../tests/r11/inputs.json',import.meta.url),'utf8'));
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4211/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r11');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}),ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true}),p=await ctx.newPage(),errors=[],external=[],checks=[];
p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
const canonical=v=>JSON.stringify(v,(_k,x)=>x&&typeof x==='object'&&!Array.isArray(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
const digest=v=>createHash('sha256').update(canonical(v)).digest('hex');
const panel=p.locator('[data-r11-diagnostic]'),run=panel.getByRole('button',{name:'Run reviewed acoustic diagnostic'}),exp=panel.getByRole('button',{name:'Export acoustic receipt JSON'}),edit=panel.getByLabel('Reviewed acoustic graph JSON');
const make=(r,mode)=>({...seed.common,...r,mode,nodes:r.nodes.map(n=>Array.isArray(n)?{id:n[0],kind:n[1]}:n)});
async function calculate(i){await edit.fill(JSON.stringify(i));assert.ok(await run.isDisabled());assert.ok(await exp.isDisabled());await panel.getByLabel(/I reviewed all acoustic/).check();assert.ok(await run.isDisabled());await panel.getByLabel(/I reviewed terminations/).check();await run.click();await panel.locator('[data-r11-current]').waitFor({timeout:90000});const [file]=await Promise.all([p.waitForEvent('download'),exp.click()]);const receipt=JSON.parse(await readFile(await file.path(),'utf8'));assert.equal(receipt.engineeringQualified,false);assert.equal(receipt.inputSha256,digest(receipt.input));assert.equal(receipt.resultSha256,digest(receipt.result));assert.deepEqual(receipt.input,{...i,geometry_reviewed:true,boundary_reviewed:true});await writeFile(join(out,i.id+'.json'),JSON.stringify(receipt,null,2));return receipt.result;}
try{
 await p.goto(base);await p.getByRole('button',{name:'Desktop model workspace',exact:true}).click();await p.getByRole('tab',{name:'FIP',exact:true}).click();await p.getByRole('button',{name:'Open FIP acoustic network editor',exact:true}).click();
 const method=p.getByLabel('FIP method',{exact:true}),prior=await method.inputValue();await p.locator('summary').filter({hasText:'Reviewed acoustic network diagnostic (opt-in)'}).click();await panel.waitFor();assert.ok(await run.isDisabled());
 const results={modal_cases:[],forced_cases:[],negative_cases:[]};
 for(const raw of seed.forced_cases){const r=await calculate(make(raw,'forced'));assert.equal(r.status,'COMPUTED');results.forced_cases.push({id:raw.id,expected:r.engineering_result});checks.push(raw.id+' actual Worker/download');}
 await p.screenshot({path:join(out,'forced.png'),fullPage:true});
 for(const raw of seed.modal_cases){const r=await calculate(make(raw,'modal'));assert.equal(r.status,'COMPUTED');results.modal_cases.push({id:raw.id,...r.engineering_result});checks.push(raw.id+' actual Worker/download');}
 await p.screenshot({path:join(out,'modal.png'),fullPage:true});
 const resonance=make(seed.forced_cases.find(r=>r.id==='B-FIP-08-RIGID-UNIFORM'),'forced');resonance.id='R11-N15';resonance.frequency_hz=resonance.edges[0][6]/(4*resonance.edges[0][3]);const r=await calculate(resonance);assert.equal(r.status,'NUMERICAL_INVALID');assert.equal(r.engineering_result,null);results.negative_cases.push({id:resonance.id,...r});checks.push('Exact resonance refusal with null engineering result');
 await edit.fill(JSON.stringify(resonance)+' ');assert.ok(await exp.isDisabled());await panel.locator('[data-r11-stale]').waitFor();checks.push('Exact input edit invalidates old receipt and disables export');
 assert.equal(await method.inputValue(),prior);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);checks.push('Existing FIP method unchanged; no page errors or external/API requests');
 await writeFile(join(out,'browser-results.json'),JSON.stringify(results,null,2));await writeFile(join(out,'report.json'),JSON.stringify({passed:checks.length,checks,errors,external,engineeringQualified:false},null,2));console.log(JSON.stringify({passed:checks.length,checks}));
}catch(e){await p.screenshot({path:join(out,'failure.png'),fullPage:true}).catch(()=>{});await writeFile(join(out,'failure.json'),JSON.stringify({error:String(e),body:(await p.locator('body').innerText()).slice(-18000),errors,external},null,2));throw e;}finally{await ctx.close();await browser.close();}
