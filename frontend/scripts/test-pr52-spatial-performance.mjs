// Spatial UI gesture benchmark. Generated scale fixtures are stress inputs,
// not real-project evidence. Owner fixtures remain local and optional.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {basename, join, resolve} from 'node:path';
import {chromium} from 'playwright';
import {authoredExport, validateAuthorDraft} from '../src/engineering/uxml/pipingAuthoring.ts';
import {makeSyntheticDraft} from './pr52-scale-fixture.mjs';

const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/';
const output=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence/pr52-spatial-performance');
const publicFixture=process.env.CFDEI_OWNER_UXML??join(process.env.CFDEI_UXML_SOURCE??'', 'tests/fixtures/uxml-cii/WT01_C2.uxml');
const extra=JSON.parse(process.env.CFDEI_PERF_EXTRA_UXMLS_JSON??'[]');
assert.ok(Array.isArray(extra)&&extra.every(x=>typeof x==='string'),'CFDEI_PERF_EXTRA_UXMLS_JSON must be an array of paths');
await mkdir(output,{recursive:true});
const sha256=b=>createHash('sha256').update(b).digest('hex');
const data=await readFile(publicFixture);
if(!process.env.CFDEI_OWNER_UXML)assert.equal(sha256(data),'1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c','Pinned WT01 bytes differ');
const cases=[{name:process.env.CFDEI_OWNER_UXML?'owner_override':'WT01_public',source:process.env.CFDEI_OWNER_UXML?'owner-provided override':'pinned public source',bytes:data,...(process.env.CFDEI_OWNER_UXML?{}:{expectedNodes:36})}];
for(const [i,path] of extra.entries())cases.push({name:`owner_${i+1}`,source:`owner-provided ${basename(path)}`,bytes:await readFile(path)});
for(const n of [100,500,1000]){
 const draft=makeSyntheticDraft(n);validateAuthorDraft(draft,true);
 const exported=authoredExport(draft,true);assert.equal(exported.geometry.engineeringQualified,false);
 cases.push({name:`generated_${n}`,source:'generated straight-run stress model',bytes:Buffer.from(exported.xml),authoredJoints:n,expectedNodes:exported.topology.nodes.length});
}
const q=(values,p)=>{const a=[...values].sort((x,y)=>x-y);return Number(a[Math.min(a.length-1,Math.ceil(p*a.length)-1)].toFixed(2))};
const summarize=values=>({samples:values.length,p50Ms:q(values,.5),p95Ms:q(values,.95),maxMs:Number(Math.max(...values).toFixed(2))});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
let failures=0;
const result={method:'Playwright wall-clock round trip through actual UI gesture plus two animation frames; 20 samples per gesture',fixtureCustody:'Generated stress cases are synthetic. Owner fixture bytes are not saved by this script.',cases:[]};
const waitPaint=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
try{
 for(const test of cases){
  const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true});
  const p=await context.newPage(),errors=[],external=[];
  p.setDefaultTimeout(60000);
  p.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',route=>{const u=new URL(route.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?route.continue():(external.push(u.href),route.abort())});
  try{
   await p.goto(base);
   await p.getByRole('button',{name:'Desktop model workspace',exact:true}).click();
   await p.getByRole('tab',{name:'FIT',exact:true}).click();
   await p.getByRole('button',{name:'Open FIT network modal editor',exact:true}).click();
   const fit=p.locator('[data-v15-fit]');
   const scope=fit.getByText('Modal scope, files and example',{exact:true});
   if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
   await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:`${test.name}.uxml`,mimeType:'application/xml',buffer:test.bytes});
   await fit.getByRole('button',{name:'Confirm modal replacement',exact:true}).click();
   await fit.getByRole('button',{name:'Open full 3D source network',exact:true}).click();
   const spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'});
   const svg=spatial.locator('svg[data-spatial-canvas="true"]');await svg.waitFor();
   // Preserve the historical dock-open measurement condition.
   if(!await spatial.locator('.spatial-explorer').count())await spatial.getByRole('button',{name:'Show explorer',exact:true}).click();
   if(!await spatial.locator('.spatial-inspector').count())await spatial.getByRole('button',{name:'Show inspector',exact:true}).click();
   const nodes=svg.locator('[data-layer="nodes"] > [data-spatial-entity]');const n=await nodes.count();
   assert.ok(n>=2,`${test.name}: fewer than 2 spatial nodes`);
   if(test.expectedNodes!==undefined)assert.equal(n,test.expectedNodes,`${test.name}: unexpected spatial node count`);
   const download=async name=>{const [f]=await Promise.all([p.waitForEvent('download'),spatial.getByRole('button',{name,exact:true}).click()]);return readFile(await f.path())};
   const topologyBefore=await download('Export working topology evidence');
   const originalBefore=await download('Download original UXML');
   assert.equal(sha256(originalBefore),sha256(test.bytes),`${test.name}: original source bytes changed on import`);
   await svg.scrollIntoViewIfNeeded();
   // A real pointer gesture must start on blank canvas, away from glyphs and triad.
   const findBlank=()=>svg.evaluate(el=>{
    const b=el.getBoundingClientRect();
    for(const fy of [.15,.2,.8,.85,.35,.65])for(const fx of [.5,.3,.7,.4,.6]){
     const x=b.left+b.width*fx,y=b.top+b.height*fy,t=document.elementFromPoint(x,y);
     if(t&&el.contains(t)&&!t.closest('[data-spatial-entity], [data-triad]'))return {x,y};
    }
    throw Error('No visible blank canvas point for pointer gesture');
   });
   const probe=nodes.first().locator('circle.cfdei-glyph-shape').first();
   const position=async()=>probe.evaluate(e=>({x:+e.getAttribute('cx'),y:+e.getAttribute('cy')}));
   const changed=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)>1e-5;
   async function dragSamples(tool){
    await spatial.getByRole('button',{name:tool,exact:true}).click();await svg.scrollIntoViewIfNeeded();
    const blank=await findBlank();const samples=[];
    for(let i=0;i<20;i++){
     const before=await position(),direction=i%2===0?1:-1;
     await p.mouse.move(blank.x,blank.y);const t=performance.now();await p.mouse.down();
     await p.mouse.move(blank.x+direction*12,blank.y+direction*8);await p.mouse.up();await waitPaint(p);
     samples.push(performance.now()-t);const after=await position();
     assert.ok(changed(before,after),`${test.name}: ${tool} gesture ${i+1} did not update projected geometry`);
    }
    return summarize(samples);
   }
   const orbit=await dragSamples('Orbit');
   const pan=await dragSamples('Pan');
   await spatial.getByRole('button',{name:'Isometric XYZ',exact:true}).click();
   await spatial.getByRole('button',{name:'Orbit',exact:true}).click();
   await svg.scrollIntoViewIfNeeded();
   const selections=[nodes.nth(Math.floor(n/3)),nodes.nth(Math.floor(2*n/3))];
   async function selectedId(el){const label=await el.getAttribute('aria-label');assert.ok(label?.startsWith('Joint '));return label.slice(6).replace(/ terminal$/,'')}
   const ids=await Promise.all(selections.map(selectedId));assert.notEqual(ids[0],ids[1]);
   const chosen=spatial.getByLabel('Select spatial joint',{exact:true});
   const keyboard=[],pointer=[];let chooserCount=0;
   for(let i=0;i<20;i++){
    const index=i%2,el=selections[index],id=ids[index];await el.focus();const t=performance.now();
    await p.keyboard.press('Enter');await waitPaint(p);keyboard.push(performance.now()-t);
    assert.equal(await chosen.inputValue(),id,`${test.name}: keyboard picked the wrong joint`);
   }
   for(let i=0;i<20;i++){
    const index=(i+1)%2,el=selections[index],id=ids[index],hit=el.locator('[data-hit-target]').first(),box=await hit.boundingBox();
    assert.ok(box,`${test.name}: missing pointer target`);const t=performance.now();
    await p.mouse.click(box.x+box.width/2,box.y+box.height/2);
    const menu=spatial.getByRole('menu',{name:'Spatial entity actions'});
    if(await menu.isVisible()){
     const choice=menu.getByRole('menuitem',{name:`Select ${id}`,exact:true});
     assert.equal(await choice.count(),1,`${test.name}: overlapping chooser omitted ${id}`);
     await choice.click();chooserCount++;
    }
    await waitPaint(p);pointer.push(performance.now()-t);
    assert.equal(await chosen.inputValue(),id,`${test.name}: pointer picked the wrong joint`);
   }
   const topologyAfter=await download('Export working topology evidence');
   const originalAfter=await download('Download original UXML');
   assert.equal(sha256(topologyAfter),sha256(topologyBefore),`${test.name}: visual interactions changed working topology`);
   assert.equal(sha256(originalAfter),sha256(test.bytes),`${test.name}: visual interactions changed original source`);
   assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
   result.cases.push({name:test.name,source:test.source,authoredJoints:test.authoredJoints??null,spatialNodes:n,orbit,pan,keyboardSelection:summarize(keyboard),pointerSelection:summarize(pointer),chooserCount,originalAndTopologyUnchanged:true,pageErrors:errors.length,externalRequests:external.length});
   await p.screenshot({path:join(output,`spatial-gesture-${test.name}.png`)});
   console.log(JSON.stringify(result.cases.at(-1)));
  }catch(e){failures++;result.cases.push({name:test.name,source:test.source,status:'FAILED',reason:String(e),pageErrors:errors,externalRequests:external});await p.screenshot({path:join(output,`spatial-gesture-${test.name}-failure.png`)}).catch(()=>{});console.error(`${test.name}: ${String(e)}`)}
  finally{await context.close()}
 }
 if(failures)throw Error(`${failures} spatial gesture case(s) failed; see evidence JSON`);
}finally{
 await writeFile(join(output,'spatial-gesture-performance.json'),JSON.stringify(result,null,2));
 await browser.close();
}
