import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {profiles} from '../src/engineering/profiles.ts';
import {run} from '../src/engineering/runner.ts';
import {meshProbe} from '../src/workspace/diagnosticVisual.ts';
import {project,withDigest,meshCsv} from '../src/engineering/project.ts';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r153-advanced');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const c=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900},acceptDownloads:true});const p=await c.newPage(),errors=[],blocked=[],rows=[],checks=[];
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
try{
 await p.goto(base);await btn('Use editable example').waitFor();
 for(const [m,k,val] of [['FIT_SUPPORT','span_m','10'],['FLOW2D','pressure_gradient_pa_m','-100'],['DFG2D','cells_per_diameter','12'],['ACOUSTIC2D','lx_m','1.2']]){
  const baseline=await configured(m);await p.evaluate(()=>scrollTo(0,0));const layout=await p.evaluate(()=>{const v=document.querySelector('[data-method-visual]').getBoundingClientRect(),i=document.querySelector('.fit-input-inspector').getBoundingClientRect();return {canvasY:v.y,inspectorY:i.y,canvasX:v.x,inspectorX:i.x,overflow:document.documentElement.scrollWidth>innerWidth+1};});assert.ok(layout.canvasY<850&&layout.canvasX<layout.inspectorX&&Math.abs(layout.canvasY-layout.inspectorY)<5&&!layout.overflow);await shot(m.toLowerCase()+'-reference');await p.locator('[data-method-visual] .r15-diagram').first().screenshot({path:join(out,m.toLowerCase()+'-schematic.png')});
  await chip(k).click({button:'right'});await p.getByRole('menu').waitFor();await p.keyboard.press('Escape');assert.equal(await chip(k).evaluate(e=>e===document.activeElement),true);
  await chip(k).press('Shift+F10');await p.getByRole('menuitem',{name:'Edit exact value…'}).click();const proposed=label('Proposed visual value');assert.equal(await proposed.evaluate(e=>e===document.activeElement),true);await proposed.fill(val);await btn('Cancel visual change').click();const cancelled=await json();assert.equal(cancelled.input_sha256,baseline.input_sha256);assert.deepEqual(cancelled.result,baseline.result);
  await chip(k).press('Enter');await btn('Apply visual change').click();assert.equal((await json()).input_sha256,baseline.input_sha256);
  await chip(k).click();await proposed.fill('NaN');assert.ok(await btn('Apply visual change').isDisabled());await proposed.press('Escape');
  await setVis(k,val);const changed=await json();assert.equal(changed.result,null);assert.notEqual(changed.input_sha256,baseline.input_sha256);assert.equal(Number(changed.inputs[k]),Number(val));assert.equal(await probe().count(),0);
  await btn('Undo visual edit').click();const undo=await json();assert.equal(undo.input_sha256,baseline.input_sha256);assert.equal(undo.result,null);await btn('Redo visual edit').click();assert.equal((await json()).input_sha256,changed.input_sha256);
  await calculate(m);const final=await same(await json(),m);const timingEl=p.locator('[data-run-timing]').filter({hasText:'Result to render frame'});await timingEl.waitFor();const timing=await timingEl.textContent();let probed=null;
  if(final.result.mesh){probed=await probeCheck(final);await probe().screenshot({path:join(out,m.toLowerCase()+'-probe.png')});}
  await chip(k).press('Shift+F10');await p.getByRole('menuitem',{name:'Inspect input field'}).click();assert.equal(await field(k).evaluate(e=>e===document.activeElement),true);
  rows.push({method:m,baselineDigest:baseline.input_sha256,changedDigest:changed.input_sha256,layout,probed,timing});checks.push(m+' exact input/worker parity, preview/cancel/no-op, keyboard and undo/redo'+(probed?', exact probe/CSV':''));
 }
 // FIT criterion preview range and independent worker result.
 await configured('FIT_SUPPORT');await setVis('span_m','10');assert.match(await pan().textContent(),/flexible/);assert.equal(await p.locator('[data-result="support"]').count(),0);await calculate('FIT_SUPPORT');assert.equal((await json()).result.values.support,'flexible');await chip('od_mm').click();await label('Proposed visual value').fill('59');assert.ok(await btn('Apply visual change').isDisabled());await btn('Cancel visual change').click();checks.push('FIT criterion preview, out-of-range OD guard and independent calculated class');
 // FLOW cylinder actual geometry, signed gradient and stability reject.
 await configured('FLOW2D');await setVis('geometry','cylinder');assert.equal(await pan().getAttribute('data-gate'),'review');await setVis('lx_m','.2');await setVis('nx','24');await setVis('radius_m','.02');await setVis('center_x_m','.1');await setVis('center_y_m','.05');await setVis('steps','20');await setVis('dt_s','.001');assert.equal(await pan().getAttribute('data-gate'),'ready');await calculate('FLOW2D');let r=await same(await json(),'FLOW2D');assert.ok(r.result.values.solid_cells>0);await probeCheck(r);await probe().screenshot({path:join(out,'flow-cylinder-probe.png')});await setVis('dt_s','1');assert.match(await pan().textContent(),/viscous stability limit exceeded/);await btn('Calculate locally').click();await methodResult().filter({hasText:'Review input'}).waitFor();assert.equal((await json()).result,null);assert.equal(await probe().count(),0);checks.push('FLOW actual cylinder/solid probe and worker stability rejection');
 // ACOUSTIC fixed-condition solver limit, no unsupported wall setting.
 await configured('ACOUSTIC2D');assert.match(await p.locator('[data-diagnostic-diagram="ACOUSTIC2D"]').textContent(),/Pressure release x=0 · other walls rigid/);await setVis('nx','32');await setVis('ny','20');assert.match(await pan().textContent(),/480 free nodes/);await btn('Calculate locally').click();await methodResult().filter({hasText:'Review input'}).waitFor();assert.equal((await json()).result,null);assert.equal(await probe().count(),0);checks.push('ACOUSTIC fixed BC and dense limit enforced by existing worker');
 // DFG preview/reference separation, long reference cancellation, stale mesh removal.
 await configured('DFG2D');assert.match(await p.locator('[data-dfg-receipt]').textContent(),/Diagnostic preview/);assert.equal(await p.locator('[data-dfg-visual-mode]').getAttribute('data-dfg-visual-mode'),'preview');await btn('Use editable example').click();assert.equal(await p.locator('[data-dfg-visual-mode]').getAttribute('data-dfg-visual-mode'),'reference');assert.equal(await probe().count(),0);await setVis('duration_s','60');await setVis('cells_per_diameter','30');await btn('Run DFG reference').click();await methodResult().filter({hasText:'Running local worker'}).waitFor();await p.getByRole('progressbar',{name:'Completed DFG steps'}).waitFor();const start=performance.now();await btn('Cancel worker').click();await methodResult().filter({hasText:'Cancelled; inputs retained'}).waitFor();const cancelObservedMs=performance.now()-start;const cancelled=await json();assert.equal(cancelled.inputs.duration_s,'60');assert.equal(cancelled.result,null);assert.equal(cancelled.run_mode,'reference');assert.equal(await probe().count(),0);checks.push('DFG fixed geometry, explicit preview/reference, actual progress/cancel and no stale mesh');
 for(const name of ['MECH','REC','RS']){await p.getByRole('tab',{name,exact:true}).click();assert.ok(await p.getByText(/Bounded diagnostic prototype/).isVisible());assert.equal(await p.getByLabel('Local method',{exact:true}).inputValue(),name);assert.equal(await btn('Calculate locally').count(),1);}
 checks.push('MECH/REC/RS bounded diagnostic prototypes');
 assert.deepEqual(blocked,[]);assert.deepEqual(errors,[]);const report={checks,passed:checks.length,exportsCompleted,methods:rows,methodCount:rows.length,cancelObservedMs,rasterPixels:512*192,unexpectedNetwork:0,pageErrors:0,humanTrial:false,engineering_qualified:false};await writeFile(join(out,'r153-advanced-browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){console.error('Browser diagnostics',JSON.stringify({blocked,errors,body:(await p.locator('body').innerText().catch(()=>'' )).slice(0,2300)}));await p.screenshot({path:join(out,'failed.png')}).catch(()=>{});throw e;}finally{await c.close();await browser.close();}
