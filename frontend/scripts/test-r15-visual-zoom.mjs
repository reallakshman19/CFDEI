import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r15-visual');await mkdir(out,{recursive:true});
const scratch=await mkdtemp(join(tmpdir(),'cfdei-r15-zoom-')),layoutOnly=process.env.CFDEI_R15_LAYOUT_ONLY==='1';
let browser,context,extension;const errors=[],blocked=[],checks=[];
try{
 if(layoutOnly){browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});}
 else{const ext=join(scratch,'zoom-extension');await mkdir(ext);await writeFile(join(ext,'manifest.json'),JSON.stringify({manifest_version:3,name:'CFDEI R15 zoom evidence',version:'1.0',permissions:['tabs'],background:{service_worker:'background.js'}}));await writeFile(join(ext,'background.js'),'chrome.runtime.onInstalled.addListener(()=>{});');context=await chromium.launchPersistentContext(join(scratch,'profile'),{channel:'chromium',headless:true,viewport:null,serviceWorkers:'allow',args:['--no-sandbox','--disable-dev-shm-usage','--window-size=1440,987',`--disable-extensions-except=${ext}`,`--load-extension=${ext}`]});extension=context.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'))??await context.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith('chrome-extension://'),timeout:30000});}
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===new URL(base).origin&&!u.pathname.includes('/api/'))return r.continue();blocked.push(u.href);return r.abort();});
 const p=context.pages()[0]??await context.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base);
 const metrics=()=>p.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio,scale:visualViewport.scale}));
 const initial=await metrics();assert.equal(initial.scale,1);
 for(const percent of [100,125,150]){
  const z=percent/100;if(layoutOnly)await p.setViewportSize({width:Math.round(1440/z),height:Math.round(900/z)});else{const actual=await extension.evaluate(async({url,z})=>{const tab=(await chrome.tabs.query({})).find(t=>t.url?.startsWith(url));if(!tab?.id)throw Error('Candidate tab not found');await chrome.tabs.setZoom(tab.id,z);return chrome.tabs.getZoom(tab.id);},{url:base,z});assert.ok(Math.abs(actual-z)<.001);await p.waitForFunction(({z,b})=>Math.abs(devicePixelRatio/b.dpr-z)<.02&&Math.abs(innerWidth-b.width/z)<=2&&Math.abs(innerHeight-b.height/z)<=2,{z,b:initial});}
  const m=await metrics();assert.ok(Math.abs(m.width-1440/z)<=2&&Math.abs(m.height-900/z)<=2&&m.scale===1);
  for(const [family,method,key] of [['FIP','FIP_EI','length_m'],['FIP','FIP','length_m'],['FIP','BRANCH_ACOUSTIC','modes'],['TW','TW_EI','length_m'],['TW','TW','mounting'],['SBC','SBC','od_m']]){
   const tab=p.getByRole('tab',{name:family,exact:true});if(await tab.getAttribute('aria-selected')!=='true')await tab.click();await p.getByLabel('Local method',{exact:true}).selectOption(method);await p.getByRole('button',{name:'Use editable example',exact:true}).click();await p.locator('[data-method-visual="'+method+'"]').waitFor();
   const chip=p.locator('[data-visual-field="'+key+'"]');await chip.evaluate(e=>e.scrollIntoView({block:'center'}));await chip.press('Shift+F10');const menu=p.getByRole('menu');await menu.waitFor();assert.ok(await menu.evaluate(e=>{const b=e.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight;}),'Context menu clipped '+method+' '+percent);
   await p.keyboard.press('Escape');assert.ok(await chip.evaluate(e=>e===document.activeElement&&e.matches(':focus-visible')));assert.equal(await p.locator('[data-visual-editor]').count(),0);
   if(method==='FIP'||method==='BRANCH_ACOUSTIC'){await p.getByRole('button',{name:method==='FIP'?'Edit ordered segments':'Edit acoustic graph',exact:true}).click();const doc=await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);assert.ok(doc,'Graph table document overflow '+method+' '+percent);await p.getByRole('button',{name:'Cancel acoustic draft',exact:true}).click();}
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Document overflow '+method+' '+percent);
   // Representative focus evidence at each zoom without exploding artifact size.
   if(method===({100:'FIP_EI',125:'BRANCH_ACOUSTIC',150:'TW'})[percent])await p.screenshot({path:join(out,'zoom-'+percent+'-'+method.toLowerCase()+'.png'),fullPage:false});
   checks.push({method,percent,nativeBrowserZoom:!layoutOnly,contextMenuKeyboard:true,documentOverflow:false});
  }
 }
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);assert.equal(checks.length,18);
 const r={mode:layoutOnly?'layout equivalent':'Chromium actual browser zoom',checks,unexpectedNetwork:blocked.length,pageErrors:errors.length,humanTrial:false};await writeFile(join(out,'r15-visual-zoom.json'),JSON.stringify(r,null,2));console.log(JSON.stringify(r));
}finally{await context?.close();await browser?.close();await rm(scratch,{recursive:true,force:true});}
