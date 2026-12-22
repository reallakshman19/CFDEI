import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r153-advanced');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const c=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'allow'}),errors=[],blocked=[],checks=[];
const watch=p=>{p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{const u=new URL(r.url());if(u.origin!==new URL(base).origin||u.pathname.includes('/api/'))blocked.push(u.href);});};
try{
 let p=await c.newPage();watch(p);await p.goto(base);await p.locator('[data-offline-ready="yes"]').waitFor({timeout:90000});
 await c.setOffline(true);await p.close();p=await c.newPage();watch(p);await p.goto(base);await p.locator('[data-offline-ready="yes"]').waitFor({timeout:60000});assert.equal(await p.evaluate(()=>navigator.onLine),false);assert.match(await p.locator('[data-offline-status]').textContent(),/Offline: using/);
 const btn=n=>p.getByRole('button',{name:n,exact:true});
 for(const [family,method,result] of [['FIT','FIT_SUPPORT','support'],['Advanced Diagnostics','FLOW2D','mean_axial_velocity_m_s'],['Advanced Diagnostics','DFG2D','steps'],['Advanced Diagnostics','ACOUSTIC2D','fundamental_hz']]){
  const tab=p.getByRole('tab',{name:family,exact:true});if(await tab.getAttribute('aria-selected')!=='true')await tab.click();await p.getByLabel('Local method',{exact:true}).selectOption(method);await btn('Use editable example').click();await p.locator('[data-method-visual="'+method+'"]').waitFor();
  if(method==='DFG2D')await btn('Load short preview').click();if(method==='FLOW2D')await p.locator('[data-field="steps"]').fill('20');
  await btn(method==='DFG2D'?'Run DFG preview':'Calculate locally').click();await p.locator('[data-local-status]').filter({hasText:'Calculated'}).waitFor({timeout:90000});const v=await p.locator('[data-result="'+result+'"]').textContent();assert.ok(v&&!v.includes('Not assessed'));if(method==='FIT_SUPPORT')assert.equal(v,'stiff');else if(method==='DFG2D')assert.equal(Number(v),120);else if(method==='ACOUSTIC2D')assert.ok(Math.abs(Number(v)-85)<.3);else assert.ok(Number(v)>0);
  if(method!=='FIT_SUPPORT'){const probe=p.locator('[data-mesh-probe]');await probe.waitFor();await probe.locator('canvas').press('ArrowRight');assert.equal(await probe.locator('output').getAttribute('data-probe-i'),'1');}
  checks.push({method,result,v,currentProbe:method!=='FIT_SUPPORT'});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);await p.screenshot({path:join(out,'offline-acoustic.png')});
 const report={checks,passed:checks.length,offlineOriginUnavailable:true,unexpectedNetwork:0,pageErrors:0,humanTrial:false};await writeFile(join(out,'r153-advanced-offline.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await c.close();await browser.close();}
