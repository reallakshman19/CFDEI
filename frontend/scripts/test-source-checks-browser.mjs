// Real pinned public WT01 UXML; owner files are never sent to CI.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
const engineName=process.env.CFDEI_BROWSER??'chromium',engine={chromium,firefox,webkit}[engineName];
if(!engine)throw Error('Unsupported browser '+engineName);
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/';
const fixture=process.env.CFDEI_OWNER_UXML??join(process.env.CFDEI_UXML_SOURCE??'','tests/fixtures/uxml-cii/WT01_C2.uxml');
const source=await readFile(fixture),hash=b=>createHash('sha256').update(b).digest('hex');
assert.equal(hash(source),'1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c','Use pinned public WT01');
const output=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','source-checks',engineName);await mkdir(output,{recursive:true});
const browser=await engine.launch(engineName==='chromium'?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{ });
const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'}),page=await ctx.newPage();
const errors=[],external=[],checks=[];page.on('pageerror',e=>errors.push(e.message));
await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
try{
 await page.goto(base);await page.getByRole('button',{name:'Desktop model workspace',exact:true}).click();await page.getByRole('tab',{name:'FIT',exact:true}).click();await page.getByRole('button',{name:'Open FIT network modal editor',exact:true}).click();
 const fit=page.locator('[data-v15-fit]'),scope=fit.getByText('Modal scope, files and example',{exact:true});if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
 await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:'WT01_C2.uxml',mimeType:'application/xml',buffer:source});await fit.getByRole('button',{name:'Confirm modal replacement',exact:true}).click();await fit.getByRole('button',{name:'Open full 3D source network',exact:true}).click();
 const spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'}),button=name=>spatial.getByRole('button',{name,exact:true}),svg=spatial.locator('svg[data-spatial-canvas="true"]');await svg.waitFor();
 const download=async name=>{const [f]=await Promise.all([page.waitForEvent('download'),button(name).click()]);return readFile(await f.path())};
 const topologyBefore=await download('Export working topology evidence');assert.equal(hash(await download('Download original UXML')),hash(source));checks.push('Pinned public source and topology exports have established pre-check bytes');
 if((await button('Focus model').getAttribute('aria-pressed'))!=='true')await button('Focus model').click();assert.equal(await spatial.locator('.spatial-inspector').count(),0);
 await button('Source checks').click();const panel=spatial.getByRole('region',{name:'Imported source model checks'});await panel.waitFor();assert.equal(await panel.locator('..').evaluate(e=>e.open),true);checks.push('Source checks opens the inspector and its details from focused mode');
 assert.match(await panel.innerText(),/no explicit DRY-MASS-KG/i);assert.match(await panel.innerText(),/no mass is assumed/i);checks.push('Missing dry mass and the non-assumption of mass are visible as warnings');
 await panel.getByLabel('Source warning category',{exact:true}).selectOption('weight');const weightRows=panel.locator('ul[aria-label="Source model check findings"] > li');assert.ok(await weightRows.count()>0);for(const row of await weightRows.all())assert.match(await row.innerText(),/Warning · weight/);
 const sourceButton=panel.getByRole('button',{name:/^Locate source /}).first(),sourceLabel=await sourceButton.getAttribute('aria-label'),sourceId=sourceLabel.slice('Locate source '.length);await panel.getByLabel('Find source warning',{exact:true}).fill(sourceId);assert.ok(await weightRows.count()>0);for(const row of await weightRows.all())assert.ok((await row.innerText()).toLowerCase().includes(sourceId.toLowerCase()));
 await panel.getByLabel('Find source warning',{exact:true}).fill('no-such-source-9e7f');assert.match(await panel.innerText(),/No matching source warnings/);await panel.getByLabel('Find source warning',{exact:true}).fill('');await panel.getByLabel('Source warning category',{exact:true}).selectOption('all');checks.push('Category and source-ID search filter warnings without changing source or losing the full count');
 await panel.getByLabel('Calculation for source model checks',{exact:true}).selectOption('FIT');const text=await panel.innerText();assert.match(text,/Not assessed:/);assert.match(text,/Flow phase, density/);checks.push('FIT inputs stored outside geometry are explicitly not assessed');
 const locate=panel.getByRole('button',{name:/^Locate source /}).first();await locate.waitFor();await locate.click();await button('Center on selected').waitFor();checks.push('A source-specific finding selects a represented working-graph object');
 assert.deepEqual(await download('Export working topology evidence'),topologyBefore);assert.equal(hash(await download('Download original UXML')),hash(source));checks.push('Checking and navigation preserve exact working topology and source bytes');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);checks.push('No page errors or unexpected network requests');
 await page.screenshot({path:join(output,'source-model-checks.png')});await writeFile(join(output,'report.json'),JSON.stringify({engine:engineName,checks,errors,external,sourceHash:hash(source)},null,2));console.log(JSON.stringify({engine:engineName,passed:checks.length,checks}));
}finally{await ctx.close();await browser.close()}
