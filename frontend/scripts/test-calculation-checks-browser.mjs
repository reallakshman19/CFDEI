import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','calculation-checks');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'}),page=await context.newPage();
const errors=[],external=[],checks=[];
page.on('pageerror',e=>errors.push(e.message));
await context.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.origin+u.pathname),r.abort())});
const button=n=>page.getByRole('button',{name:n,exact:true}),field=k=>page.locator(`[data-field="${k}"]`),panel=page.locator('details[aria-label="Calculation input checks"]');
try{
 await page.goto(base);await button('Use editable example').click();await panel.waitFor();await panel.locator('summary').click();
 await field('od_m').fill('');await panel.getByRole('button',{name:/Pipe OD .* is not entered/}).waitFor();checks.push('Active FIT case reports a missing required diameter');
 await panel.getByRole('button',{name:/Pipe OD .* is not entered/}).click();assert.equal(await field('od_m').evaluate(e=>document.activeElement===e),true);checks.push('Warning focuses the exact case field');
 await field('od_m').fill('invalid');await panel.getByRole('button',{name:/Pipe OD .* must be a finite number/}).waitFor();checks.push('Non-numeric input is distinguished from missing input');
 await field('od_m').fill('.1');assert.equal(await panel.getByRole('button',{name:/Pipe OD .* (is not entered|must be a finite number)/}).count(),0);checks.push('Correcting a field updates warnings immediately');
 await field('velocity_m_s').fill('0');assert.equal(await panel.getByRole('button',{name:/Enter a mass flow or velocity/}).count(),0);checks.push('Explicit zero velocity is not treated as missing');
 assert.ok(await button('Export JSON').isEnabled());checks.push('Warnings do not disable case export');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);checks.push('No page errors or external requests');
 await page.screenshot({path:join(out,'calculation-checks.png')});await writeFile(join(out,'report.json'),JSON.stringify({checks,errors,external},null,2));console.log(JSON.stringify({passed:checks.length,checks}));
}finally{await context.close();await browser.close()}
