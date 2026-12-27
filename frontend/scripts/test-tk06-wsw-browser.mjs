// Owner-only original. Never bundle it or its derived output in a public CI artifact.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
const source=process.env.WSW_UXML;
if(!source)throw Error('WSW_UXML owner original required; NOT_RUN otherwise');
const bytes=await readFile(source),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(bytes),'50d85b731c912ab94b0acc2548c6d942123509719c91d1e2974aac00d6c1c14b');
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8846/CFDEI/',out=resolve(process.env.CFDEI_OWNER_EVIDENCE??'browser-evidence/tk06-wsw');await mkdir(out,{recursive:true});
const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}),c=await b.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'}),p=await c.newPage(),errors=[],external=[],checks=[];
p.on('pageerror',e=>errors.push(e.message));await c.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.origin+u.pathname),r.abort())});
const fit=p.locator('[data-v15-fit]'),sp=fit.getByRole('region',{name:'Full UXML spatial network graph'}),btn=(label,scope=sp)=>scope.getByRole('button',{name:label,exact:true}),click=(label,scope=sp)=>btn(label,scope).click(),download=async label=>{const [d]=await Promise.all([p.waitForEvent('download'),click(label)]);return readFile(await d.path())};
const count=t=>({nodes:t.nodes.length,edges:t.edges.length,groups:t.groups.length,rigid:t.edges.filter(e=>e.kind==='RIGID_AXIS').length,unresolved:t.issues.filter(x=>x.startsWith('Unresolved support ')).length});
try{
 await p.goto(base);await click('Desktop model workspace',p);await p.getByRole('tab',{name:'FIT',exact:true}).click();await click('Open FIT network modal editor',p);
 const scope=fit.getByText('Modal scope, files and example',{exact:true});if(!await scope.locator('..').evaluate(el=>el.open))await scope.click();
 await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:'WSW-2.uxml',mimeType:'application/xml',buffer:bytes});await click('Confirm modal replacement',fit);await click('Open full 3D source network',fit);
 const svg=sp.locator('svg[data-spatial-canvas]');await svg.waitFor();const before=await download('Export working topology evidence'),baseGraph=JSON.parse(before);assert.equal(baseGraph.edges.length,45);assert.equal(sha(await download('Download original UXML')),sha(bytes));checks.push('Actual original import and baseline export: 45 existing edges; original byte SHA exact');
 await click('Source repair');assert.equal(await sp.getByLabel('Declared CII rigid axes').textContent(),'59');await click('Preview source rigid recovery');await sp.getByText(/45 → 104 members/).waitFor();await click('Apply source rigid recovery');await p.waitForFunction(()=>document.querySelectorAll('svg[data-spatial-canvas] [data-layer="edges"] > [data-spatial-entity]').length===104);
 const restoredBytes=await download('Export working topology evidence'),t=JSON.parse(restoredBytes);assert.deepEqual(count(t),{nodes:107,edges:104,groups:3,rigid:59,unresolved:2});assert.equal(t.repairs.length,0);assert.equal(t.nodes.flatMap(n=>n.sourceSupports.filter(s=>!s.host)).length,2);assert.ok(t.edges.filter(e=>e.kind==='RIGID_AXIS').every(e=>e.structural==='fitting-review'&&!Object.hasOwn(e,'massKg')));checks.push('Explicit UI preview/apply: 59 rigid paths; 104 edges/107 nodes/3 groups; two unqualified restraints warned; no automatic repairs or mass assumption');
 await p.screenshot({path:join(out,'restored-source.png')});
 await click('Undo working repair');assert.deepEqual(await download('Export working topology evidence'),before);checks.push('Undo restores exact original working topology bytes');
 await click('Redo working repair');assert.deepEqual(await download('Export working topology evidence'),restoredBytes);checks.push('Redo restores exact repaired geometry-only working topology bytes');
 await click('Isometric XYZ');await click('Plan XY');await click('Elevation XZ');await click('Side YZ');await click('Fit graph');assert.deepEqual(await download('Export working topology evidence'),restoredBytes);checks.push('Actual orthographic presets and fit do not change topology');
 assert.equal(sha(await download('Download original UXML')),sha(bytes));assert.equal(sha(await readFile(source)),sha(bytes));assert.deepEqual(errors,[]);assert.deepEqual(external,[]);checks.push('Original source identity unchanged, zero page/network errors');
 const receipt={sourceSha256:sha(bytes),baseline:count(baseGraph),recovered:count(t),checks,engineeringQualified:false,errors,external};await writeFile(join(out,'receipt.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}catch(e){await p.screenshot({path:join(out,'failure.png')}).catch(()=>{});throw e}finally{await c.close();await b.close()}
