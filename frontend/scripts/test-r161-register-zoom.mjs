import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {makeCsv,cases500} from './test-r161-register-numerics.mjs';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r161-register');await mkdir(out,{recursive:true});
const scratch=await mkdtemp(join(tmpdir(),'cfdei-r161-zoom-')),layoutOnly=process.env.CFDEI_R161_LAYOUT_ONLY==='1';
let browser,context,extension;const errors=[],blocked=[],checks=[];
try{
 if(layoutOnly){browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});}
 else{const ext=join(scratch,'zoom-extension');await mkdir(ext);await writeFile(join(ext,'manifest.json'),JSON.stringify({manifest_version:3,name:'CFDEI R16.1 zoom evidence',version:'1.0',permissions:['tabs'],background:{service_worker:'background.js'}}));await writeFile(join(ext,'background.js'),'chrome.runtime.onInstalled.addListener(()=>{});');context=await chromium.launchPersistentContext(join(scratch,'profile'),{channel:'chromium',headless:true,viewport:null,serviceWorkers:'allow',args:['--no-sandbox','--disable-dev-shm-usage','--window-size=1440,987',`--disable-extensions-except=${ext}`,`--load-extension=${ext}`]});extension=context.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'))??await context.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith('chrome-extension://'),timeout:30000});}
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===new URL(base).origin&&!u.pathname.includes('/api/'))return r.continue();blocked.push(u.href);return r.abort();});
 const p=context.pages()[0]??await context.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base);
 const metrics=()=>p.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:visualViewport.scale}));
 const initial=await metrics();assert.equal(initial.scale,1);
 await p.getByRole('button',{name:'Screening Register',exact:true}).click();const file=p.getByLabel('Import plant CSV or XLSX',{exact:true});await file.waitFor();await file.setInputFiles({name:'zoom-register.csv',mimeType:'text/csv',buffer:Buffer.from(makeCsv(cases500.slice(0,4)))});await p.locator('[data-plant-status]').filter({hasText:'Imported'}).waitFor();await p.getByRole('button',{name:'Run plant batch locally',exact:true}).click();await p.locator('[data-plant-status]').filter({hasText:'Batch complete'}).waitFor();
 for(const percent of [100,125,150]){
  const z=percent/100;if(layoutOnly)await p.setViewportSize({width:Math.round(1440/z),height:Math.round(900/z)});else{const actual=await extension.evaluate(async({url,z})=>{const tab=(await chrome.tabs.query({})).find(t=>t.url?.startsWith(url));if(!tab?.id)throw Error('Candidate tab not found');await chrome.tabs.setZoom(tab.id,z);return chrome.tabs.getZoom(tab.id);},{url:base,z});assert.ok(Math.abs(actual-z)<.001);await p.waitForFunction(({z,b})=>Math.abs(devicePixelRatio/b.dpr-z)<.02&&Math.abs(innerWidth-b.width/z)<=2&&Math.abs(innerHeight-b.height/z)<=2,{z,b:initial});}
  const m=await metrics();assert.ok(Math.abs(m.width-1440/z)<=2&&Math.abs(m.height-900/z)<=2&&m.scale===1);
  const filter=p.getByLabel('Plant batch status filter',{exact:true});await filter.focus();await filter.press('Home');for(let i=0;i<5;i++)await filter.press('ArrowDown');assert.equal(await filter.inputValue(),'INVALID');
  const inspect=p.getByRole('button',{name:'Review inputs and warnings for REGISTER-000',exact:true});await inspect.press('Enter');const panel=p.getByRole('region',{name:'Selected case inspection'});await panel.waitFor();await p.waitForFunction(()=>document.activeElement?.id==='plant-case-inspector');assert.equal(await panel.getAttribute('data-selected-plant-index'),'0');assert.match(await panel.textContent(),/density_kg_m3/);
  const back=p.getByRole('button',{name:'Return to selected row',exact:true});await back.press('Enter');assert.ok(await inspect.evaluate(e=>e===document.activeElement));await inspect.press('End');assert.ok(await inspect.evaluate(e=>e===document.activeElement));
  const f=p.getByRole('button',{name:'Export filtered view JSON',exact:true}),full=p.getByRole('button',{name:'Export plant batch JSON',exact:true});await f.focus();assert.ok(await f.evaluate(e=>e===document.activeElement&&!e.disabled));await full.focus();assert.ok(await full.evaluate(e=>e===document.activeElement&&!e.disabled));
  assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));await panel.scrollIntoViewIfNeeded();await p.screenshot({path:join(out,'zoom-register-'+percent+'.png'),fullPage:false});checks.push({percent,nativeBrowserZoom:!layoutOnly,keyboardInspection:true,fullFilteredReachable:true,documentOverflow:false});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);assert.equal(checks.length,3);
 const r={mode:layoutOnly?'layout equivalent':'Chromium actual browser zoom',checks,unexpectedNetwork:blocked.length,pageErrors:errors.length,humanTrial:false};await writeFile(join(out,'r161-register-zoom.json'),JSON.stringify(r,null,2));console.log(JSON.stringify(r));
}finally{await context?.close();await browser?.close();await rm(scratch,{recursive:true,force:true});}
