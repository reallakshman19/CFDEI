import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {profiles} from '../src/engineering/profiles.ts';
import {run} from '../src/engineering/runner.ts';
import {project,withDigest} from '../src/engineering/project.ts';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r15-visual');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const c=await browser.newContext({serviceWorkers:'block',viewport:{width:1440,height:900},acceptDownloads:true});const p=await c.newPage(),errors=[],blocked=[],rows=[],checks=[];
p.on('pageerror',e=>errors.push(e.message));
await c.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/'))return r.continue();blocked.push(u.href);return r.abort();});
const btn=n=>p.getByRole('button',{name:n,exact:true}),label=n=>p.getByLabel(n,{exact:true}),chip=k=>p.locator('[data-visual-field="'+k+'"]'),field=k=>p.locator('[data-field="'+k+'"]'),status=()=>p.locator('[data-local-status]'),visual=()=>p.locator('[data-method-visual]'),menu=()=>p.getByRole('menu');
const calc=async()=>{await btn('Calculate locally').click();await status().filter({hasText:'Calculated'}).waitFor();};
// Export is far below the visual editor. Focus it and scroll it into view before
// arming a real pointer/keyboard activation; require a stable, unobstructed target
// across animation frames after scrolling (not just before Playwright scrolls).
// Capture trusted control and synthetic anchor click diagnostics if Chromium
// misses a download. No click retry, synthetic control activation or JSON bypass.
let exportsCompleted=0;
const json=async(activation='pointer')=>{
 const control=btn('Export JSON');await control.waitFor({state:'visible'});
 await p.waitForFunction(()=>Array.from(document.querySelectorAll('button')).some(e=>e.textContent==='Export JSON'&&!e.disabled));
 await control.focus();await control.evaluate(e=>e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
 await control.evaluate(e=>new Promise((resolve,reject)=>{let previous='',steady=0,frames=0;
   const frame=()=>{const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y),key=[r.x,r.y,r.width,r.height,scrollY].join(',');
     steady=key===previous&&e.isConnected&&!e.disabled&&e===document.activeElement&&!!hit&&e.contains(hit)?steady+1:0;previous=key;
     if(steady>=3)resolve();else if(++frames>=180)reject(Error('Export target never settled unobstructed and enabled'));else requestAnimationFrame(frame);};requestAnimationFrame(frame); }));
 await p.evaluate(()=>{window.__exportEvents=[];const capture=e=>{const t=e.target;if(t instanceof Element&&((t.closest('button')?.textContent==='Export JSON')||(t instanceof HTMLAnchorElement&&t.download))){window.__exportEvents.push({type:e.type,tag:t.tagName,trusted:e.isTrusted,active:navigator.userActivation.isActive,disabled:t.disabled??null,download:t.download??null});}};document.addEventListener('click',capture,{capture:true,once:false,signal:(window.__exportController=new AbortController()).signal});});
 try{const [file]=await Promise.all([p.waitForEvent('download'),activation==='keyboard'?control.press('Enter'):control.click()]);assert.equal(file.suggestedFilename(),'cfdei-local-case.json');const actual=JSON.parse(await readFile(await file.path()));const events=await p.evaluate(()=>window.__exportEvents);assert.ok(events.some(e=>e.tag==='BUTTON'&&e.trusted&&e.active&&!e.disabled),'Missing trusted export activation');assert.ok(events.some(e=>e.tag==='A'&&e.download==='cfdei-local-case.json'),'Missing actual download anchor activation');exportsCompleted++;return actual;}
 catch(e){console.error('Export failure',JSON.stringify({number:exportsCompleted+1,activation,events:await p.evaluate(()=>window.__exportEvents).catch(()=>[])}));throw e;}
 finally{await p.evaluate(()=>window.__exportController?.abort()).catch(()=>{});}
};
const shot=async n=>{await p.screenshot({path:join(out,n+'.png'),fullPage:false});};
const methodFamily={FIP_EI:'FIP',FIP:'FIP',BRANCH_ACOUSTIC:'FIP',TW_EI:'TW',TW:'TW',SBC:'SBC'};
async function choose(method){const tab=p.getByRole('tab',{name:methodFamily[method],exact:true});if(await tab.getAttribute('aria-selected')!=='true')await tab.click();await label('Local method').selectOption(method);await p.locator('[data-method-visual="'+method+'"]').waitFor();}
async function configured(method){await choose(method);await btn('Use editable example').click();await calc();const actual=await json(),reference=profiles[method].reference,oracle=await withDigest(project(method,reference,run(method,reference),'Calculated'));assert.equal(actual.input_sha256,oracle.input_sha256);assert.deepEqual(actual.result,JSON.parse(JSON.stringify(oracle.result)));return actual;}
async function sameCalculation(actual,method){const expected=run(method,actual.inputs),digest=await withDigest(project(method,actual.inputs,expected,'Calculated'));assert.equal(actual.input_sha256,digest.input_sha256);assert.deepEqual(actual.result,JSON.parse(JSON.stringify(expected)));}
try{
 await p.goto(base);await btn('Use editable example').waitFor();
 for(const [method,k,newValue] of [['FIP_EI','length_m','0.4'],['FIP','length_m','1.2'],['BRANCH_ACOUSTIC','modes','3'],['TW_EI','length_m','250'],['TW','tip_force_n','-10'],['SBC','tip_force_n','-5']]){
  const baseline=await configured(method);if(method==='TW_EI'){await p.getByRole('checkbox',{name:/Engineering display units/}).check();}
  await p.evaluate(()=>scrollTo(0,0));const layout=await p.evaluate(()=>{const v=document.querySelector('[data-method-visual]').getBoundingClientRect(),i=document.querySelector('.fit-input-inspector').getBoundingClientRect();return {canvasY:v.y,inspectorY:i.y,canvasX:v.x,inspectorX:i.x,overflow:document.documentElement.scrollWidth>innerWidth+1};});assert.ok(layout.canvasY<850&&layout.canvasX<layout.inspectorX&&Math.abs(layout.canvasY-layout.inspectorY)<5&&!layout.overflow);await shot(method.toLowerCase()+'-reference');await p.locator('[data-method-visual] .r15-diagram').first().screenshot({path:join(out,method.toLowerCase()+'-schematic.png')});
  await chip(k).click({button:'right'});await menu().waitFor();await p.keyboard.press('Escape');assert.equal(await chip(k).evaluate(e=>e===document.activeElement),true);
  await chip(k).press('Shift+F10');await menu().getByRole('menuitem',{name:'Edit exact value…'}).click();const proposed=label('Proposed visual value');assert.equal(await proposed.evaluate(e=>e===document.activeElement),true);await proposed.fill(newValue);
  await btn('Cancel visual change').click();const cancelled=await json();assert.equal(cancelled.input_sha256,baseline.input_sha256);assert.deepEqual(cancelled.result,baseline.result);
  await chip(k).press('Enter');await btn('Apply visual change').click();assert.equal((await json()).input_sha256,baseline.input_sha256);
  await chip(k).click();await proposed.fill('NaN');assert.ok(await btn('Apply visual change').isDisabled());await proposed.press('Escape');
  await chip(k).click();await proposed.fill(newValue);await btn('Apply visual change').click();const changed=await json();assert.equal(changed.result,null);assert.notEqual(changed.input_sha256,baseline.input_sha256);assert.equal(Number(changed.inputs[k]),method==='TW_EI'?.25:Number(newValue));
  await btn('Undo visual edit').click();const undone=await json();assert.equal(undone.input_sha256,baseline.input_sha256);assert.equal(undone.result,null);await btn('Redo visual edit').click();assert.equal((await json()).input_sha256,changed.input_sha256);
  await calc();const edited=await json();await sameCalculation(edited,method);
  if(method==='TW')await p.getByRole('region',{name:'Current normalized thermowell mode'}).waitFor();
  await chip(k).press('Shift+F10');await menu().getByRole('menuitem',{name:'Inspect input field'}).click();assert.equal(await field(k).evaluate(e=>e===document.activeElement),true);
  if(method==='TW_EI')await p.getByRole('checkbox',{name:/Engineering display units/}).uncheck();
  rows.push({method,baselineDigest:baseline.input_sha256,changedDigest:changed.input_sha256,layout});checks.push(method+' reference/worker parity, precision preview, keyboard focus, cancel/no-op/undo/redo');
 }
 // Explicit conditional method configurations: no invented boundary, mass or loading values.
 async function setVis(k,value){await chip(k).click();const q=label('Proposed visual value');if(await q.evaluate(e=>e.tagName==='SELECT'))await q.selectOption(value);else await q.fill(value);await btn('Apply visual change').click();}
 await configured('FIP');assert.equal(await chip('forced_termination').count(),0);await setVis('forcing_hz','50');await setVis('forced_termination','impedance');await setVis('source_pressure_pa','100');await setVis('attenuation_np_m','0.02');await setVis('termination_r','500');await setVis('termination_x','-20');await calc();await sameCalculation(await json(),'FIP');await setVis('forced_termination','open');assert.equal(await chip('termination_r').count(),0);await calc();await sameCalculation(await json(),'FIP');checks.push('FIP explicit forced-response impedance/open controls and unchanged worker results');
 await configured('TW_EI');assert.equal(await chip('reduced_length_m').count(),0);await setVis('shape','stepped');await setVis('reduced_length_m','0.08');await setVis('parent_schedule','80–159');await setVis('gussets','yes');await calc();await sameCalculation(await json(),'TW_EI');
 await configured('TW');assert.equal(await chip('root_translation_n_m').count(),0);await setVis('geometry','stepped');await setVis('reduced_length_m','0.08');await setVis('tip_od_m','0.015');await setVis('mounting','springs');await setVis('root_translation_n_m','100000000');await setVis('root_rotation_nm_rad','100000');await setVis('sensor_point_mass_kg','0.01');await setVis('sensor_point_location_m','0.12');await setVis('sensor_mass_kg_m','0.002');await setVis('added_mass_kg_m','0.003');await setVis('tip_force_n','-10');await calc();await sameCalculation(await json(),'TW');await p.locator('[data-method-visual="TW"] .r15-diagram').first().screenshot({path:join(out,'tw-stepped-springs.png')});checks.push('historical TW step/gussets and FEM stepped spring/point-mass/added-mass conditions');
 await choose('SBC');await btn('Clear inputs').click();await setVis('geometry_score','0.5');await setVis('location_score','0.4');await setVis('main_lof','0.3');await calc();const score=await json();await sameCalculation(score,'SBC');assert.equal(score.result.values.nominal_stress_pa,null);assert.equal(score.result.values.lof,0.4);checks.push('SBC supplied EI score-only; optional beam remains unassessed');
 // Segments: old raw bytes are untouched until explicit apply. Add/reorder/remove in draft.
 const line=await configured('FIP');await btn('Edit ordered segments').click();await btn('Add additional segment').click();assert.ok(await btn('Preview acoustic input').isDisabled());
 const fillSegment=async(i,vals)=>{for(const [name,val] of Object.entries(vals))await label('segments '+i+' '+name).fill(val);};
 await fillSegment(1,{'Length (m)':'0.5','Area (m²)':'0.012','Density (kg/m³)':'1.2','Sound speed (m/s)':'340'});
 await btn('Add additional segment').click();await fillSegment(2,{'Length (m)':'0.25','Area (m²)':'0.008','Density (kg/m³)':'1.2','Sound speed (m/s)':'340'});
 await btn('Move segment 3 up').click();assert.equal(await label('segments 1 Length (m)').inputValue(),'0.25');
 await btn('Preview acoustic input').click();await p.locator('[data-r15-json-preview]').waitFor();assert.equal((await json()).input_sha256,line.input_sha256);await shot('segments-preview');await btn('Cancel acoustic draft').click();assert.equal((await json()).input_sha256,line.input_sha256);
 await btn('Edit ordered segments').click();await btn('Add additional segment').click();await fillSegment(1,{'Length (m)':'0.5','Area (m²)':'0.012','Density (kg/m³)':'1.2','Sound speed (m/s)':'340'});await btn('Preview acoustic input').click();await btn('Apply acoustic input').click();
 const seg=await json();assert.equal(seg.result,null);assert.equal(Number(JSON.parse(seg.inputs.segments_json)[0].length_m),.5);await calc();await sameCalculation(await json(),'FIP');
 await btn('Edit ordered segments').click();await btn('Preview acoustic input').click();const beforeNoop=await json();await btn('Apply acoustic input').click();assert.equal((await json()).input_sha256,beforeNoop.input_sha256);
 await btn('Undo visual edit').click();assert.equal((await json()).input_sha256,line.input_sha256);await btn('Redo visual edit').click();assert.equal((await json()).input_sha256,seg.input_sha256);checks.push('FIP ordered segment draft, explicit preview/cancel/reorder/apply/no-op/undo/redo, worker parity');
 // Graph: preserve unchanged JSON, reject topology invalids, explicit edit and addition.
 const graph=await configured('BRANCH_ACOUSTIC');const node=p.locator('[data-visual-row="nodes-0"]');await node.press('Shift+F10');await menu().getByRole('menuitem',{name:'Edit selected table row…'}).click();await label('nodes 1 Node ID').waitFor();
 await btn('Preview acoustic input').click();await btn('Apply acoustic input').click();const noop=await json();assert.equal(noop.inputs.graph_json,graph.inputs.graph_json);assert.deepEqual(noop.result,graph.result);
 await btn('Edit acoustic graph').click();await label('nodes 2 Node ID').fill('J');assert.ok(await btn('Preview acoustic input').isDisabled());await label('nodes 2 Node ID').fill('A');await label('edges 1 From node').fill('missing');assert.ok(await btn('Preview acoustic input').isDisabled());await label('edges 1 From node').fill('J');
 await btn('Add acoustic node').click();await label('nodes 5 Node ID').fill('D');await label('nodes 5 Boundary condition').selectOption('open');assert.ok(await btn('Preview acoustic input').isDisabled());await btn('Add acoustic edge').click();
 for(const [name,val] of Object.entries({'From node':'J','To node':'D','Length (m)':'0.75','Area (m²)':'0.01','Density (kg/m³)':'1.2','Sound speed (m/s)':'340','Elements':'12'}))await label('edges 4 '+name).fill(val);
 assert.ok(await btn('Remove nodes 5').isDisabled());await btn('Preview acoustic input').click();assert.equal((await json()).input_sha256,graph.input_sha256);await shot('graph-preview');await btn('Apply acoustic input').click();const g=await json();assert.equal(g.result,null);const raw=JSON.parse(g.inputs.graph_json);assert.equal(raw.edges[3].elements,12);assert.equal(raw.edges[3].length_m,.75);assert.equal(raw.nodes[4].id,'D');await calc();await sameCalculation(await json(),'BRANCH_ACOUSTIC');
 await btn('Undo visual edit').click();assert.equal((await json()).input_sha256,graph.input_sha256);await btn('Redo visual edit').click();assert.equal((await json()).input_sha256,g.input_sha256);checks.push('branched graph duplicate/endpoint/connectivity guard, add explicit nodes/edges, bytes and numeric parity');
 // Exact raw JSON remains accessible and visual editor refuses unsupported source.
 await field('graph_json').fill('{malformed');assert.ok(await btn('Edit acoustic graph').isDisabled());await btn('Inspect exact JSON input').click();assert.equal(await field('graph_json').evaluate(e=>e===document.activeElement),true);assert.equal((await json()).inputs.graph_json,'{malformed');
 // Case transition discards local previews/history without touching new case.
 await choose('TW');await btn('Use editable example').click();await chip('tip_force_n').click();await label('Proposed visual value').fill('99');await btn('Use editable example').click();assert.equal(await p.locator('[data-visual-editor]').count(),0);assert.ok(await btn('Undo visual edit').isDisabled());assert.equal((await json()).inputs.tip_force_n,10);checks.push('raw JSON fallback and case-scoped preview/history isolation');
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
 const report={checks,passed:checks.length,exportsCompleted,methods:rows,methodCount:rows.length,unexpectedNetwork:blocked.length,pageErrors:errors.length,humanTrial:false,engineering_qualified:false};await writeFile(join(out,'r15-visual-browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){console.error('Browser diagnostics',JSON.stringify({blocked,errors,body:(await p.locator('body').innerText().catch(()=>'' )).slice(0,1700)}));await p.screenshot({path:join(out,'failed.png')}).catch(()=>{});throw e;}finally{await c.close();await browser.close();}
