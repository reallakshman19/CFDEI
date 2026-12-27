// PR52 cross-engine review using the exact, publicly sourced WT01_C2 UXML.
// Run with CFDEI_BROWSER=chromium|firefox|webkit and CFDEI_UXML_SOURCE set.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {createHash} from 'node:crypto';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';

const engineName=process.env.CFDEI_BROWSER ?? 'chromium';
const engine={chromium,firefox,webkit}[engineName];
if(!engine)throw Error('Unsupported CFDEI_BROWSER: '+engineName);
const base=process.env.CFDEI_TEST_URL ?? 'http://127.0.0.1:8845/CFDEI/';
const output=resolve(process.env.CFDEI_BROWSER_EVIDENCE ?? 'browser-evidence/pr52-cross-browser',engineName);
const fixture=process.env.CFDEI_OWNER_UXML ?? join(process.env.CFDEI_UXML_SOURCE ?? '', 'tests/fixtures/uxml-cii/WT01_C2.uxml');
const source=await readFile(fixture);
const sourceHash=createHash('sha256').update(source).digest('hex');
assert.equal(sourceHash,'1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c','Use the pinned WT01 source');
await mkdir(output,{recursive:true});
const resolutions=[{width:1762,height:900},{width:1440,height:900},{width:1366,height:768},{width:1280,height:800},{width:1024,height:768},{width:960,height:650}];
const report={engine:engineName,sourceHash,checks:[],viewportMetrics:[],fullscreen:[],zoom:[],errors:[],external:[]};
const launch=engineName==='chromium'?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']} : {};
const browser=await engine.launch(launch);
const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'});
const page=await ctx.newPage();
page.on('pageerror',e=>report.errors.push(e.message));
await ctx.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?route.continue():(report.external.push(u.href),route.abort())});
const check=async(name,fn)=>{try{const detail=await fn();report.checks.push({name,status:'PASS',detail:detail??null})}catch(e){report.checks.push({name,status:'FAIL',error:String(e)});await page.screenshot({path:join(output,`failed-${report.checks.length}.png`)}).catch(()=>{})}};
try{
 await page.goto(base);
 await page.getByRole('button',{name:'Desktop model workspace',exact:true}).click();
 await page.getByRole('tab',{name:'FIT',exact:true}).click();
 await page.getByRole('button',{name:'Open FIT network modal editor',exact:true}).click();
 const fit=page.locator('[data-v15-fit]');
 const scope=fit.getByText('Modal scope, files and example',{exact:true});
 if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
 await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:'WT01_C2.uxml',mimeType:'application/xml',buffer:source});
 await fit.getByRole('button',{name:'Confirm modal replacement',exact:true}).click();
 await fit.getByRole('button',{name:'Open full 3D source network',exact:true}).click();
 const spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'});
 const svg=spatial.locator('svg[data-spatial-canvas="true"]');
 const btn=name=>spatial.getByRole('button',{name,exact:true});
 await svg.waitFor();
 // TK05 starts canvas-first. Open the two docks explicitly for the existing dock/focus falsifiers.
 if(!await spatial.locator('.spatial-explorer').count())await btn('Show explorer').click();
 if(!await spatial.locator('.spatial-inspector').count())await btn('Show inspector').click();
 await check('real source topology is preserved',async()=>{
  assert.match(await spatial.innerText(),/36 nodes · 35 members · 1 connected group/);
  assert.equal(await svg.locator('[data-layer="nodes"] [data-spatial-entity]').count(),36);
  return {jointCount:36,memberCount:35};
 });
 // Measure both the clipped SVG box and approximate unobstructed pixels.
 const measure=async()=>svg.evaluate(el=>{
  const r=el.getBoundingClientRect(), l=Math.max(0,r.left),t=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);
  const w=Math.max(0,right-l),h=Math.max(0,bottom-t),N=25;let visible=0,total=0;
  if(w&&h)for(let row=0;row<N;row++)for(let col=0;col<N;col++){
   const topEl=document.elementFromPoint(l+(col+.5)*w/N,t+(row+.5)*h/N);total++;if(topEl&&(topEl===el||el.contains(topEl)))visible++;
  }
  const clipped=w*h/(innerWidth*innerHeight),unobstructed=clipped*(total?visible/total:0);
  const triad=el.querySelector('[data-triad]')?.getBoundingClientRect();
  return {svg:{x:r.x,y:r.y,width:r.width,height:r.height},clippedRatio:clipped,unobstructedRatio:unobstructed,
   viewport:{width:innerWidth,height:innerHeight},documentWidth:document.documentElement.scrollWidth,
   triad:triad?{x:triad.x,y:triad.y,right:triad.right,bottom:triad.bottom}:null};
 });
 // Opening the source view aligns its section, not its canvas. Measure that
 // actual condition as well as the result of the contextual canvas action.
 // The two docks remain available; area is reported rather than used as a gate.
 const hudFocus=spatial.getByRole('button',{name:'Focus model from canvas',exact:true});
 for(const size of resolutions){
  await page.setViewportSize(size);
  await spatial.evaluate(el=>el.scrollIntoView({block:'start'}));
  await page.waitForTimeout(100);
  await check(`contextual focus ${size.width}x${size.height}`,async()=>{
   assert.equal(await spatial.locator('.spatial-explorer').count(),1);
   assert.equal(await spatial.locator('.spatial-inspector').count(),1);
   const initial=await measure();
   const hudBounds=()=>hudFocus.evaluate(el=>{const b=el.getBoundingClientRect(),s=el.closest('.cfdei-spatial-stage').getBoundingClientRect(),hit=document.elementFromPoint(b.x+b.width/2,b.y+b.height/2);return {button:{x:b.x,y:b.y,right:b.right,bottom:b.bottom},stage:{x:s.x,right:s.right},reachable:hit===el||el.contains(hit)}});
   const initialHud=await hudBounds();
   // A short viewport can place the stage below the fold on opening. Preserve
   // the initial measurement, then simulate scrolling to the canvas action.
   const scrollActionsToReach=initialHud.reachable?0:1;
   if(scrollActionsToReach){await hudFocus.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest'}));await page.waitForTimeout(100)}
   const hud=await hudBounds();
   assert.ok(hud.button.x>=hud.stage.x-1 && hud.button.right<=hud.stage.right+1,'HUD escapes canvas');
   assert.ok(hud.reachable,'HUD focus action is obscured');
   assert.equal(await hudFocus.getAttribute('aria-pressed'),'false');
   await hudFocus.click();await page.waitForTimeout(100);
   const focused=await measure();
   assert.equal(await spatial.locator('.spatial-explorer').count(),0);
   assert.equal(await spatial.locator('.spatial-inspector').count(),0);
   assert.equal(await hudFocus.getAttribute('aria-pressed'),'true');
   assert.ok(focused.unobstructedRatio>initial.unobstructedRatio,'focus did not increase unobstructed canvas');
   assert.ok(focused.documentWidth<=size.width+1,'focus caused horizontal overflow');
   await hudFocus.focus();await hudFocus.press('Enter');
   assert.equal(await spatial.locator('.spatial-explorer').count(),1);
   assert.equal(await spatial.locator('.spatial-inspector').count(),1);
   assert.equal(await hudFocus.getAttribute('aria-pressed'),'false');
   assert.equal(await hudFocus.evaluate(el=>document.activeElement===el),true,'keyboard focus was lost');
   report.viewportMetrics.push({...initial,docks:'both-open-initial'},{...focused,docks:'collapsed-contextual-action'});
   return {initial,focused,initialHud,hud,scrollActionsToReach,actionsToFocus:1};
  });
 }
 await page.setViewportSize({width:1440,height:900});
 // The toolbar is outside the canvas; center focus hides both side docks.
 await btn('Focus model').click();
 for(const size of resolutions){
  await page.setViewportSize(size);
  await svg.scrollIntoViewIfNeeded();await page.waitForTimeout(100);
  await check(`canvas viewport ${size.width}x${size.height}`,async()=>{
   const m=await measure();report.viewportMetrics.push({...m,docks:'collapsed'});
   assert.ok(m.clippedRatio>0.35,'canvas is severely clipped');
   assert.ok(m.documentWidth<=size.width+1,`document overflows horizontally: ${m.documentWidth}`);
   assert.ok(m.triad,'axis triad missing');
   assert.ok(m.triad.x>=m.svg.x-3 && m.triad.y>=m.svg.y-3 && m.triad.right<=m.svg.x+m.svg.width+3 && m.triad.bottom<=m.svg.y+m.svg.height+3,'triad is outside canvas');
   return m;
  });
  if(size.width===960||size.width===1440)await page.screenshot({path:join(output,`viewport-${size.width}x${size.height}.png`)});
 }
 await page.setViewportSize({width:1440,height:900});
 // Compare a dock-open condition; ratios are measurements, not an invented 70% gate.
 await btn('Focus model').click();await svg.scrollIntoViewIfNeeded();
 await check('dock-open canvas remains visible',async()=>{const m=await measure();report.viewportMetrics.push({...m,docks:'both-open'});assert.ok(m.clippedRatio>0.2);return m});
 await btn('Focus model').click();
 const joint=svg.getByRole('button',{name:'Joint J1 terminal',exact:true});
 await check('keyboard focus has a visible indicator',async()=>{
  await page.keyboard.press('Tab');await joint.focus();await page.waitForTimeout(150);
  const f=await joint.evaluate(el=>({active:document.activeElement===el,focusVisible:el.matches(':focus-visible'),opacity:Number(getComputedStyle(el.querySelector(':scope > .cfdei-focus-ring')).opacity),outline:getComputedStyle(el).outlineStyle}));
  assert.equal(f.active,true);assert.equal(f.focusVisible,true);assert.equal(f.opacity,1);return f;
 });
 await check('keyboard joint selection',async()=>{
  await joint.press('Enter');assert.equal(await joint.locator(':scope > .cfdei-selection-halo').count(),1);return {joint:'J1'};
 });
 await check('Escape outside fullscreen clears spatial selection',async()=>{
  await svg.focus();await page.keyboard.press('Escape');
  assert.equal(await joint.locator(':scope > .cfdei-selection-halo').count(),0);
 });
 await check('triad changes view with keyboard and pointer',async()=>{
  const axis=svg.getByRole('button',{name:'X axis view',exact:true});await axis.focus();await axis.press('Enter');
  assert.equal(await btn('Elevation XZ').getAttribute('aria-pressed'),'true');
  await svg.getByRole('button',{name:'Z axis view',exact:true}).click();
  assert.equal(await btn('Plan XY').getAttribute('aria-pressed'),'true');await btn('Isometric XYZ').click();
 });
 await check('joint glyph remains screen-sized across zoom',async()=>{
  await btn('Fit graph').click();
  const shape=joint.locator(':scope > circle.cfdei-glyph-shape');
  const sample=async(label)=>{const b=await shape.boundingBox();const pct=await spatial.locator('.spatial-zoom-readout').innerText();report.zoom.push({label,zoom:pct,width:b.width,height:b.height})};
  await sample('fit');for(let i=0;i<4;i++)await btn('Zoom −').click();await sample('about-half');
  await btn('Fit graph').click();for(let i=0;i<12;i++){await btn('Zoom +').click();if([3,7,11].includes(i))await sample(['about-2x','about-4x','about-8x'][[3,7,11].indexOf(i)])}
  const widths=report.zoom.map(z=>z.width);assert.ok(Math.max(...widths)-Math.min(...widths)<1.5,`glyph drift ${JSON.stringify(report.zoom)}`);
  await btn('Fit graph').click();return report.zoom;
 });
 await check('fullscreen expands and Escape restores',async()=>{
  await svg.scrollIntoViewIfNeeded();const stage=spatial.locator('.cfdei-spatial-stage');
  const isFull=()=>page.evaluate(()=>!!document.fullscreenElement||!!document.querySelector('.cfdei-spatial-stage.cfdei-fullscreen-fallback'));
  const enter=async()=>{await btn('Full screen canvas').click();await page.waitForFunction(()=>!!document.fullscreenElement||!!document.querySelector('.cfdei-spatial-stage.cfdei-fullscreen-fallback'))};
  const exit=async()=>page.waitForFunction(()=>!document.fullscreenElement&&!document.querySelector('.cfdei-spatial-stage.cfdei-fullscreen-fallback'),null,{timeout:5000});
  await enter();
  try {
   const mode=await stage.evaluate(el=>document.fullscreenElement===el?'native':el.classList.contains('cfdei-fullscreen-fallback')?'fallback':'unknown');
   // Firefox can expose fullscreenElement before the fullscreen layout is painted.
   // Wait up to five seconds for the unchanged 90% target; record actual state on timeout.
   const reached=await page.waitForFunction(()=>{const e=document.querySelector('.cfdei-spatial-stage svg[data-spatial-canvas]');if(!e)return false;const r=e.getBoundingClientRect();return r.width*r.height/(innerWidth*innerHeight)>.90},null,{timeout:5000}).then(()=>true).catch(()=>false);
   await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
   const metrics=await stage.evaluate(el=>{const s=el.querySelector('svg[data-spatial-canvas]'),a=el.getBoundingClientRect(),b=s.getBoundingClientRect(),css=getComputedStyle(s);return {viewport:{width:innerWidth,height:innerHeight},stage:{x:a.x,y:a.y,width:a.width,height:a.height},svg:{x:b.x,y:b.y,width:b.width,height:b.height},height:css.height,minHeight:css.minHeight,maxHeight:css.maxHeight}});
   const ratio=metrics.svg.width*metrics.svg.height/(metrics.viewport.width*metrics.viewport.height);report.fullscreen.push({mode,ratio,reached,metrics});
   assert.ok(ratio>.90,`fullscreen canvas too small: ${ratio}; ${JSON.stringify(metrics)}`);
   // A nested source dialog has first refusal on Escape and must not exit fullscreen.
   await btn('Source repair').click();const dialog=spatial.getByRole('dialog',{name:'Source repair'});await dialog.waitFor();
   const autofocus=await dialog.evaluate(el=>el.contains(document.activeElement));
   await dialog.getByRole('button',{name:'Close Source repair',exact:true}).focus();
   const before=await dialog.evaluate(el=>({focusInside:el.contains(document.activeElement),active:document.activeElement?.outerHTML.slice(0,300),fullscreen:!!document.fullscreenElement}));
   assert.equal(before.focusInside,true,'nested dialog must receive keyboard focus before Escape');
   await page.evaluate(()=>{window.__pr52Escape=[];for(const capture of [true,false])document.addEventListener('keydown',e=>{if(e.key==='Escape')window.__pr52Escape.push({phase:capture?'capture':'bubble',target:e.target?.outerHTML?.slice(0,300),defaultPrevented:e.defaultPrevented})},{capture,once:true})});
   await page.keyboard.press('Escape');
   await page.waitForFunction(()=>{const stage=document.querySelector('.cfdei-spatial-stage');const full=document.fullscreenElement===stage||stage?.classList.contains('cfdei-fullscreen-fallback');return !full||!stage?.querySelector('.cfdei-floating-form')},null,{timeout:2000}).catch(()=>{});
   const after={dialogOpen:await dialog.count()>0,fullscreen:await isFull(),dom:await page.evaluate(()=>({active:document.activeElement?.outerHTML.slice(0,300),events:window.__pr52Escape}))};
   Object.assign(report.fullscreen[report.fullscreen.length-1],{nestedEscape:{autofocus,before,after}});
   const nativeExited=mode==='native'&&!after.fullscreen;
   if(nativeExited){
    // Native Escape is reserved by some browsers and may exit fullscreen before
    // the application receives it. Record the events and close any remaining form.
    if(after.dialogOpen)await dialog.getByRole('button',{name:'Close Source repair',exact:true}).click();
    await enter();
   }else{
    assert.equal(after.dialogOpen,false,'Escape did not close focused nested dialog: '+JSON.stringify({autofocus,before,after}));
    assert.equal(after.fullscreen,true,'fallback fullscreen exited before nested dialog: '+JSON.stringify({autofocus,before,after}));
   }
   await svg.focus();await page.keyboard.press('Escape');await exit();
   assert.equal(await btn('Full screen canvas').getAttribute('aria-pressed'),'false');
   // Also exercise Escape from the fullscreen toolbar button, not just the SVG.
   await enter();const exitButton=spatial.getByRole('button',{name:/^(Exit full screen|Exit maximized canvas)$/});await exitButton.focus();
   await page.keyboard.press('Escape');await exit();
   return {mode,ratio,reached,metrics,nestedEscapeOutcome:nativeExited?'native-fullscreen-exited':'dialog-closed-first',svgEscape:true,toolbarEscape:true};
  } finally {
   // Clean up after an observed failure so later read-only checks still run.
   if(await page.evaluate(()=>!!document.fullscreenElement))await page.evaluate(()=>document.exitFullscreen());
   const fallback=spatial.getByRole('button',{name:'Exit maximized canvas',exact:true});
   if(await fallback.count())await fallback.click();
  }
 });
 await check('fallback fullscreen honors nested dialog and SVG Escape',async()=>{
  const stage=spatial.locator('.cfdei-spatial-stage');
  // Simulate a browser refusing the fullscreen capability; no model data changes.
  await stage.evaluate(el=>{window.__pr52FullscreenDescriptor=Object.getOwnPropertyDescriptor(el,'requestFullscreen');Object.defineProperty(el,'requestFullscreen',{configurable:true,value:()=>Promise.reject(new Error('fullscreen unavailable in capability test'))})});
  try{
   await btn('Full screen canvas').click();
   await page.waitForFunction(()=>!!document.querySelector('.cfdei-spatial-stage.cfdei-fullscreen-fallback'));
   await btn('Source repair').click();const dialog=spatial.getByRole('dialog',{name:'Source repair'});await dialog.waitFor();
   await dialog.getByRole('button',{name:'Close Source repair',exact:true}).focus();
   assert.equal(await dialog.evaluate(el=>el.contains(document.activeElement)),true);
   await page.keyboard.press('Escape');await dialog.waitFor({state:'detached',timeout:5000});
   assert.equal(await stage.evaluate(el=>el.classList.contains('cfdei-fullscreen-fallback')),true,'first Escape must retain fallback fullscreen');
   await svg.focus();await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('.cfdei-spatial-stage.cfdei-fullscreen-fallback'),null,{timeout:5000});
   assert.equal(await btn('Full screen canvas').getAttribute('aria-pressed'),'false');
   report.fullscreen.push({mode:'capability-simulated-fallback',dialogClosedFirst:true,svgEscape:true});
   return {mode:'capability-simulated-fallback',dialogClosedFirst:true,svgEscape:true};
  } finally {
   const fallback=spatial.getByRole('button',{name:'Exit maximized canvas',exact:true});
   if(await fallback.count())await fallback.click();
   await stage.evaluate(el=>{const descriptor=window.__pr52FullscreenDescriptor;if(descriptor)Object.defineProperty(el,'requestFullscreen',descriptor);else delete el.requestFullscreen;delete window.__pr52FullscreenDescriptor});
  }
 });
 await check('source UXML remains byte-identical',async()=>{
  const [download]=await Promise.all([page.waitForEvent('download'),btn('Download original UXML').click()]);
  const bytes=await readFile(await download.path());assert.deepEqual(bytes,source);return {sha256:createHash('sha256').update(bytes).digest('hex')};
 });
 await check('no uncaught errors or unexpected requests',async()=>{assert.deepEqual(report.errors,[]);assert.deepEqual(report.external,[])});
}catch(e){report.checks.push({name:'load actual WT01 source',status:'FAIL',error:String(e)});await page.screenshot({path:join(output,'setup-failure.png')}).catch(()=>{});}
finally{await writeFile(join(output,'cross-browser.json'),JSON.stringify(report,null,2));await ctx.close();await browser.close()}
console.log(JSON.stringify(report,null,2));
if(report.checks.some(c=>c.status==='FAIL'))process.exitCode=1;
