// Regression of review MAJ-01 / MIN-02 using the real authoring UI and catalogue.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const page=await browser.newPage({viewport:{width:1440,height:900}});
const checks=[];
const app=page.getByRole('region',{name:'Blank 3D piping authoring workspace'});
const button=(s,root=app)=>root.getByRole('button',{name:s,exact:true});
const label=s=>app.getByLabel(s,{exact:true});
const tab=s=>app.getByRole('tab',{name:s,exact:true});
try{
 await page.goto(base);await button('Desktop model workspace',page).click();await page.getByRole('tab',{name:'FIT',exact:true}).click();
 await button('Open FIT network modal editor',page).click();await button('Draw new 3D piping model',page).click();await button('Direct model').click();
 await label('Active line name').fill('REVIEW-LINE');await button('Load project component catalogue').click();
 await label('Project NPS').fill('4');await label('Project wall schedule').fill('40');
 await label('Project pipe catalogue row').selectOption('PIPE|NPS4|SCH40');await button('Create and activate profile').click();
 const p4=await label('Direct active profile').inputValue();assert.ok(p4);checks.push('exact NPS4 profile selected');
 await app.getByText('Create pipe profile (exact dimensions)',{exact:true}).click();
 await label('Project NPS').fill('6');await label('Project wall schedule').fill('40');
 await label('Project pipe catalogue row').selectOption('PIPE|NPS6|SCH40');await button('Create and activate profile').click();
 const p6=await label('Direct active profile').inputValue();assert.notEqual(p4,p6);checks.push('exact NPS6 profile selected');
 await label('Direct active profile').selectOption(p4);await tab('Fitting').click();await button('Inspector fitting VALVE').click();
 const fit=label('Inspector fitting catalogue row');const options=await fit.locator('option').evaluateAll(es=>es.map(e=>e.value).filter(Boolean));assert.ok(options.length>0);await fit.selectOption(options[0]);
 assert.equal(await fit.inputValue(),options[0]);assert.notEqual(await label('Inspector fitting length mm').inputValue(),'');checks.push('catalogue row sets reviewed dimensions');
 await tab('Pipe').click();await label('Direct active profile').selectOption(p6);
 await app.getByText(/Fitting catalogue selection cleared/).waitFor();await tab('Fitting').click();
 assert.equal(await fit.inputValue(),'');assert.equal(await label('Inspector fitting length mm').inputValue(),'');assert.equal(await label('Inspector fitting dry mass kg').inputValue(),'');checks.push('incompatible binding, length and mass cleared with visible notice');
 await tab('Pipe').click();await label('Direct active profile').selectOption(p4);await tab('Fitting').click();assert.equal(await fit.inputValue(),'');checks.push('old binding does not reappear when switching back');
 await tab('Pipe').click();await label('Direct active profile').selectOption(p6);await app.getByText('Precise route coordinate rows',{exact:true}).click();
 await label('Direct route coordinate rows').fill('0,0,0\n4500,0,0');await button('Apply coordinate route').click();await tab('Fitting').click();
 const pipe=button('Drawn component E1 PIPE'),svg=app.locator('svg[data-direct-canvas="true"]');await pipe.scrollIntoViewIfNeeded();const box=await pipe.boundingBox();assert.ok(box);await page.mouse.move(box.x+box.width*.5,box.y+box.height*.5);await app.locator('.cfdei-route-pill').waitFor();
 await tab('Support').click();assert.equal(await app.locator('.cfdei-route-pill').count(),0);await tab('Checks').click();assert.equal(await app.locator('.cfdei-route-pill').count(),0);checks.push('tool tab changes clear proposed station preview');
 for(const [width,height] of [[1762,900],[1440,900],[1366,768],[1280,800],[1024,768],[960,650]]){
  await page.setViewportSize({width,height});await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const [a,b]=await Promise.all([app.locator('.cfdei-cad-stage-hud-top').boundingBox(),app.locator('.cfdei-cad-stage-hud-right').boundingBox()]);assert.ok(a&&b);
  const overlap=Math.max(0,Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x))*Math.max(0,Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y));
  assert.equal(overlap,0,`HUD overlap at ${width}x${height}`);
 }checks.push('view controls do not overlap at six desktop sizes');
 console.log(JSON.stringify({passed:checks.length,checks}));
}finally{await browser.close()}
