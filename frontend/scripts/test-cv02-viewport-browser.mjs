import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence/cv02';
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const btn=(p,n)=>p.getByRole('button',{name:n,exact:true}),cases=[['FIT','EI-D2-FIT-RECYCLE-SUCTION-6IN'],['FIP','FIP-record-4'],['TW','TW-TT-001'],['AIV','EI08-AIV-D2-RELIEF'],['TRANS','EI08-TRANS-D4'],['CAV/FLASH','EI08-CAV-FLASH-1'],['SBC','EI08-SBC-D5'],['Advanced Diagnostics','FLOW-POISEUILLE'],['Advanced Diagnostics','ACOUSTIC-RECTANGLE']];let checks=[],errors=[],downloads=0;
async function get(p,ctl,name){await ctl.waitFor();await p.waitForFunction(e=>[...document.querySelectorAll('button')].some(x=>x.textContent.trim()===e&&!x.disabled),await ctl.textContent());const [d]=await Promise.all([p.waitForEvent('download'),ctl.click()]);let v=await readFile(await d.path(),'utf8');downloads++;await writeFile(join(out,name),v);return JSON.parse(v)}
async function viewport(p,svg,fitLabel){
 const z=fitLabel==="Fit pipe span"?"Zoom pipe span in":fitLabel==="Fit method diagram"?"Zoom method diagram in":"Zoom in",right=fitLabel==="Fit pipe span"?"Pan pipe span right":fitLabel==="Fit method diagram"?"Pan method diagram right":"Pan right";
 const parent=svg.locator('..'),orig=await svg.getAttribute('viewBox');await parent.getByRole('button',{name:z,exact:true}).click();assert.notEqual(await svg.getAttribute('viewBox'),orig);await parent.getByRole('button',{name:right,exact:true}).click();const beforePan=await svg.getAttribute('viewBox');
 const drag=parent.getByRole('button',{name:'Pan drawing viewport',exact:true});await drag.click();assert.equal(await svg.getAttribute('data-pan-mode'),'yes');const b=await svg.boundingBox();await p.mouse.move(b.x+b.width*.5,b.y+b.height*.5);await p.mouse.down();await p.mouse.move(b.x+b.width*.5+45,b.y+b.height*.5+10,{steps:5});await p.mouse.up();assert.notEqual(await svg.getAttribute('viewBox'),beforePan);await drag.click();await parent.getByRole('button',{name:fitLabel,exact:true}).click();assert.equal(await svg.getAttribute('viewBox'),orig);return orig;
}
try{
 for(const [name,id] of cases){
 const c=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
 await p.goto(base);await p.getByRole('tab',{name,exact:true}).click();if(name==='Advanced Diagnostics')await p.getByText('Frozen reference benchmarks',{exact:true}).click();else await btn(p,'Open a benchmark').click();await p.getByLabel('Local benchmark',{exact:true}).selectOption(id);await btn(p,'Load benchmark').click();await btn(p,'Calculate locally').click();await p.locator('[data-local-status]').filter({hasText:'Calculated'}).waitFor();
 const svg=p.locator(name==='FIT'?'svg[data-canvas-view=scalar]':'svg[data-canvas-view=method]');await svg.waitFor();
 const before=await get(p,btn(p,'Export JSON'),id+'-before.json');await p.evaluate(()=>window.scrollTo(0,0));const rect=await svg.boundingBox();const nav=p.getByRole('tablist',{name:'Screening mechanisms'});const navRect=await nav.boundingBox();assert.ok(navRect.width<220);assert.ok(rect.y<640,'canvas did not move high enough: '+rect.y);await viewport(p,svg,name==='FIT'?'Fit pipe span':'Fit method diagram');
 const after=await get(p,btn(p,'Export JSON'),id+'-after.json');assert.equal(before.input_sha256,after.input_sha256);assert.equal(before.run_id,after.run_id);assert.deepEqual(before.result,after.result);checks.push({name,id,topPx:rect.y,widthPx:rect.width,navWidth:navRect.width,viewportOperations:4,solverResultUnchanged:true,inputDigestUnchanged:true});
 await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:join(out,(name==='Advanced Diagnostics'?id:name.replace('/','-'))+'-desktop.png')});
 if(name==='FIT'){for(const width of [1152,960]){await p.setViewportSize({width,height:900});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));await p.screenshot({path:join(out,'FIT-width-'+width+'.png')});}}
 await c.close();}
 const c=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(base);
 for(const name of ['MECH','REC','RS']){await p.getByRole('tab',{name,exact:true}).click();assert.match(await p.getByRole('tabpanel').textContent(),/Bounded diagnostic prototype/);await p.locator('[data-method-visual="'+name+'"]').waitFor();checks.push({name,diagnosticPrototype:true});}
 await btn(p,'Open network / section draft').click();await btn(p,'Load synthetic network').click();await btn(p,'Confirm replacement').click();const svg=p.locator('svg[data-svg-workspace=true]');await svg.waitFor();const before=await get(p,btn(p,'Export network JSON'),'graph-before.json');await viewport(p,svg,'Fit graph');const after=await get(p,btn(p,'Export network JSON'),'graph-after.json');assert.deepEqual(before,after);checks.push({name:'Generic graph',presentationViewUnchangedPhysicalAndLayout:true,viewportOperations:4});await c.close();
 assert.deepEqual(errors,[]);const result={checks,downloads,pageErrors:errors,scope:'Local Chromium viewport and existing-worker parity, not human Windows acceptance or plant qualification'};await writeFile(join(out,'summary.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await browser.close()}
