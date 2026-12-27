// Actual app flows: draft restore, UXML import, four view changes, model checks,
// edit/undo and byte-exact downloads. Synthetic controls are not solver benchmarks.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {guideFixture} from './tk04-fixtures.mjs';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/',engine=process.env.CFDEI_BROWSER??'chromium';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','tk04-'+engine);await mkdir(out,{recursive:true});
const browser=await ({chromium,firefox,webkit}[engine]).launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
let ctx,p,fit,author,spatial;
const errors=[],external=[],checks=[],receipts=[];
async function newContext(){
 if(ctx)await ctx.close();
 ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true});
 p=await ctx.newPage();p.setDefaultTimeout(45000);p.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.pathname),r.abort())});
 fit=p.locator('[data-v15-fit]');author=fit.getByRole('region',{name:'Blank 3D piping authoring workspace'});spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'});
}
await newContext();
const button=(root,name)=>root.getByRole('button',{name,exact:true}),click=(root,name)=>button(root,name).click(),label=n=>author.getByLabel(n,{exact:true});
const download=async(root,name)=>{const [d]=await Promise.all([p.waitForEvent('download'),click(root,name)]);return readFile(await d.path())};
const mark=x=>{checks.push(x);console.log('PASS '+x)};
async function start(){
 await p.goto(base);await click(p,'Desktop model workspace');await p.getByRole('tab',{name:'FIT',exact:true}).click();await click(p,'Open FIT network modal editor');
}
async function restore(draft){
 await label('Restore authoring draft JSON').setInputFiles({name:'tk04.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(draft))});
 await p.waitForFunction(name=>document.querySelector('[aria-label="Authored model name"]')?.value===name,draft.name);
 await author.getByRole('button',{name:'Drawn support S1',exact:true}).waitFor();
 // Save/restore is async: verify model identity via actual JSON on every case.
 const bytes=await download(author,'Save authoring draft JSON');assert.equal(JSON.parse(bytes).name,draft.name);return bytes;
}
const closeEnough=(a,b)=>Math.abs(a-b)<1e-4;
async function assertGlyph(svg,root,theta,view,scope){
 const guide=svg.locator('[data-support-protocol] [data-family="GUIDE"]').first();await guide.waitFor();
 const arrows=guide.locator('[data-world-direction]'),num=await arrows.count(),state=await guide.getAttribute('data-resolution-state');
 if(theta<1){
  assert.equal(num,0);assert.equal(state,'REVIEW_DIRECTION_REQUIRED');assert.equal(await guide.locator('[data-role^="GUIDE_DIRECTION_OPTION_"]').count(),2);
  assert.ok(await svg.locator('[data-support-warning="true"]').count());
  if(['Elevation XZ','Side YZ'].includes(view))assert.ok(await guide.locator('[data-axis-end-on="true"]').count());
 }else{
  assert.equal(num,2);assert.equal(state,'RESOLVED');
  const dirs=await arrows.evaluateAll(els=>els.map(e=>({d:JSON.parse(e.getAttribute('data-world-direction')),shape:e.querySelector('polygon,circle')!==null})));
  assert.ok(dirs.every(x=>x.shape&&closeEnough(Math.abs(x.d[1]),1)&&closeEnough(x.d[0],0)&&closeEnough(x.d[2],0)));
  assert.ok(closeEnough(dirs[0].d[1]+dirs[1].d[1],0));
 }
 receipts.push({scope,theta,view,arrows:num,state});
 if([0,20].includes(theta)&&['Plan XY','Isometric XYZ'].includes(view))await p.screenshot({path:join(out,`${scope}-${theta}-${view.replaceAll(' ','-')}.png`)});
}
try{
 const angles=[0,.9,1.1,20,24,90],views=['Plan XY','Elevation XZ','Side YZ','Isometric XYZ'];
 await start();await click(fit,'Draw new 3D piping model');await click(author,'Direct model');
 let directCanvas=author.locator('svg[data-direct-canvas="true"]');
 for(const theta of angles){
  const f=guideFixture(theta),before=await restore(f.draft);
  for(const view of views){await click(author,view);await assertGlyph(directCanvas,author,theta,view,'direct')}
  assert.deepEqual(await download(author,'Save authoring draft JSON'),before);mark('Direct authoring '+theta+'° four displayed projections and unchanged draft');
 }
 // Actual method advisories are derived from current draft, not any result
 // from another tab. The status never says PASS/solved/qualified.
 // Independent method-check journey: Chromium's hosted failure occurred at
 // download #21 in a single rapid synthetic session. Keep every real byte
 // comparison but isolate independent user journeys in fresh browser contexts.
 await newContext();await start();await click(fit,'Draw new 3D piping model');await click(author,'Direct model');directCanvas=author.locator('svg[data-direct-canvas="true"]');
 const f=guideFixture(20),original=await restore(f.draft),originalRevision=JSON.parse(original).revision;
 await click(author,'Model checks');let panel=author.getByRole('region',{name:'Model checks'}),selector=panel.getByLabel('Calculation for model checks',{exact:true});
 let hud=author.getByRole('status',{name:'Canvas calculation review status'});
 for(const method of ['FIT','FIP','AIV','SBC','TRANS','CAV_FLASH','TW']){
  await selector.selectOption(method);await hud.locator('xpath=self::*[@data-method-status="unknown"][@data-method-scope="'+method+'"]').waitFor();
  assert.equal(await hud.getAttribute('data-method-revision'),String(originalRevision));assert.match(await hud.innerText(),/not assessed.*no bound result/);
  assert.equal(await panel.getByRole('region',{name:'Calculation input review'}).getByText('Not assessed:',{exact:true}).count(),method==='TW'?4:method==='SBC'?2:3);
  assert.ok(await directCanvas.locator('[data-method-advisory="warning"]').count());
  assert.deepEqual(await download(author,'Save authoring draft JSON'),original);mark(method+' method-specific advisory, exact draft unchanged, no bound calculation');
 }
 await newContext();await start();await click(fit,'Draw new 3D piping model');await click(author,'Direct model');directCanvas=author.locator('svg[data-direct-canvas="true"]');
 assert.deepEqual(await restore(f.draft),original);await click(author,'Model checks');panel=author.getByRole('region',{name:'Model checks'});selector=panel.getByLabel('Calculation for model checks',{exact:true});hud=author.getByRole('status',{name:'Canvas calculation review status'});
 await selector.selectOption('FIT');await hud.locator('xpath=self::*[@data-method-status="unknown"][@data-method-scope="FIT"]').waitFor();const epoch=Number(await hud.getAttribute('data-method-epoch'));
 if((await button(author,'Master table').getAttribute('aria-pressed'))!=='true')await click(author,'Master table');await click(author,'Master row E1');
 const blocked=label('Master selected pipe length mm');await blocked.fill('1300');await blocked.press('Enter');
 await author.getByRole('alert').filter({hasText:/Hosted support or outlet would move/}).waitFor();
 assert.deepEqual(await download(author,'Save authoring draft JSON'),original);
 await click(author,'Master row S1');
 const field=label('Master support station mm');await field.fill('750');await field.press('Enter');
 const edited=JSON.parse(await download(author,'Save authoring draft JSON'));assert.equal(edited.supports[0].stationMm,750);assert.ok(edited.revision>originalRevision);
 await hud.locator('xpath=self::*[@data-method-revision="'+edited.revision+'"][@data-method-status="unknown"]').waitFor();assert.ok(Number(await hud.getAttribute('data-method-epoch'))>epoch);
 await click(author,'Undo authoring');await hud.locator('xpath=self::*[@data-method-revision="'+originalRevision+'"][@data-method-status="unknown"]').waitFor();assert.ok(Number(await hud.getAttribute('data-method-epoch'))>epoch);assert.deepEqual(await download(author,'Save authoring draft JSON'),original);
 await click(author,'Model checks');await selector.selectOption('DIRECT');assert.equal(await hud.count(),0);assert.equal(await directCanvas.locator('[data-method-advisory="warning"]').count(),0);mark('Actual edit/undo recalculates epoch-bound advisory; General model clears method marks');
 for(const theta of angles){
  const f=guideFixture(theta),bytes=Buffer.from(f.source);await newContext();await start();
  const scope=fit.getByText('Modal scope, files and example',{exact:true});if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
  await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:'guide-'+theta+'.uxml',mimeType:'application/xml',buffer:bytes});await click(fit,'Confirm modal replacement');await click(fit,'Open full 3D source network');
  const canvas=spatial.locator('svg[data-spatial-canvas="true"]');await canvas.waitFor();const topology=await download(spatial,'Export working topology evidence');
  for(const view of views){await click(spatial,view);await assertGlyph(canvas,spatial,theta,view,'source')}
  if(theta===0){
   await click(spatial,'Operating review');
   const queue=spatial.getByRole('region',{name:'Reviewed 3D model inputs'}),dock=spatial.getByRole('region',{name:'Operating model review inspector'});
   await queue.getByRole('button',{name:/Review support .*S1.*GUIDE/}).click();
   await dock.getByLabel('Reviewed restraint condition',{exact:true}).selectOption('fixed');
   const first=dock.getByRole('radio',{name:'Restraint axis +X',exact:true}),second=dock.getByRole('radio',{name:'Restraint axis +Y',exact:true});
   assert.equal(await dock.getByRole('button',{name:'Select eligible source axes',exact:true}).count(),0);
   assert.equal(await first.evaluate(el=>getComputedStyle(el.parentElement).whiteSpace),'nowrap');
   assert.equal(await second.evaluate(el=>getComputedStyle(el.parentElement).whiteSpace),'nowrap');
   await first.check();await second.check();assert.equal(await first.isChecked(),false);assert.equal(await second.isChecked(),true);
   const hypothesis=dock.getByLabel('Independent two-axis guide hypothesis',{exact:true});await hypothesis.check();
   await click(dock,'Select both independent guide axes');assert.equal(await dock.getByRole('checkbox',{name:/Restraint axis/}).count(),2);
   for(const axis of ['+X','+Y'])assert.equal(await dock.getByRole('checkbox',{name:'Restraint axis '+axis,exact:true}).isChecked(),true);
   await hypothesis.uncheck();assert.equal(await dock.getByRole('radio',{name:'Restraint axis +X',exact:true}).isChecked(),false);
   assert.equal(await dock.getByRole('radio',{name:'Restraint axis +Y',exact:true}).isChecked(),false);
   await p.screenshot({path:join(out,'source-guide-choice.png')});mark('Near-vertical source review requires one radio choice; explicit independent two-axis hypothesis is separate and reversible');
  }
  assert.deepEqual(await download(spatial,'Download original UXML'),bytes);assert.deepEqual(await download(spatial,'Export working topology evidence'),topology);mark('Imported source '+theta+'° four displayed projections and exact original/topology downloads');
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const report={engine,passed:checks.length,projectionChecks:receipts.length,checks,receipts,errors,external};await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await p.screenshot({path:join(out,'failure.png')}).catch(()=>{});await writeFile(join(out,'failure.json'),JSON.stringify({error:String(e),checks,receipts,errors,external},null,2));throw e}
finally{await browser.close()}
