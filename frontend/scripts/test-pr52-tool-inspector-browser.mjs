// Exercise the real workbench, tool-specific inspector, drag/drop and check navigation.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/';
const engineName=process.env.CFDEI_BROWSER??'chromium';
const engine={chromium,firefox,webkit}[engineName];if(!engine)throw Error('Unsupported browser '+engineName);
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','tool-inspector',engineName);
await mkdir(out,{recursive:true});
const browser=await engine.launch(engineName==='chromium'?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{ });
const context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'}),page=await context.newPage();
const errors=[],external=[],checks=[];
page.on('pageerror',error=>errors.push(error.message));
await context.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?route.continue():(external.push(u.href),route.abort())});
const fit=page.locator('[data-v15-fit]'),app=fit.getByRole('region',{name:'Blank 3D piping authoring workspace'});
const button=(name,root=app)=>root.getByRole('button',{name,exact:true});
const tab=name=>app.getByRole('tab',{name,exact:true});
const label=name=>app.getByLabel(name,{exact:true});
const draftBytes=async()=>{const [file]=await Promise.all([page.waitForEvent('download'),button('Save authoring draft JSON').click()]);return readFile(await file.path(),'utf8')};
const draft=async()=>JSON.parse(await draftBytes());
try{
 await page.goto(base);await button('Desktop model workspace',page).click();
 await page.getByRole('tab',{name:'FIT',exact:true}).click();await button('Open FIT network modal editor',page).click();
 await button('Draw new 3D piping model',fit).click();await button('Direct model').click();
 assert.equal(await app.locator('.cfdei-cad-dock-right').count(),1,'Direct model must open the inspector');
 const tabs=app.getByRole('tablist',{name:'Inspector tool sections'});
 const screenshot=async name=>{await tabs.scrollIntoViewIfNeeded();await page.screenshot({path:join(out,`inspector-${name}.png`)})};
 const checkPalette=async family=>{
  for(const width of [1440,1024,960]){
   await page.setViewportSize({width,height:900});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
   const sample=await app.locator('.cfdei-cad-dock-right .direct-palette').evaluate(grid=>({columns:getComputedStyle(grid).gridTemplateColumns.split(' ').length,buttons:[...grid.querySelectorAll('button')].map(button=>{const range=document.createRange();range.selectNodeContents(button);return {text:button.textContent,clientWidth:button.clientWidth,scrollWidth:button.scrollWidth,lineCount:range.getClientRects().length,whiteSpace:getComputedStyle(button).whiteSpace}})}));
   assert.equal(sample.columns,2,`${family} palette at ${width} should have two columns`);
   for(const item of sample.buttons){assert.ok(item.scrollWidth<=item.clientWidth+1,`${family} ${item.text} clipped at ${width}`);assert.equal(item.whiteSpace,'nowrap');assert.equal(item.lineCount,1,`${family} ${item.text} split across lines at ${width}`)}
  }
  await page.setViewportSize({width:1440,height:900});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
 };
 assert.equal(await tabs.getByRole('tab').count(),4);assert.equal(await tab('Pipe').getAttribute('aria-selected'),'true');
 await tab('Pipe').focus();await tab('Pipe').press('ArrowRight');assert.equal(await tab('Fitting').getAttribute('aria-selected'),'true');assert.equal(await tab('Fitting').evaluate(e=>document.activeElement===e),true);
 await tab('Fitting').press('End');assert.equal(await tab('Checks').getAttribute('aria-selected'),'true');await tab('Checks').press('Home');assert.equal(await tab('Pipe').getAttribute('aria-selected'),'true');
 checks.push('Tool tabs expose selected state and Arrow/Home/End keyboard navigation');
 await label('Active line name').fill('LINE-REVIEW');await label('Project NPS').fill('3');await label('Project OD mm').fill('88.9');await label('Project wall mm').fill('5.49');await label('Project bore mm').fill('80');await label('Profile dimension source').fill('Owner-reviewed dimensions');await button('Create and activate profile').click();
 const profile=await label('Direct active profile').inputValue();assert.ok(profile);checks.push('Pipe tab creates and activates the explicitly entered profile');await screenshot('pipe');
 await tab('Support').click();assert.equal(await label('Default support friction (optional)').inputValue(),'');assert.equal(await label('Default line-stop gap mm (optional)').inputValue(),'');assert.equal(await label('Project rest direction').inputValue(),'');
 await label('Project default support').selectOption('REST');await checkPalette('support');checks.push('Support palette labels stay whole and unclipped at 1440, 1024 and 960 pixels');await screenshot('support');await tab('Pipe').click();assert.equal(await label('Active line name').inputValue(),'LINE-REVIEW');assert.equal(await label('Direct active profile').inputValue(),profile);checks.push('Tab changes retain entered line/profile while unknown support fields remain blank');
 const svg=app.locator('svg[data-direct-canvas="true"]');await svg.scrollIntoViewIfNeeded();
 const point=(x,y)=>svg.evaluate((el,q)=>{const p=new DOMPoint(q.x,q.y).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y}},{x,y});
 const a=await point(260,280),b=await point(700,280);await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();
 let d=await draft();assert.equal(d.components.filter(c=>c.kind==='PIPE').length,1);assert.equal(d.profiles.find(p=>p.id===profile).geometryOnly,true);checks.push('Pipe tool draws the real model and keeps the profile geometry-only');
 await tab('Support').click();assert.equal(await label('Project default support').inputValue(),'REST');
 const component=app.getByRole('button',{name:'Drawn component E1 PIPE',exact:true});await svg.scrollIntoViewIfNeeded();let box=await component.boundingBox(),surface=await svg.boundingBox();
 await button('Inspector support REST').dragTo(svg,{targetPosition:{x:box.x+box.width*.7-surface.x,y:box.y+box.height*.5-surface.y}});
 d=await draft();assert.equal(d.supports.length,1);assert.equal(d.supports[0].rows[0].kind,'REST');assert.equal(d.supports[0].hostPipeId,'E1');checks.push('Support preset drags from inspector to the exact pipe host');
 await tab('Fitting').click();await checkPalette('fitting');checks.push('Fitting palette labels stay whole and unclipped at 1440, 1024 and 960 pixels');await component.waitFor({state:'attached'});await label('Inspector fitting length mm').fill('100');assert.equal(await label('Inspector fitting dry mass kg').inputValue(),'');
 assert.equal(await app.getByRole('heading',{name:'Inspector · Support S1',exact:true}).count(),0);await tab('Support').click();assert.equal(await app.getByRole('heading',{name:'Inspector · Support S1',exact:true}).count(),1);assert.equal(await label('Default support friction (optional)').inputValue(),'');
 await tab('Fitting').click();assert.equal(await label('Inspector fitting length mm').inputValue(),'100');checks.push('Tool switching preserves selected support and entered fitting values while showing contextual edit cards');await screenshot('fitting');
 await svg.scrollIntoViewIfNeeded();box=await component.boundingBox();surface=await svg.boundingBox();
 await button('Inspector fitting RIGID').dragTo(svg,{targetPosition:{x:box.x+box.width*.3-surface.x,y:box.y+box.height*.5-surface.y}});
 d=await draft();const rigid=d.components.find(c=>c.kind==='RIGID');assert.ok(rigid);assert.equal(rigid.dryMassKg,null);checks.push('Fitting drags from inspector and missing mass is not guessed');
 await button('Project setup').click();assert.equal(await app.locator('.cfdei-cad-dock-right').count(),0);
 await button('Model checks').click();await app.getByRole('tab',{name:'Checks',exact:true,selected:true}).waitFor();assert.equal(await tab('Checks').getAttribute('aria-selected'),'true');
 const checkPanel=app.getByRole('region',{name:'Model checks'});await checkPanel.waitFor();assert.match(await checkPanel.innerText(),/no declared dry mass/i);assert.equal(await app.getByRole('heading',{name:'Inspector · '+rigid.id,exact:true}).count(),0);checks.push('Checks tab hides unrelated selected-object edit controls');
 await label('Calculation for model checks').selectOption('FIT');assert.match(await checkPanel.innerText(),/Not assessed:/);
 const beforeFilters=await draftBytes();await checkPanel.getByLabel('Model check category',{exact:true}).selectOption('weight');assert.match(await checkPanel.innerText(),/no declared dry mass/i);await checkPanel.getByLabel('Find model check finding',{exact:true}).fill(rigid.id);assert.match(await checkPanel.innerText(),new RegExp(rigid.id));await checkPanel.getByLabel('Find model check finding',{exact:true}).fill('no-such-id-9e7f');assert.match(await checkPanel.innerText(),/No findings match this filter/);await checkPanel.getByLabel('Find model check finding',{exact:true}).fill('');await checkPanel.getByLabel('Model check category',{exact:true}).selectOption('all');assert.match(await checkPanel.innerText(),/no declared dry mass/i);assert.equal(await draftBytes(),beforeFilters);checks.push('Weight category and exact-ID search filter warnings and leave draft bytes unchanged');await screenshot('checks');
 checks.push('Toolbar reopens calculation checks; unknown inputs and missing weight remain warnings');
 const before=await draftBytes();await button('Locate component '+rigid.id).first().click();await button('Master table').click();assert.equal(await button('Master row '+rigid.id).getAttribute('aria-pressed'),'true');
 const after=await draftBytes();assert.equal(after,before);checks.push('Check location selects the actual component without editing model bytes');
 await button('Locate profile '+profile).first().click();const profileReview=app.getByRole('region',{name:'Selected profile for review'});assert.match(await profileReview.innerText(),new RegExp('Review profile '+profile));assert.match(await profileReview.innerText(),/temperature: not stated/);assert.equal(await draftBytes(),before);checks.push('Profile finding opens the exact profile without inventing unknown operating values');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);checks.push('No unexpected page errors or external requests');
 await writeFile(join(out,'report.json'),JSON.stringify({checks,errors,external},null,2));console.log(JSON.stringify({passed:checks.length,checks,errors,external}));
}finally{await context.close();await browser.close()}
