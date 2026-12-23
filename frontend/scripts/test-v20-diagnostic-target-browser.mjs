import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile,mkdtemp,rm} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {tmpdir} from 'node:os';
import {profiles} from '../src/engineering/profiles.ts';
import {run} from '../src/engineering/runner.ts';
import {meshProbe} from '../src/workspace/diagnosticVisual.ts';
import {project,withDigest,meshCsv} from '../src/engineering/project.ts';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','v20-diagnostic-targets');await mkdir(out,{recursive:true});
const native=process.env.CFDEI_V20_DIAG_NATIVE_ZOOM==='1',scratch=await mkdtemp(join(tmpdir(),'cfdei-v20-diag-'));let browser,c,ext;
if(native){const dir=join(scratch,'extension');await mkdir(dir);await writeFile(join(dir,'manifest.json'),JSON.stringify({manifest_version:3,name:'CFDEI V20 Diagnostic Zoom',version:'1.0',permissions:['tabs'],background:{service_worker:'background.js'}}));await writeFile(join(dir,'background.js'),'chrome.runtime.onInstalled.addListener(()=>{});');c=await chromium.launchPersistentContext(join(scratch,'profile'),{channel:'chromium',headless:true,viewport:null,acceptDownloads:true,args:['--no-sandbox','--disable-dev-shm-usage','--window-size=1440,987',`--disable-extensions-except=${dir}`,`--load-extension=${dir}`]});ext=c.serviceWorkers().find(w=>w.url().startsWith('chrome-extension://'))??await c.waitForEvent('serviceworker',{predicate:w=>w.url().startsWith('chrome-extension://'),timeout:30000});}
else{browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});c=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900},acceptDownloads:true})}
const p=c.pages()[0]??await c.newPage(),errors=[],blocked=[],rows=[],checks=[],zoom=[];
p.on('pageerror',e=>errors.push(e.message));await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/'))return r.continue();blocked.push(u.href);return r.abort();});
const btn=n=>p.getByRole('button',{name:n,exact:true}),label=n=>p.getByLabel(n,{exact:true}),chip=k=>p.locator('[data-visual-field="'+k+'"]'),field=k=>p.locator('[data-field="'+k+'"]'),status=()=>p.locator('[data-local-status]'),menu=()=>p.getByRole('menu');
const calc=async()=>{await btn('Calculate locally').click();await status().filter({hasText:'Calculated'}).waitFor();};
// Export is far below the visual editor. Focus it and scroll it into view before
// arming a real pointer/keyboard activation; require a stable, unobstructed target
// across animation frames after scrolling (not just before Playwright scrolls).
// Capture trusted control and synthetic anchor click diagnostics if Chromium
// misses a download. No click retry, synthetic control activation or JSON bypass.
let exportsCompleted=0;
const downloaded=async(name='Export JSON',filename='cfdei-local-case.json',activation='pointer')=>{
 const control=btn(name);await control.waitFor({state:'visible'});
 await p.waitForFunction(name=>Array.from(document.querySelectorAll('button')).some(e=>e.textContent===name&&!e.disabled),name);
 await control.focus();await control.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
 await control.evaluate(e=>new Promise((resolve,reject)=>{let previous='',steady=0,frames=0;
   const frame=()=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y),key=[r.x,r.y,r.width,r.height,scrollY].join(',');
     steady=key===previous&&e.isConnected&&!e.disabled&&e===document.activeElement&&!!hit&&e.contains(hit)?steady+1:0;previous=key;
     if(steady>=3)resolve();else if(++frames>=180)reject(Error('Export target never settled unobstructed and enabled'));else requestAnimationFrame(frame);};requestAnimationFrame(frame); }));
 await p.evaluate(name=>{window.__exportEvents=[];const capture=e=>{const t=e.target;if(t instanceof Element&&((t.closest('button')?.textContent===name)||(t instanceof HTMLAnchorElement&&t.download))){window.__exportEvents.push({type:e.type,tag:t.tagName,trusted:e.isTrusted,active:navigator.userActivation.isActive,disabled:t.disabled??null,download:t.download??null});}};document.addEventListener('click',capture,{capture:true,once:false,signal:(window.__exportController=new AbortController()).signal});},name);
 try{const [file]=await Promise.all([p.waitForEvent('download'),activation==='keyboard'?control.press('Enter'):control.click()]);assert.equal(file.suggestedFilename(),filename);const actual=await readFile(await file.path(),'utf8');const events=await p.evaluate(()=>window.__exportEvents);assert.ok(events.some(e=>e.tag==='BUTTON'&&e.trusted&&e.active&&!e.disabled),'Missing trusted export activation');assert.ok(events.some(e=>e.tag==='A'&&e.download===filename),'Missing actual download anchor activation');exportsCompleted++;return actual;}
 catch(e){console.error('Export failure',JSON.stringify({number:exportsCompleted+1,activation,events:await p.evaluate(()=>window.__exportEvents).catch(()=>[])}));throw e;}
 finally{await p.evaluate(()=>window.__exportController?.abort()).catch(()=>{});}
};
const json=async activation=>JSON.parse(await downloaded('Export JSON','cfdei-local-case.json',activation));
const shot=async n=>p.screenshot({path:join(out,n+'.png'),fullPage:false});
const family={FIT_SUPPORT:'FIT',FLOW2D:'Advanced Diagnostics',DFG2D:'Advanced Diagnostics',ACOUSTIC2D:'Advanced Diagnostics'};
const pan=()=>p.locator('[data-diagnostic-plan]');
const probe=()=>p.locator('[data-mesh-probe]');
const methodResult=()=>p.locator('[data-local-status]');
const waitResult=()=>methodResult().filter({hasText:'Calculated'}).waitFor({timeout:90000});
async function choose(m){const tab=p.getByRole('tab',{name:family[m],exact:true});if(await tab.getAttribute('aria-selected')!=='true')await tab.click();await label('Local method').selectOption(m);await p.locator('[data-method-visual="'+m+'"]').waitFor();}
async function calculate(m){await btn(m==='DFG2D'?'Run DFG preview':'Calculate locally').click();await waitResult();}
async function same(actual,m){const expected=run(m,actual.inputs),digest=await withDigest(project(m,actual.inputs,expected,'Calculated'));assert.equal(actual.input_sha256,digest.input_sha256);assert.deepEqual(actual.result,JSON.parse(JSON.stringify(expected)));return actual;}
async function configured(m){await choose(m);await btn('Use editable example').click();if(m==='DFG2D')await btn('Load short preview').click();await calculate(m);const a=await same(await json(),m);if(m!=='DFG2D'){const o=await withDigest(project(m,profiles[m].reference,run(m,profiles[m].reference),'Calculated'));assert.equal(a.input_sha256,o.input_sha256);}else{assert.equal(a.run_mode,'preview');assert.ok(a.result.values.steps<=120);}return a;}
async function setVis(k,value){await chip(k).click();const q=label('Proposed visual value');if(await q.evaluate(e=>e.tagName==='SELECT'))await q.selectOption(value);else await q.fill(value);await btn('Apply visual change').click();}
async function probeCheck(a){const m=a.result.mesh,output=probe().locator('output'),raster=probe().locator('canvas');await probe().waitFor();assert.equal(await raster.getAttribute('width'),'512');assert.equal(await raster.getAttribute('height'),'192');
 const k=m.active.indexOf(0)>=0?m.active.indexOf(0):m.field.length-1,i=k%m.nx,j=Math.floor(k/m.nx),q=meshProbe(m,i,j);
 await label('Probe cell i').fill(String(i));await label('Probe cell j').fill(String(j));
 for(const [key,value] of Object.entries({i,j,x:q.x_m,y:q.y_m,active:q.active}))assert.equal(Number(await output.getAttribute('data-probe-'+key)),value);
 if(q.active)assert.equal(Number(await output.getAttribute('data-probe-value')),q.field);else{assert.equal(await output.getAttribute('data-probe-value'),null);assert.match(await output.textContent(),/Solid/);}
 const csv=await downloaded('Export mesh CSV','cfdei-local-mesh.csv');assert.equal(csv,meshCsv(a.result));
 await raster.press('Home');assert.equal(await output.getAttribute('data-probe-i'),'0');assert.equal(await output.getAttribute('data-probe-j'),'0');await raster.press('ArrowRight');assert.equal(await output.getAttribute('data-probe-i'),'1');await raster.press('ArrowUp');assert.equal(await output.getAttribute('data-probe-j'),'1');
 const box=await raster.boundingBox(),ii=Math.floor(m.nx*.37),jj=Math.floor(m.ny*.37),x=box.width*(ii+.5)/m.nx,y=box.height*(m.ny-jj-.5)/m.ny;await raster.click({position:{x,y}});assert.equal(Number(await output.getAttribute('data-probe-i')),ii);assert.equal(Number(await output.getAttribute('data-probe-j')),jj);
 const sameResult=await json('keyboard');assert.equal(sameResult.input_sha256,a.input_sha256);assert.deepEqual(sameResult.result,a.result);return {nx:m.nx,ny:m.ny,solid:m.active.filter(x=>!x).length};}
const target=k=>p.locator('[data-diagnostic-target="'+k+'"]');
try{
 await p.goto(base);await btn('Use editable example').waitFor();
 for(const [m,k,val] of [['FIT_SUPPORT','span_m','10'],['FLOW2D','lx_m','0.2'],['DFG2D','diameter_m','0.12'],['ACOUSTIC2D','ly_m','0.7']]){
  const baseResult=await configured(m);await target(k).waitFor();await target(k).press('Shift+F10');await menu().waitFor();await p.getByRole('menuitem',{name:'Edit exact value…'}).click();const proposal=label('Proposed visual value');assert.ok(await proposal.evaluate(e=>e===document.activeElement));await proposal.fill(val);await btn('Cancel visual change').click();const sameResult=await json('keyboard');assert.equal(sameResult.input_sha256,baseResult.input_sha256);assert.deepEqual(sameResult.result,baseResult.result);
  const pointer=target(k);await pointer.scrollIntoViewIfNeeded();const xy=await pointer.evaluate(e=>{const r=e.getBoundingClientRect();for(const x of [.5,.25,.75,.15,.85])for(const y of [.5,.3,.7,.15,.85]){const p={x:r.x+r.width*x,y:r.y+r.height*y};if(document.elementFromPoint(p.x,p.y)?.closest('[data-diagnostic-target]')===e)return p}throw Error('No visible direct diagnostic target')});await p.mouse.click(xy.x,xy.y);await proposal.fill(val);await btn('Apply visual change').click();const changed=await json('keyboard');assert.equal(Number(changed.inputs[k]),Number(val));assert.equal(changed.result,null);await btn('Undo visual edit').click();assert.equal((await json('keyboard')).input_sha256,baseResult.input_sha256);await btn('Redo visual edit').click();await calculate(m);const final=await same(await json('keyboard'),m);if(final.result.mesh)await probeCheck(final);
  await target(k).focus();await target(k).scrollIntoViewIfNeeded();await shot(m.toLowerCase()+'-direct-focus');checks.push(m+' direct SVG region preview, cancel, stale, undo/redo and actual Worker parity');
 }
 await configured('FLOW2D');await setVis('geometry','cylinder');await setVis('lx_m','.2');await setVis('nx','24');await setVis('radius_m','.02');await setVis('center_x_m','.1');await setVis('center_y_m','.05');await setVis('steps','20');await setVis('dt_s','.001');await target('radius_m').press('Enter');await label('Proposed visual value').fill('.018');await btn('Apply visual change').click();await target('center_x_m').press('Shift+F10');await menu().waitFor();await p.getByRole('menuitem',{name:'Edit exact value…'}).click();await label('Proposed visual value').fill('.11');await btn('Apply visual change').click();await calculate('FLOW2D');const f=await same(await json('keyboard'),'FLOW2D');assert.ok(f.result.values.solid_cells>0);await probeCheck(f);checks.push('Actual cylinder radius/center X direct geometry targets and solid mesh probe parity');
 await configured('DFG2D');assert.equal(await target('center_x_m').count(),0);assert.equal(await target('center_y_m').count(),0);assert.equal(await target('lx_m').count(),0);assert.equal(await target('ly_m').count(),0);assert.equal(await target('diameter_m').count(),1);
 await configured('ACOUSTIC2D');assert.match(await p.locator('[data-diagnostic-diagram="ACOUSTIC2D"]').textContent(),/Pressure release x=0 · other walls rigid/);assert.equal(await p.locator('[data-diagnostic-target*=boundary]').count(),0);checks.push('No invented fixed DFG centre, domain or acoustic boundary control');
 if(native){const initial=await p.evaluate(()=>({width:innerWidth,height:innerHeight,dpr:devicePixelRatio}));for(const percent of [100,125,150]){const z=percent/100,actual=await ext.evaluate(async({url,z})=>{const t=(await chrome.tabs.query({})).find(t=>t.url?.startsWith(url));if(!t?.id)throw Error('Tab not found');await chrome.tabs.setZoom(t.id,z);return chrome.tabs.getZoom(t.id)},{url:base,z});assert.ok(Math.abs(actual-z)<.001);await p.waitForFunction(({z,b})=>Math.abs(devicePixelRatio/b.dpr-z)<.02&&Math.abs(innerWidth-b.width/z)<=2&&Math.abs(innerHeight-b.height/z)<=2,{z,b:initial});await target('ly_m').press('Shift+F10');await menu().waitFor();await p.getByRole('menuitem',{name:'Edit exact value…'}).click();const control=label('Proposed visual value');await control.scrollIntoViewIfNeeded();assert.ok(await control.evaluate(e=>{const r=e.getBoundingClientRect();return document.activeElement===e&&r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth}));assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));const cdp=await c.newCDPSession(p),cap=await cdp.send('Page.captureScreenshot',{format:'png',fromSurface:true});await writeFile(join(out,'zoom-'+percent+'-viewport.png'),Buffer.from(cap.data,'base64'));await cdp.detach();await btn('Cancel visual change').click();zoom.push({percent,nativeBrowserZoom:true,visibleFocus:true,documentOverflow:false})}}
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);await writeFile(join(out,'v20-diagnostic-target-browser.json'),JSON.stringify({passed:checks.length,checks,exportsCompleted,zoom,engineeringQualified:false,unexpectedNetwork:blocked,pageErrors:errors},null,2));console.log('PASS',checks.length,exportsCompleted);
}finally{await c.close();await browser?.close();await rm(scratch,{recursive:true,force:true})}
