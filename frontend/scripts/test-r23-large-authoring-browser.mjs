import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r23-large-authoring'),base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/';await mkdir(out,{recursive:true});
const b=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}),ctx=await b.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true}),p=await ctx.newPage(),errors=[],external=[],checks=[],rows=[];
p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
const click=(n,where=p)=>where.getByRole('button',{name:n,exact:true}).click(),root=p.locator('[data-r23-large-authoring]'),label=n=>root.getByLabel(n,{exact:true}),get=async name=>{const [d]=await Promise.all([p.waitForEvent('download',{timeout:90000}),click(name,root)]);return readFile(await d.path())},sha=b=>createHash('sha256').update(b).digest('hex');
try{
 await p.goto(base);await click('Desktop model workspace');await p.getByRole('tab',{name:'FIT',exact:true}).click();await click('Open FIT network modal editor');await p.getByText('R23 · bounded scalable synthetic modal diagnostic (not full model solve)',{exact:true}).click();await click('Open separate large authoring');await root.waitFor();
 assert.ok(await root.getByRole('button',{name:'Generate large authored UXML',exact:true}).isDisabled());
 for(const n of [1000,5000,10000]){
  await label('R23 large authored joint count').selectOption(String(n));await label('Review R23 large authoring recipe').check();await click('Generate large authored UXML',root);await root.getByRole('status').filter({hasText:'REVIEW ONLY · current exact synthetic source'}).waitFor({timeout:180000});
  const r=JSON.parse(await get('Export large authoring receipt JSON')),expected=JSON.parse(await readFile(join(out,'authored-'+n+'-receipt.json'),'utf8'));assert.equal(r.authorJoints,n);assert.equal(r.sourceSha256,expected.sourceSha256);assert.equal(r.draftSha256,expected.draftSha256);assert.equal(r.workingNodes,expected.workingNodes);assert.equal(r.workingEdges,expected.workingEdges);assert.equal(r.solverAdoption,'NOT_AUTHORIZED');assert.ok(!r.engineeringQualified);
  const xml=await get('Export large authored UXML'),draft=await get('Export large authored draft JSON');assert.equal(sha(xml),r.sourceSha256);assert.equal(sha(draft),r.draftSha256);assert.equal(xml.length,r.sourceBytes);
  await writeFile(join(out,'browser-authored-'+n+'-receipt.json'),JSON.stringify(r,null,2));rows.push({tier:n,sourceSha256:sha(xml),sourceBytes:xml.length,draftSha256:sha(draft),workingNodes:r.workingNodes});
  checks.push('Actual worker-authored and downloaded '+n+' real joints, matching source/draft hashes');
 }
 // The exact separately bounded read-back path accepts 35.9 MB only through this
 // explicit synthetic recipe, not the ordinary CAD importer.
 await label('Verify R23 exact batch UXML').setInputFiles(join(out,'authored-10000.uxml'));await click('Verify exact batch UXML readback',root);await root.getByRole('status').filter({hasText:'REVIEW ONLY · byte-exact source verified'}).waitFor({timeout:180000});const verified=JSON.parse(await get('Export large authoring receipt JSON'));assert.equal(verified.sourceSha256,rows.at(-1).sourceSha256);checks.push('Actual worker verifies the exported 10k source exact bytes against recipe');
 await label('R23 large authoring basis').fill('Changed reviewed recipe basis');assert.equal(await root.getByRole('button',{name:'Export large authored UXML',exact:true}).count(),0);assert.ok(await root.getByRole('button',{name:'Generate large authored UXML',exact:true}).isDisabled());checks.push('Changing source basis clears receipt and requires review; no solver adoption');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);await p.screenshot({path:join(out,'browser.png')});const report={passed:checks.length,checks,rows,errors,external,engineeringQualified:false};await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await p.screenshot({path:join(out,'failure.png')}).catch(()=>{});await writeFile(join(out,'failure.json'),JSON.stringify({message:String(e),checks,errors,external,body:(await p.locator('body').innerText()).slice(-20000)},null,2));throw e}finally{await ctx.close();await b.close()}
