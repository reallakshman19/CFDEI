import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {parseCsv} from '../src/engineering/plantBatch.ts';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r161-audit');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const c=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900},acceptDownloads:true}),p=await c.newPage(),errors=[],blocked=[];
p.on('pageerror',e=>errors.push(e.message));await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/'))return r.continue();blocked.push(u.href);return r.abort();});
const btn=n=>p.getByRole('button',{name:n,exact:true}),label=n=>p.getByLabel(n,{exact:true}),field=k=>p.locator('[data-field="'+k+'"]');
async function download(n,filename){const b=btn(n);await b.waitFor();await b.focus();await b.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await b.evaluate(e=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));const [f]=await Promise.all([p.waitForEvent('download'),b.press('Enter')]);assert.equal(f.suggestedFilename(),filename);return readFile(await f.path());}
try{
 await p.goto(base);await btn('Use editable example').click();await field('source').fill('=1+1');await btn('Calculate locally').click();await p.locator('[data-local-status]').filter({hasText:'Calculated'}).waitFor();
 const original=JSON.parse(await download('Export JSON','cfdei-local-case.json'));assert.equal(original.inputs.source,'=1+1');
 const exported=await download('Export CSV','cfdei-local-result.csv');const rows=parseCsv(exported.toString()).map(r=>r.cells);assert.equal(rows.find(r=>r[0]==='input'&&r[1]==='source')[2],"'=1+1");await writeFile(join(out,'guarded-result.csv'),exported);
 await p.locator('[data-scalar-hotspot="span_m"]').press('Enter');await label('Proposed canvas value').fill('   ');assert.ok(await btn('Apply scalar change').isDisabled());await btn('Cancel scalar change').click();
 const after=JSON.parse(await download('Export JSON','cfdei-local-case.json'));assert.equal(after.input_sha256,original.input_sha256);assert.deepEqual(after.result,original.result);
 const legacy=await p.evaluate(()=>localStorage.getItem('cfdei-draft/FIT/FIT'));assert.ok(legacy);
 const library=p.locator('.r14-library-entry');await library.locator(':scope > summary').click();await label('New project name').fill('Audit test only');await btn('Create named project').click();await p.locator('[data-r14-status]').filter({hasText:'New local project created'}).waitFor();
 await p.getByRole('checkbox',{name:/Replace current workbench inputs/}).check();await btn('Start new named case').click();await btn('Exit named workspace').waitFor();await btn('Use editable example').click();await field('source').fill('NAMED UNSAVED');
 await btn('Exit named workspace').click();await btn('Keep named workspace').click();assert.equal(await field('source').inputValue(),'NAMED UNSAVED');
 await btn('Exit named workspace').click();await p.screenshot({path:join(out,'named-exit-confirm.png')});await btn('Exit and restore standalone draft').click();await field('source').waitFor();assert.equal(await field('source').inputValue(),'=1+1');assert.equal(await p.evaluate(()=>localStorage.getItem('cfdei-draft/FIT/FIT')),legacy);assert.equal(await btn('Exit named workspace').count(),0);
 await p.getByRole('tab',{name:'TRANS',exact:true}).click();await label('Local method').selectOption('TRANS');await btn('Use editable example').click();await p.locator('[data-visual-field="delta_velocity_m_s"]').press('Enter');await label('Proposed visual value').fill('  ');assert.ok(await btn('Apply visual change').isDisabled());await btn('Cancel visual change').click();
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);const receipt={passed:4,actualDownloads:3,checks:['Actual result CSV formula guard and exact raw JSON','FIT whitespace preview rejected without invalidating result','Named exit cancellation + explicit restore protects standalone autosave','TRANS visual whitespace preview rejected'],unexpectedNetwork:blocked.length,pageErrors:errors.length,humanTrial:false};await writeFile(join(out,'audit-browser.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}finally{await c.close();await browser.close();}
