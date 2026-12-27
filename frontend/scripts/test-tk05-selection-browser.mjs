// Paired actual gesture traces. Browser event-to-observed-paint proxy includes
// React commit and two frames; wall-clock excludes fixture/setup/preselection.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createHash} from 'node:crypto';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {authoredExport,validateAuthorDraft} from '../src/engineering/uxml/pipingAuthoring.ts';
import {makeSyntheticDraft} from './pr52-scale-fixture.mjs';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/',baseline=process.env.CFDEI_TK05_BASELINE==='1';
const output=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','tk05-selection');await mkdir(output,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const counts=[100,500,1000].filter(n=>!process.env.CFDEI_TK05_SIZE||Number(process.env.CFDEI_TK05_SIZE)===n),N=20,results=[];
const sha=b=>createHash('sha256').update(b).digest('hex');
const q=(a,p)=>[...a].sort((x,y)=>x-y)[Math.min(a.length-1,Math.ceil(a.length*p)-1)];
const summary=a=>({samples:a.length,p50Ms:+q(a,.5).toFixed(2),p95Ms:+q(a,.95).toFixed(2),maxMs:+Math.max(...a).toFixed(2)});
const paint=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const selected=p=>p.evaluate(()=>document.querySelector('svg[data-spatial-canvas] [data-layer="nodes"] > [data-spatial-entity] > .cfdei-selection-halo')?.parentElement?.getAttribute('aria-label')?.replace(/^Joint /,'').replace(/ terminal$/,'')??null);
const arm=async(p,kind,id)=>p.evaluate(({kind,id})=>{
 // Capture the native pointer click just before the React handler, then
 // observe actual rendered selection/menu, not a synthetic React state read.
 window.__tk05Trace=new Promise((resolve,reject)=>{
  const hit=()=>kind==='menu'?!!document.querySelector('.spatial-context-menu'):document.querySelector('svg[data-spatial-canvas] [data-layer="nodes"] > [data-spatial-entity] > .cfdei-selection-halo')?.parentElement?.getAttribute('aria-label')?.replace(/^Joint /,'').replace(/ terminal$/,'')===id;
  const handler=()=>{const start=performance.now();let frames=0;
   const tick=()=>{if(performance.now()-start>10000)return reject(Error('Rendered '+kind+' not observed'));if(hit()){if(++frames>=2)return resolve(performance.now()-start)}else frames=0;requestAnimationFrame(tick)};requestAnimationFrame(tick)};
  document.addEventListener('click',handler,{once:true,capture:true});
 });
},{kind,id});
const trace=p=>p.evaluate(()=>window.__tk05Trace);
const points=svg=>svg.evaluate(el=>{
 const b=el.getBoundingClientRect(),p=Array.from(el.querySelectorAll('[data-layer="nodes"] > [data-spatial-entity]')).map(n=>{const r=n.querySelector(':scope > [data-hit-target]').getBoundingClientRect();return {id:n.getAttribute('aria-label').replace(/^Joint /,'').replace(/ terminal$/,''),x:r.x+r.width/2,y:r.y+r.height/2};});
 const by=new Map(p.map(v=>[v.id,v])),seen=new Set(),out=[];
 for(const v of p){if(v.x<=Math.max(0,b.left)+8||v.x>=Math.min(innerWidth,b.right)-8||v.y<=Math.max(0,b.top)+8||v.y>=Math.min(innerHeight,b.bottom)-8)continue;
  const label=document.elementFromPoint(v.x,v.y)?.closest('[data-spatial-entity]')?.getAttribute('aria-label');if(!label?.startsWith('Joint '))continue;
  const id=label.replace(/^Joint /,'').replace(/ terminal$/,''),hit=by.get(id);if(!hit||seen.has(id))continue;seen.add(id);out.push({id,x:v.x,y:v.y,neighbours:p.filter(w=>Math.hypot(w.x-hit.x,w.y-hit.y)<=12.0001).length});
 }
 return out.sort((a,b)=>a.x-b.x);
});
try{for(const count of counts){
 const draft=makeSyntheticDraft(count);validateAuthorDraft(draft,true);const f=authoredExport(draft,true),bytes=Buffer.from(f.xml);
 const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true}),p=await ctx.newPage(),errors=[],external=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
 try{
  await p.goto(base);await p.getByRole('button',{name:'Desktop model workspace',exact:true}).click();await p.getByRole('tab',{name:'FIT',exact:true}).click();await p.getByRole('button',{name:'Open FIT network modal editor',exact:true}).click();
  const fit=p.locator('[data-v15-fit]'),scope=fit.getByText('Modal scope, files and example',{exact:true});if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
  await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:'generated-'+count+'.uxml',mimeType:'application/xml',buffer:bytes});await fit.getByRole('button',{name:'Confirm modal replacement',exact:true}).click();await fit.getByRole('button',{name:'Open full 3D source network',exact:true}).click();
  const spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'}),svg=spatial.locator('svg[data-spatial-canvas]'),btn=name=>spatial.getByRole('button',{name,exact:true}),menu=spatial.getByRole('menu',{name:'Spatial entity actions'});await svg.waitFor();
  const download=async name=>{const [d]=await Promise.all([p.waitForEvent('download'),btn(name).click()]);return readFile(await d.path())};const topo=await download('Export working topology evidence');assert.equal(sha(await download('Download original UXML')),sha(bytes));
  const nodeCount=await svg.locator('[data-layer="nodes"] > [data-spatial-entity]').count();assert.equal(nodeCount,f.topology.nodes.length);
  if(await spatial.locator('.spatial-explorer').count())await btn('Hide explorer').click();
  const rows=[];let cancellation=null;
  for(const inspector of ['open','closed']){
   if(inspector==='open'&&!await spatial.locator('.spatial-inspector').count())await btn('Show inspector').click();
   if(inspector==='closed'&&await spatial.locator('.spatial-inspector').count())await btn('Hide inspector').click();
   await btn('Plan XY').click();await btn('Fit graph').click();await btn('Orbit').click();await svg.scrollIntoViewIfNeeded();await paint(p);
   let dense=(await points(svg)).filter(x=>x.neighbours>1);assert.ok(dense.length>2,'Need ambiguous targets '+count+'/'+inspector);
   let targets=[dense[Math.floor(dense.length/3)],dense[Math.floor(dense.length*2/3)]],chooser=[],confirmed=[],e2e=[],candidateCounts=[];
   // Verify transactional cancellation before the first timing sample.
   if(inspector==='open'){
    const a=svg.locator('[data-layer="nodes"] > [data-spatial-entity]').first();await a.focus();await a.press('Enter');const prior=await selected(p);
    await p.mouse.click(targets[0].x,targets[0].y);await menu.waitFor();const provisional=await selected(p);await menu.getByRole('menuitem',{name:'Close menu',exact:true}).click();await paint(p);const close=await selected(p);
    await a.focus();await a.press('Enter');await p.mouse.click(targets[1].x,targets[1].y);await menu.waitFor();await p.keyboard.press('Escape');await paint(p);const esc=await selected(p);
    cancellation={prior,provisional,close,esc};if(!baseline){assert.equal(provisional,prior);assert.equal(close,prior);assert.equal(esc,prior)}
   }
   for(let i=0;i<N;i++){
    // Recompute target coordinates before timing, since the baseline used to
    // open the inspector as a side effect of confirmation. Record that change.
    if(inspector==='closed'&&await spatial.locator('.spatial-inspector').count()){await btn('Hide inspector').click();await svg.scrollIntoViewIfNeeded();await paint(p);dense=(await points(svg)).filter(x=>x.neighbours>1)}
    const target=dense[Math.floor(dense.length*(i%2===0?1/3:2/3))];assert.ok(target);
    const prior=await selected(p);await arm(p,'menu',null);const start=performance.now();await p.mouse.click(target.x,target.y);const appear=await trace(p);await menu.waitFor();chooser.push(appear);
    const choices=menu.getByRole('menuitem',{name:/^Select /});candidateCounts.push(await choices.count());
    const ids=(await choices.allTextContents()).map(t=>t.replace(/^Select /,''));
    // The old implementation selects the DOM target prematurely. Choose an
    // exact different candidate so confirmation really changes visible ID.
    const provisional=await selected(p),chosen=ids.find(x=>x!==prior&&x!==provisional)??ids.find(x=>x!==provisional);assert.ok(chosen);
    const choice=menu.getByRole('menuitem',{name:'Select '+chosen,exact:true});await choice.scrollIntoViewIfNeeded();const bb=await choice.boundingBox();assert.ok(bb);await arm(p,'selected',chosen);await p.mouse.click(bb.x+bb.width/2,bb.y+bb.height/2);confirmed.push(await trace(p));await paint(p);e2e.push(performance.now()-start);assert.equal(await selected(p),chosen);
    if(!baseline)assert.equal(await spatial.locator('.spatial-inspector').count(),inspector==='open'?1:0);
   }
   if(inspector==='closed'&&await spatial.locator('.spatial-inspector').count())await btn('Hide inspector').click();
   await btn('Plan XY').click();await btn('Fit graph').click();await svg.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));await paint(p);
   // A real wheel gesture must preserve its anchored glyph after the inspector
   // resizes the SVG. Record the old closure defect without using a failed
   // baseline wheel zoom to prepare the separately timed isolated selection.
   const anchor=await svg.evaluate(el=>{const r=el.getBoundingClientRect(),nodes=[...el.querySelectorAll('[data-layer="nodes"] > [data-spatial-entity]')].map(n=>{const q=n.querySelector(':scope > [data-hit-target]').getBoundingClientRect();return {label:n.getAttribute('aria-label'),x:q.x+q.width/2,y:q.y+q.height/2}}).filter(n=>n.x>Math.max(0,r.left)+60&&n.x<Math.min(innerWidth,r.right)-60&&n.y>Math.max(0,r.top)+45&&n.y<Math.min(innerHeight,r.bottom)-45&&el.contains(document.elementFromPoint(n.x,n.y)));return nodes[Math.floor(nodes.length/2)]});assert.ok(anchor);
   await p.mouse.move(anchor.x,anchor.y);await p.mouse.wheel(0,-300);await paint(p);assert.ok(parseFloat(await spatial.locator('.spatial-zoom-readout').textContent())>100,'Wheel zoom must actually change scale');
   const after=await svg.getByRole('button',{name:anchor.label,exact:true}).locator('[data-hit-target]').boundingBox();assert.ok(after);const wheelAnchorDriftPx=Math.hypot(after.x+after.width/2-anchor.x,after.y+after.height/2-anchor.y);if(!baseline)assert.ok(wheelAnchorDriftPx<=1.5,'Wheel anchor displaced '+wheelAnchorDriftPx+' px');
   await btn('Fit graph').click();await svg.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));await paint(p);
   // The maximum zoom can place every glyph outside the viewport on a long
   // route. Use the first actual centre-zoom tier with two isolated visible
   // targets instead of assuming 1800% always leaves usable entities.
   let isolated=[];const isolatedTiers=[];
   for(let k=0;k<=17;k++){if(k)await btn('Zoom +').click();await svg.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));await paint(p);isolated=(await points(svg)).filter(x=>x.neighbours===1);const zoom=await spatial.locator('.spatial-zoom-readout').textContent();isolatedTiers.push({zoom,visibleIsolated:isolated.length});if(isolated.length>=2)break}
   assert.ok(isolated.length>=2,'Need two isolated visible targets '+count+'/'+inspector+' tiers '+JSON.stringify(isolatedTiers));
   const two=[isolated[Math.floor(isolated.length/3)],isolated[Math.floor(isolated.length*2/3)]],direct=[];
   for(let i=0;i<N;i++){const target=two[i%2];if(await selected(p)===target.id){const other=two[(i+1)%2];await p.mouse.click(other.x,other.y);await paint(p)}await arm(p,'selected',target.id);await p.mouse.click(target.x,target.y);direct.push(await trace(p));assert.equal(await selected(p),target.id);assert.equal(await menu.count(),0)}
   rows.push({inspector,wheelAnchorDriftPx,isolatedTiers,isolatedTargetIds:two.map(x=>x.id),directClickToSelectedPaint:summary(direct),ambiguousClickToChooserPaint:summary(chooser),chooserConfirmationToSelectedPaint:summary(confirmed),pointerEndToEnd:summary(e2e),candidateCounts,raw:{direct,chooser,confirmed,e2e}});
   console.log(JSON.stringify({count,nodeCount,inspector,wheelAnchorDriftPx,isolatedTiers,isolatedTargetIds:two.map(x=>x.id),direct:summary(direct),chooser:summary(chooser),confirmed:summary(confirmed),e2e:summary(e2e),candidateRange:[Math.min(...candidateCounts),Math.max(...candidateCounts)],cancellation}));
  }
  assert.equal(sha(await download('Export working topology evidence')),sha(topo));assert.equal(sha(await download('Download original UXML')),sha(bytes));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  results.push({authoredJoints:count,spatialNodes:nodeCount,rows,cancellation,sourceAndTopologyUnchanged:true,errors,external});
  await writeFile(join(output,'completed-cases.json'),JSON.stringify(results,null,2));
  await p.screenshot({path:join(output,'generated-'+count+'.png')});
 }catch(e){await p.screenshot({path:join(output,'failure-'+count+'.png')}).catch(()=>{});throw e}finally{await ctx.close()}
}}finally{await writeFile(join(output,'report.json'),JSON.stringify({baseline,browser:browser.version(),method:'Native click event capture to two animation frames after observed DOM menu or selected identity; 20 paired samples per scope; apparent paint proxy, not compositor trace. E2E includes chooser confirmation and UI actionability; same host and fixture.',results},null,2));await browser.close()}
