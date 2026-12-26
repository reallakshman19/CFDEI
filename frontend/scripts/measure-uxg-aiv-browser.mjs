// Measure like-for-like source-authoring journey with trusted physical actions.
// Synthetic controlled fixture, not owner human timing or plant qualification.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
const baseline=process.env.CFDEI_UXG_BASELINE_URL, candidate=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/';
if(!baseline)throw Error('Provide exact frozen main Pages baseline URL');
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','uxg-measure');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const runs=[];
async function run(url,compact,warm,rep){
 const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
 const page=await ctx.newPage(),errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(url).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
 await page.addInitScript(()=>{window.uxgMeter={click:0,keydown:0,scroll:0,input:0,change:0};for(const e of Object.keys(window.uxgMeter))document.addEventListener(e,x=>{if(x.isTrusted)window.uxgMeter[e]++},true)});
 const start=()=>page.evaluate(()=>({time:performance.now(),counts:{...window.uxgMeter}}));
 const diff=async(a)=>{const end=await start();return {ms:end.time-a.time,...Object.fromEntries(Object.keys(end.counts).map(k=>[k,end.counts[k]-a.counts[k]]))}};
 const click=(name,root=page)=>root.getByRole('button',{name,exact:true}).click();
 try{
  await page.goto(url);if(compact&&warm){await click('Desktop model workspace');await page.reload();}
  const session=await start();if(compact&&!warm)await click('Desktop model workspace');
  await page.getByRole('tab',{name:'AIV',exact:true}).click();await click('Open flare network editor');const root=page.locator('[data-v2-flare]');
  await click('Load synthetic flare',root);await click('Confirm flare replacement',root);await page.waitForTimeout(150);
  const startSource=await start();
  if(compact){
   const matrix=root.getByRole('region',{name:'AIV operating source matrix'});await matrix.getByText(/Operating source matrix ·/).click();
   await click('Draft both active synthetic reference sources',matrix);await click('Preview changed source rows',matrix);
   // Both rows are explicitly previewed before applying once; shared case review is still required.
   assert.ok((await matrix.innerText()).includes('Review 2 explicit source declarations'));
   await click('Apply changed source rows',matrix);
  }else{
   for(const [id,reference] of [['RV-101','Draft relief benchmark inputs'],['RV-102','Draft recycle benchmark inputs']]){
    await root.locator('[data-network-entity="'+id+'"]').locator('path').click();
    const select=root.getByLabel('Flare source state',{exact:true});await select.click();await select.press('End');await select.press('Enter');
    assert.equal(await select.inputValue(),'active');
    await click(reference,root);await click('Preview source declaration',root);await click('Apply source declaration',root);
   }
  }
  const author=await diff(startSource);
  const review=root.getByLabel('Review flare operating case',{exact:true});assert.equal(await review.isChecked(),false);await review.check();
  await click(compact?'Run AIV source':'Run flare source power locally',root);await root.locator('[data-v2-receipt-current="yes"]').waitFor({timeout:30000});
  const entire=await diff(session);const [file]=await Promise.all([page.waitForEvent('download'),click('Export flare source receipt JSON',root)]);const r=JSON.parse(await readFile(await file.path(),'utf8'));
  // Exclude document UUID and monotonic edit-history revision from physical comparison.
  // Both exact declarations and solver returned values must match.
  const physical={sources:r.sources.map(x=>({sourceId:x.sourceId,declaration:x.declaration,inputs:x.inputs,result:x.result})),relationships:r.relationships};
  assert.equal(r.pointLof,null);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  runs.push({rep,variant:compact?'candidate':'baseline',warm,author,entire,physical});
 }finally{await ctx.close()}
}
try{
 for(const warm of [false,true])for(let rep=0;rep<3;rep++){const pair=rep%2===0?[[baseline,false],[candidate,true]]:[[candidate,true],[baseline,false]];for(const [url,compact] of pair)await run(url,compact,warm,rep)}
 const reference=JSON.stringify(runs[0].physical);for(const r of runs)assert.equal(JSON.stringify(r.physical),reference,'Physical requests / results changed');
 const summary=[false,true].map(warm=>{const selected=runs.filter(x=>x.warm===warm),avg=(v,key)=>selected.filter(x=>x.variant===v).reduce((s,x)=>s+x[key].click,0)/3;const b=avg('baseline','entire'),c=avg('candidate','entire'),ba=avg('baseline','author'),ca=avg('candidate','author');return {warm,baselineClicks:b,candidateClicks:c,entireReductionPct:100*(b-c)/b,baselineAuthorClicks:ba,candidateAuthorClicks:ca,authorReductionPct:100*(ba-ca)/ba}});
 await writeFile(join(out,'paired-aiv.json'),JSON.stringify({runs,summary,exactPhysicalParity:true,scope:'Controlled synthetic two-source journey only, automated trusted event counts; not overall UX or human qualification'},null,2));console.log(JSON.stringify({summary,exactPhysicalParity:true},null,2));
}finally{await browser.close()}
