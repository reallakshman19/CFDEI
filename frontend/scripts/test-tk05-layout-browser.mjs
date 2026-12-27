// Actual initial visible usable drawing area, not the SVG box ratio.
// Test-only DOM hit sampling; no state injected or application instrumentation.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {authoredExport,validateAuthorDraft} from '../src/engineering/uxml/pipingAuthoring.ts';
import {makeSyntheticDraft} from './pr52-scale-fixture.mjs';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/',engine=process.env.CFDEI_BROWSER??'chromium';
const output=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','tk05-layout-'+engine);await mkdir(output,{recursive:true});
const browser=await ({chromium,firefox,webkit}[engine]).launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{});
const draft=makeSyntheticDraft(100);validateAuthorDraft(draft,true);const data=Buffer.from(authoredExport(draft,true).xml);
const baseline=process.env.CFDEI_TK05_BASELINE==='1',sizes=[[1762,900],[1440,900],[1366,768],[1280,800],[1024,768],[960,650]].filter(([w,h])=>!process.env.CFDEI_LAYOUT_SIZE||process.env.CFDEI_LAYOUT_SIZE===w+'x'+h);
const results=[];const painted=p=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
const measure=svg=>svg.evaluate(el=>{
 const r=el.getBoundingClientRect(),l=Math.max(0,r.left),t=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom),w=Math.max(0,right-l),h=Math.max(0,bottom-t),N=64;
 let visible=0,blocked=0;
 const opaque=[...el.parentElement.querySelectorAll('.cfdei-cad-stage-hud-top,.cfdei-cad-stage-hud-right,.cfdei-spatial-float,.cfdei-route-pill,.cfdei-floating-form')].filter(e=>e.getClientRects().length).map(e=>e.getBoundingClientRect());
 if(w&&h)for(let row=0;row<N;row++)for(let col=0;col<N;col++){
  const x=l+(col+.5)*w/N,y=t+(row+.5)*h/N,hit=document.elementFromPoint(x,y);
  if(hit&&(hit===el||el.contains(hit))&&!opaque.some(b=>x>=b.left&&x<b.right&&y>=b.top&&y<b.bottom))visible++;else blocked++;
 }
 const box=(sel)=>{const e=document.querySelector(sel),q=e?.getBoundingClientRect();return q?{x:q.x,y:q.y,w:q.width,h:q.height}:null};
 return {viewport:{width:innerWidth,height:innerHeight},svg:{x:r.x,y:r.y,width:r.width,height:r.height},clippedRatio:w*h/(innerWidth*innerHeight),usableRatio:w*h/(innerWidth*innerHeight)*(visible/Math.max(1,visible+blocked)),sampled:visible+blocked,obstructedSamples:blocked,overflow:document.documentElement.scrollWidth-innerWidth,scrollY,header:box('.cfdei-cad-header'),directControls:box('.authoring-controls'),spatialTitle:box('.spatial-title'),spatialSummary:box('.spatial-model-summary'),spatialStatus:box('.spatial-connected, .spatial-gap-message'),spatialToolbar:box('.spatial-toolbar'),spatialOverlays:box('.spatial-overlays'),navigation:box('.uxg-navigation-strip')};
});
const check=(x,label,gate=true)=>{assert.ok(x.overflow<=1,label+' horizontal overflow '+x.overflow);assert.ok(x.clippedRatio>0,label+' no visible canvas');if(!baseline&&gate)assert.ok(x.usableRatio>=.70,label+' usable only '+(x.usableRatio*100).toFixed(2)+'%')};
try{for(const [width,height] of sizes){
 const ctx=await browser.newContext({viewport:{width,height},serviceWorkers:'block',acceptDownloads:true}),p=await ctx.newPage(),errors=[],external=[];p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
 try{
  await p.goto(base);await p.getByRole('button',{name:'Desktop model workspace',exact:true}).click();await p.getByRole('tab',{name:'FIT',exact:true}).click();await p.getByRole('button',{name:'Open FIT network modal editor',exact:true}).click();
  const fit=p.locator('[data-v15-fit]');await fit.getByRole('button',{name:'Draw new 3D piping model',exact:true}).click();const cad=fit.getByRole('region',{name:'Blank 3D piping authoring workspace'}),directSvg=cad.locator('svg[data-direct-canvas]');await directSvg.waitFor();await painted(p);
  const direct=await measure(directSvg);check(direct,width+' direct');await p.screenshot({path:join(output,'direct-'+width+'x'+height+'.png')});
  if(!baseline&&width<1200){const advanced=cad.getByRole('button',{name:'Advanced authoring tools',exact:true});assert.equal(await advanced.getAttribute('aria-expanded'),'false');await advanced.click();await cad.getByRole('button',{name:'Profiles',exact:true}).waitFor({state:'visible'});await cad.getByRole('button',{name:'Draw joints',exact:true}).waitFor({state:'visible'});await advanced.click();await painted(p);assert.equal(await advanced.getAttribute('aria-expanded'),'false');check(await measure(directSvg),width+' direct after secondary tools');}

  await cad.getByLabel('Authored model name').fill('TK05-layout');await cad.getByRole('button',{name:'Return to FIT workspace',exact:true}).click();await p.evaluate(()=>window.scrollTo(0,0));await fit.getByRole('button',{name:'Draw new 3D piping model',exact:true}).click();await painted(p);
  const reopened=await measure(directSvg);check(reopened,width+' retained direct');assert.equal(await cad.getByLabel('Authored model name').inputValue(),'TK05-layout');
  await cad.getByRole('button',{name:'Return to FIT workspace',exact:true}).click();const scope=fit.getByText('Modal scope, files and example',{exact:true});if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
  await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:'generated-100.uxml',mimeType:'application/xml',buffer:data});await fit.getByRole('button',{name:'Confirm modal replacement',exact:true}).click();await fit.getByRole('button',{name:'Open full 3D source network',exact:true}).click();
  const spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'}),svg=spatial.locator('svg[data-spatial-canvas]');await svg.waitFor();await painted(p);const initial=await measure(svg);check(initial,width+' spatial');await p.screenshot({path:join(output,'spatial-'+width+'x'+height+'.png')});
  assert.ok(await spatial.getByRole('status').count());assert.ok(await spatial.getByRole('button',{name:'Download original UXML',exact:true}).isEnabled());
  // Explicitly open both docks, prove inspector/explorer still available and
  // focus restores the full area without changing source topology.
  if(!await spatial.locator('.spatial-explorer').count())await spatial.getByRole('button',{name:'Show explorer',exact:true}).click();
  if(!await spatial.locator('.spatial-inspector').count())await spatial.getByRole('button',{name:'Show inspector',exact:true}).click();
  await painted(p);const docks=await measure(svg);check(docks,width+' spatial docks',false);assert.ok(await spatial.getByLabel('Select spatial joint',{exact:true}).isVisible());
  await spatial.getByRole('button',{name:'Focus model from canvas',exact:true}).click();await painted(p);const focused=await measure(svg);check(focused,width+' focus');assert.ok(focused.usableRatio>=docks.usableRatio);
  if(!baseline&&width<=1100){
   const duplicates=spatial.locator('[data-spatial-duplicate-view]');assert.equal(await duplicates.count(),5);for(const x of await duplicates.all())assert.equal(await x.isVisible(),false);
   await spatial.getByRole('button',{name:'Full screen canvas',exact:true}).click();
   await p.waitForFunction(()=>!!document.fullscreenElement||!!document.querySelector('.cfdei-spatial-stage.cfdei-fullscreen-fallback'));
   for(const x of await duplicates.all())await x.waitFor({state:'visible'});
   await spatial.getByRole('button',{name:/^(Exit full screen|Exit maximized canvas)$/}).click();
   await p.waitForFunction(()=>!document.fullscreenElement&&!document.querySelector('.cfdei-spatial-stage.cfdei-fullscreen-fallback'));await painted(p);
   for(const x of await duplicates.all())assert.equal(await x.isVisible(),false);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);const row={size:width+'x'+height,direct,reopened,spatial:initial,docks,focused,errors,external};results.push(row);console.log(JSON.stringify(row));
 }catch(e){await p.screenshot({path:join(output,'failure-'+width+'x'+height+'.png')}).catch(()=>{});throw e}finally{await ctx.close()}
}}finally{await writeFile(join(output,'report.json'),JSON.stringify({engine,baseline,method:'64×64 hit-grid sampling of viewport-clipped SVG; excludes actually occluded DOM and visible HUD/form rectangles',results},null,2));await browser.close()}
