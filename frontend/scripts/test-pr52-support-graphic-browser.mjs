// Real publicly pinned source, actual interactive SVG; private fixtures are not uploaded.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/';
const fixture=process.env.CFDEI_OWNER_UXML??join(process.env.CFDEI_UXML_SOURCE??'','tests/fixtures/uxml-cii/WT01_C2.uxml');
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','support-protocol');await mkdir(out,{recursive:true});
const source=await readFile(fixture),sha=b=>createHash('sha256').update(b).digest('hex');assert.equal(sha(source),'1c0e054500db018a9daae0ae6b2bd31bb837131d436994ed80e4b70b1088d95c');
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true}),p=await ctx.newPage(),errors=[],external=[],checks=[];
p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.origin+u.pathname),r.abort())});
try{
 await p.goto(base);await p.getByRole('button',{name:'Desktop model workspace',exact:true}).click();await p.getByRole('tab',{name:'FIT',exact:true}).click();await p.getByRole('button',{name:'Open FIT network modal editor',exact:true}).click();
 const fit=p.locator('[data-v15-fit]'),scope=fit.getByText('Modal scope, files and example',{exact:true});if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
 await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:'WT01_C2.uxml',mimeType:'application/xml',buffer:source});await fit.getByRole('button',{name:'Confirm modal replacement',exact:true}).click();await fit.getByRole('button',{name:'Open full 3D source network',exact:true}).click();
 const spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'}),canvas=spatial.locator('svg[data-spatial-canvas="true"]'),buttons=name=>spatial.getByRole('button',{name,exact:true});await canvas.waitFor();
 async function download(name){const [d]=await Promise.all([p.waitForEvent('download'),buttons(name).click()]);return readFile(await d.path())}
 const original=await download('Export working topology evidence');assert.equal(sha(await download('Download original UXML')),sha(source));checks.push('Original source and topology exports captured');
 await canvas.scrollIntoViewIfNeeded();const node=canvas.locator('[data-spatial-entity]:has([data-support-protocol])').first();await node.waitFor();assert.ok(await node.locator('[data-support-protocol]').count());checks.push('Protocol SVG is visible for an accepted physical host');
 const label=await node.getAttribute('aria-label');assert.match(label,/^Joint \S+/);await node.focus();await node.press('Enter');assert.ok(await node.locator(':scope > .cfdei-selection-halo').count());checks.push('Keyboard selects the exact support joint');
 const before=await node.locator('[data-glyph-kind]').first().boundingBox();assert.ok(before&&before.width>0&&before.height>0);await buttons('Zoom +').click();const after=await node.locator('[data-glyph-kind]').first().boundingBox();assert.ok(after&&Math.abs(after.width-before.width)<1&&Math.abs(after.height-before.height)<1);checks.push('Support glyph is zoom invariant');
 const hit=await node.locator(':scope > [data-hit-target]').boundingBox();assert.ok(hit&&hit.width>=7.5&&hit.width<=28.5&&hit.height>=7.5&&hit.height<=28.5);checks.push('Dense support hit area remains bounded and usable');
 assert.equal(await node.locator('[data-glyph-kind]').first().getAttribute('pointer-events'),'none');checks.push('Nested protocol symbol does not intercept pointer hits');
 await canvas.focus();await canvas.press('Escape');assert.equal(await node.locator(':scope > .cfdei-selection-halo').count(),0);await node.scrollIntoViewIfNeeded();const point=await node.locator('circle.cfdei-glyph-shape').evaluate(el=>{const p=new DOMPoint(Number(el.getAttribute('cx')),Number(el.getAttribute('cy'))).matrixTransform(el.getScreenCTM());return {x:p.x,y:p.y}});await p.mouse.click(point.x,point.y);const menu=spatial.getByRole('menu',{name:'Spatial entity actions'});if(await menu.isVisible()){const id=label.match(/^Joint (\S+)/)[1];assert.ok(await menu.getByRole('menuitem',{name:'Select '+id,exact:true}).count());await p.keyboard.press('Escape')}else assert.ok(await node.locator(':scope > .cfdei-selection-halo').count());checks.push('Pointer selects the node or opens the overlap chooser');
 const warned=canvas.locator('[data-spatial-entity]:has([data-support-warning="true"])').first();assert.ok(await warned.count());const descId=await warned.getAttribute('aria-describedby');assert.ok(descId);const desc=await warned.evaluate((el,id)=>document.getElementById(id)?.textContent,descId);assert.ok(desc&&desc.trim().length>5);checks.push('Unqualified source fields remain visibly and accessibly warned');
 for(const preset of ['Isometric XYZ','Plan XY','Elevation XZ','Side YZ']){await buttons(preset).click();assert.ok(await canvas.locator('[data-support-host-axis]').count(),`host-axis cue missing in ${preset}`);}
 checks.push('Host-axis or end-on cue remains visible in four projections');
 assert.deepEqual(await download('Export working topology evidence'),original);assert.equal(sha(await download('Download original UXML')),sha(source));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);checks.push('Navigation did not modify source or topology; no errors or external requests');
 await p.screenshot({path:join(out,'support-protocol.png')});await writeFile(join(out,'report.json'),JSON.stringify({checks,errors,external},null,2));console.log(JSON.stringify({passed:checks.length,checks}));
}finally{await browser.close()}
