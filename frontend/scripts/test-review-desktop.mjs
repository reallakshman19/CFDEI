// Static-first review remediation. Real browser, real static bundles, local mock HTTP only.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,relative,isAbsolute,sep} from 'node:path';
import {gzipSync} from 'node:zlib';
import {chromium} from 'playwright';
const root=resolve('dist'), baseline=process.env.CFDEI_REVIEW_BASELINE_DIST, out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','review-desktop');await mkdir(out,{recursive:true});
const serve=async dir=>{const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');if(!u.pathname.startsWith('/CFDEI/')){res.writeHead(404).end();return;}const rel=u.pathname.slice(7)||'index.html';const file=resolve(dir,rel);const below=relative(resolve(dir),file);assert.ok(below&&below!=='..'&&!below.startsWith('..'+sep)&&!isAbsolute(below));const body=await readFile(file);res.setHeader('Content-Type',({'.html':'text/html','.js':'application/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webmanifest':'application/manifest+json'})[extname(file)]??'application/octet-stream');res.setHeader('Cache-Control','no-store');res.end(body);}catch{res.writeHead(404).end();}});await new Promise(r=>server.listen(0,'127.0.0.1',r));return {server,url:`http://127.0.0.1:${server.address().port}/CFDEI/`};};
const candidate=await serve(root),base=baseline?await serve(resolve(baseline)):null;
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const opts={serviceWorkers:'block',viewport:{width:1440,height:900},acceptDownloads:true};
const button=(p,n)=>p.getByRole('button',{name:n,exact:true}),label=(p,n)=>p.getByLabel(n,{exact:true});
const errs=[],calls=[],socketAttempts=[];let posts=0,authPosts=0;
const calc=async(p,legacy=false)=>{const t=performance.now();await button(p,legacy?'Load reference case':'Use editable example').click();await button(p,'Calculate locally').click();await p.locator('[data-local-status]').filter({hasText:'Calculated'}).waitFor();return +(performance.now()-t).toFixed(1);};
const median=xs=>xs.toSorted((a,b)=>a-b)[Math.floor(xs.length/2)];
async function cold(site,dir){const ctx=await browser.newContext(opts),p=await ctx.newPage();try{const start=performance.now();await p.goto(site.url,{waitUntil:'domcontentloaded'});await label(p,'Local method').waitFor();const readyMs=+(performance.now()-start).toFixed(1);const urls=await p.evaluate(()=>performance.getEntriesByType('resource').filter(r=>new URL(r.name).pathname.endsWith('.js')).map(r=>new URL(r.name).pathname.slice(7)));const scripts=[];for(const name of [...new Set(urls)]){const bytes=await readFile(resolve(dir,name));scripts.push({name,bytes:bytes.length,gzipBytes:gzipSync(bytes).length});}const fitJourneyMs=await calc(p,site===base);return {readyMs,fitJourneyMs,scripts,initialJsBytes:scripts.reduce((a,x)=>a+x.bytes,0),initialJsGzipBytes:scripts.reduce((a,x)=>a+x.gzipBytes,0)};}finally{await ctx.close();}}
try{
 const warmup=await cold(candidate,root); const before=[],after=[];for(let i=0;i<5;i++){if(base)before.push(await cold(base,resolve(baseline)));after.push(await cold(candidate,root));}
 assert.ok(after.every(r=>r.initialJsBytes<500000&&!r.scripts.some(x=>/plotly|parse-|write-/.test(x.name))),JSON.stringify(after));
 const context=await browser.newContext(opts),p=await context.newPage();p.on('pageerror',e=>errs.push(e.message));p.on('websocket',ws=>socketAttempts.push(ws.url()));
 await context.addInitScript(origin=>localStorage.setItem('ei_api_base',origin+'/api/v1'),new URL(candidate.url).origin);
 const fixture={job_id:'job_0123456789abcdef0123456789abcdef',case_type:'elbow_fit_des',stage:'COMPLETED',run_kind:'SYNTHETIC_REGRESSION',progress_pct:100,celery_state:'SUCCESS'};
 await context.route('**/api/v1/**',async route=>{
  const req=route.request(),path=new URL(req.url()).pathname;calls.push({path,method:req.method()});
  const token=req.headers()['authorization'];
  if(path.endsWith('/health'))return route.fulfill({json:{status:'ok',auth_enabled:true}});
  if(path.endsWith('/auth/token')){authPosts++;assert.deepEqual(req.postDataJSON(),{username:'mock-engineer',password:'mock-only'});return route.fulfill({json:{access_token:'mock-only-token'}});}
  assert.equal(token,'Bearer mock-only-token');
  if(path.endsWith('/jobs/des')){posts++;assert.equal(req.postDataJSON().dry_run,true);return route.fulfill({status:202,json:fixture});}
  if(path.endsWith('/jobs/job_0123456789abcdef0123456789abcdef/report')){const axis={rms_n:1,peak_freq_hz:5,freq_hz:[0,5],psd_n2_hz:[0,1]};return route.fulfill({json:{...fixture,bends:{ELB_01:{axes:{fx:axis,fy:axis,fz:axis},momentum_check:{sign_convention_ok:null}}},fs_hz:400,burn_in_s:.4,lowpass_cutoff_hz:180,plant_rotation_deg:{rx_deg:0,ry_deg:0,rz_deg:0}}});}
  if(path.endsWith('/jobs/job_0123456789abcdef0123456789abcdef'))return route.fulfill({json:fixture});
  if(path.endsWith('/export/case_bundle_zip'))return route.fulfill({body:'mock bundle',headers:{'Content-Disposition':'attachment; filename="mock-only.zip"'}});
  if(path.endsWith('/jobs')||path.endsWith('/screening/batches'))return route.fulfill({json:[]});
  throw Error('Unexpected mock route: '+path);
 });
 await p.goto(candidate.url);await label(p,'Local method').waitFor();assert.equal(await p.locator('[data-workspace-mode]').getAttribute('data-workspace-mode'),'static');assert.equal(await p.getByRole('navigation',{name:'Primary navigation'}).getByRole('button').count(),3);assert.equal(await label(p,'Backend API').count(),0);assert.equal(await button(p,'Native case builder').count(),0);
 await button(p,'Screening Register').click();assert.equal(await button(p,'Run server sample batch').count(),0);await button(p,'Results & exports').click();assert.equal(await p.getByRole('region',{name:'Native packages'}).count(),0);await button(p,'Work on a case').click();await calc(p);assert.equal(calls.length,0);assert.equal(socketAttempts.length,0);await p.screenshot({path:out+'/static-first.png'});
 await button(p,'Enable Native 3D Mode').click();await label(p,'Backend API').waitFor();assert.equal(await p.getByRole('navigation',{name:'Primary navigation'}).getByRole('button').count(),5);await p.getByRole('status').filter({hasText:'Sign in required'}).waitFor();assert.equal(await button(p,'Launch Solver Job').count(),0);
 // Exercise the real connection form reload, then mock login.
 await button(p,'Connect').click();await label(p,'Username').waitFor();assert.equal(await p.locator('[data-workspace-mode]').getAttribute('data-workspace-mode'),'native');await label(p,'Username').fill('mock-engineer');await label(p,'Password').fill('mock-only');await button(p,'Sign In').click();await p.getByRole('status').filter({hasText:'Authenticated API'}).waitFor();assert.equal(authPosts,1);
 await button(p,'Native case builder').click();await button(p,'Launch Solver Job').waitFor();assert.ok(await button(p,'Launch Solver Job').isEnabled());await p.screenshot({path:out+'/native-explicit.png'});await button(p,'Launch Solver Job').click();await p.getByText(/Stage:.*COMPLETED/).waitFor();assert.equal(posts,1);
 await button(p,'Inspect Results & Download Packages →').click();const native=p.getByRole('region',{name:'Native packages'});await native.getByText('SYNTHETIC_REGRESSION',{exact:true}).waitFor();await p.locator('.js-plotly-plot').waitFor();assert.ok(await p.evaluate(()=>performance.getEntriesByType('resource').some(r=>/plotly-basic/.test(r.name))));
 const d=p.waitForEvent('download');await button(p,'Download Full OpenFOAM/preCICE Case (.zip)').click();assert.equal((await d).suggestedFilename(),'mock-only.zip');await p.screenshot({path:out+'/native-mock-results.png'});
 // Inherited native result viewport regression: ensure long identifiers wrap
 // without clipping or truncation. This is a narrow legacy CI guard, not new
 // mobile workbench scope. Restore the normal desktop viewport immediately.
 await p.setViewportSize({width:390,height:844});
 // Plotly's existing responsive resize is asynchronous; measure after it redraws.
 await p.waitForFunction(()=>document.documentElement.scrollWidth<=innerWidth+1,{},{timeout:5000});
 const identity=native.locator('.native-job-identity');
 const narrow=await identity.evaluate(n=>({id:n.textContent,width:n.clientWidth,scroll:n.scrollWidth,documentScroll:document.documentElement.scrollWidth,viewport:innerWidth}));
 assert.ok(narrow.id.includes(fixture.job_id),'Complete identifier must remain visible/copyable');
 assert.ok(narrow.scroll<=narrow.width+1&&narrow.documentScroll<=narrow.viewport+1,JSON.stringify(narrow));
 await p.setViewportSize({width:1440,height:900});

 await button(p,'Disable Native 3D Mode').click();assert.equal(await p.getByRole('region',{name:'Native packages'}).count(),0);assert.equal(await button(p,'Compute monitor').count(),0);const count=calls.length;await button(p,'Work on a case').click();await calc(p);await p.reload();await label(p,'Local method').waitFor();assert.equal(await p.locator('[data-workspace-mode]').getAttribute('data-workspace-mode'),'static');assert.equal(calls.length,count);assert.equal(posts,1);assert.deepEqual(errs,[]);
 const metric=rows=>rows.length?{readyMedianMs:median(rows.map(r=>r.readyMs)),fitJourneyMedianMs:median(rows.map(r=>r.fitJourneyMs)),initialJsBytes:rows[0].initialJsBytes,initialJsGzipBytes:rows[0].initialJsGzipBytes,samples:rows}:null;
 const report={desktop:'1440x900',baseline:metric(before),candidate:metric(after),mockOnly:{healthRequests:calls.filter(x=>x.path.endsWith('/health')).length,authPosts,launchPosts:posts,exportCalls:calls.filter(x=>x.path.includes('/export/')).length,staticApiRequests:0,staticPrimaryRoutes:3,nativePrimaryRoutes:5,lazyNativeChart:true,nativeLiveRuns:0,nativeIdentityNarrowViewport:narrow},pageErrors:errs,limitations:'Local loopback cold page with service worker blocked; separate offline tests verify full precache. Timing is not owner PC evidence.'};
 await writeFile(out+'/review-desktop.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));await context.close();
}finally{await browser.close();candidate.server.close();base?.server.close();}
