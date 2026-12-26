import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r01-fip');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}),ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true}),p=await ctx.newPage(),errors=[],external=[],checks=[];
p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
const root=p.locator('[data-v5-fip]'),btn=n=>root.getByRole('button',{name:n,exact:true}),lbl=n=>root.getByLabel(n,{exact:true}),run=()=>btn('Run FIP network locally').click(),current=root.locator('[data-v5-current="yes"]'),review=()=>lbl('Review FIP case').check(),fixture=async n=>{const scope=root.getByText('Acoustic scope, files and examples',{exact:true});if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();await btn(n).click();await btn('Confirm FIP replacement').click()};
try{
 await p.goto(base);await p.getByRole('button',{name:'Desktop model workspace',exact:true}).click();await p.getByRole('tab',{name:'FIP',exact:true}).click();await p.getByRole('button',{name:'Open FIP acoustic network editor',exact:true}).click();
 await fixture('Load star fixture');await lbl('FIP method').selectOption('BRANCH_ACOUSTIC');await lbl('FIP tolerance').fill('.01');await review();await run();await current.waitFor({timeout:90000});
 const [d]=await Promise.all([p.waitForEvent('download'),btn('Export FIP receipt JSON').click()]);const receipt=JSON.parse(await readFile(await d.path())),v=receipt.result.values;
 assert.equal(receipt.inputSha256,createHash('sha256').update(receipt.canonicalInput).digest('hex'));assert.equal(receipt.engineeringQualified,false);assert.equal(receipt.lof,null);
 assert.ok(Math.abs(v.fundamental_hz/85-1)<=.005&&v.maximum_scaled_eigen_residual<=1e-6&&v.maximum_relative_mesh_change<=.01);assert.equal(v.requested_tolerance,.01);assert.ok(v.effective_tolerance<=1e-12);
 await writeFile(join(out,'browser-loose-tolerance-receipt.json'),JSON.stringify(receipt,null,2));await p.screenshot({path:join(out,'01-passed.png'),fullPage:true});checks.push('Actual desktop Worker loose tolerance tightened; frequencies/residual/refinement pass; receipt diagnostic only');
 await lbl('FIP sweeps').fill('1');await review();await run();await root.getByRole('alert').filter({hasText:'NUMERICAL_INVALID'}).waitFor({timeout:90000});assert.equal(await current.count(),0);assert.ok(await btn('Export FIP receipt JSON').isDisabled());assert.ok(await btn('Export FIP result CSV').isDisabled());await p.screenshot({path:join(out,'02-nonconvergence.png'),fullPage:true});checks.push('Forced nonconvergence clears prior result and prevents result export');
 await fixture('Load simple branch fixture');await lbl('FIP method').selectOption('FIP_EI');await lbl('Select graph object').selectOption('edge:B1');await lbl('Acoustic edge idM').fill('.3');await root.getByLabel('Review segment properties',{exact:true}).check();await btn('Preview acoustic segment').click();await btn('Apply acoustic segment').click();await review();
 assert.match(await root.locator('[data-v5-eligibility]').innerText(),/OUT_OF_DOMAIN/);assert.ok(await btn('Run FIP network locally').isDisabled());assert.equal(await current.count(),0);assert.ok(await btn('Export FIP receipt JSON').isDisabled());await p.screenshot({path:join(out,'03-domain-refusal.png'),fullPage:true});checks.push('Oversized sidebranch refused in desktop adapter before worker; no LOF or result export');await p.getByRole('button',{name:'Return to legacy FIP calculator',exact:true}).click();
 await p.getByLabel('Local method',{exact:true}).selectOption('BRANCH_ACOUSTIC');await p.getByRole('button',{name:'Use editable example',exact:true}).click();
 const field=k=>p.locator('[data-field="'+k+'"]'),status=p.locator('[data-local-status]'),calculate=()=>p.getByRole('button',{name:'Calculate locally',exact:true}).click();
 const g={nodes:[{id:'L',condition:'open'},{id:'R',condition:'rigid'}],edges:[{from:'L',to:'R',length_m:1,area_m2:.01,density_kg_m3:1.2,sound_m_s:360,elements:32}]};
 await field('graph_json').fill(JSON.stringify(g));await field('modes').fill('1');await field('tolerance').fill('.01');await field('sweeps').fill('50');await calculate();await status.filter({hasText:'Calculated'}).waitFor({timeout:90000});
 const hz=Number(await p.locator('[data-result="fundamental_hz"]').textContent());assert.ok(Math.abs(hz/90-1)<=.005);
 await field('sweeps').fill('1');await calculate();await status.filter({hasText:'Review input'}).waitFor({timeout:90000});assert.equal(await p.locator('[data-result="fundamental_hz"]').count(),0);
 // The legacy JSON export can retain a draft, never a result from invalid solve.
 const [draft]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:'Export JSON',exact:true}).click()]);const invalid=JSON.parse(await readFile(await draft.path()));assert.equal(invalid.result,null);
 checks.push('Original 250 Hz falsifier through actual legacy Worker: 90 Hz, then invalid sweep returns result:null draft only');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const report={passed:checks.length,checks,errors,external,engineeringQualified:false};await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await p.screenshot({path:join(out,'failure.png'),fullPage:true}).catch(()=>{});await writeFile(join(out,'failure.json'),JSON.stringify({error:String(e),body:(await p.locator('body').innerText()).slice(-18000),errors,external},null,2));throw e}finally{await ctx.close();await browser.close()}
