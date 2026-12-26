import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import {resolve,join} from 'node:path';
import {fileURLToPath} from 'node:url';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',root=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence'),out=join(root,'ir04-mode-shapes');await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}),ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[],external=[],rows=[];
p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
const btn=(name,where=p)=>where.getByRole('button',{name,exact:true});
try{
 await p.goto(base);await btn('Desktop model workspace').click();await p.getByRole('tab',{name:'FIT',exact:true}).click();await btn('Open FIT network modal editor').click();await p.getByText(/R23.*exact authored-source planar tree review and solve/).click();
 const pane=p.getByRole('region',{name:'R23 exact source planar tree'}),current=p.getByRole('region',{name:'Current exact source tree receipt'}),source=pane.getByLabel('Exact authored source UXML',{exact:true}),assignment=pane.getByLabel('Reviewed complete planar assignment JSON',{exact:true}),review=()=>pane.getByLabel('Review exact source-linked synthetic plan and explicitly supplied assumptions; not actual plant qualification',{exact:true}).check(),include=pane.getByLabel('Include signed mass-normalized mode vectors in receipt (optional)',{exact:true});
 const select=async tag=>{const src=tag==='small'?fileURLToPath(new URL('../tests/fixtures/r23-source-linked/small-nonuniform.uxml',import.meta.url)):join(root,'r23-large-authoring','authored-'+tag+'.uxml');await source.setInputFiles(src);await assignment.setInputFiles(join(root,'r23-actual-source','review-'+tag+'.json'));await review()};
 const run=async()=>{const started=performance.now();await btn('Run exact source tree diagnostic',pane).click();await current.waitFor({timeout:120000});const wall=performance.now()-started;const [d]=await Promise.all([p.waitForEvent('download',{timeout:60000}),btn('Export exact source tree receipt',pane).click()]);const bytes=await readFile(await d.path());return {r:JSON.parse(bytes),wall,bytes:bytes.length}};
 await select('small');assert.ok(!(await include.isChecked()));const baseline=await run();assert.ok(!Object.hasOwn(baseline.r,'modeShapeEvidence'),'Default receipt must not add mode arrays');
 await include.check();assert.equal(await current.count(),0,'Output option invalidates current receipt');
 for(const tag of ['small','1000','5000','10000']){
  const repetitions=tag==='small'?1:2;let prior=null;
  for(let rep=1;rep<=repetitions;rep++){
   await select(tag);assert.ok(await include.isChecked());const {r,wall,bytes}=await run(),ev=r.modeShapeEvidence;assert.equal(ev.schema,'CFDEI-modal-vector-evidence/1');assert.equal(ev.normalization,'MASS_NORMALIZED');assert.deepEqual(ev.dofs,['ux','uy','rz']);assert.equal(ev.sourceSha256,r.sourceSha256);assert.equal(ev.reviewSha256,r.reviewSha256);assert.equal(ev.nodeIds.length,r.physicalNodes);assert.equal(new Set(ev.nodeIds).size,r.physicalNodes);assert.ok(ev.vectors.every(v=>v.length===3*r.physicalNodes&&v.every(Number.isFinite)));assert.equal(ev.vectors.length,r.modes.length);
   const previousDefault=JSON.parse(await readFile(join(root,'r23-actual-source','browser-'+tag+'.json'),'utf8'));
   assert.ok(!Object.hasOwn(previousDefault,'modeShapeEvidence'));assert.equal(r.sourceSha256,previousDefault.sourceSha256);assert.equal(r.reviewSha256,previousDefault.reviewSha256);
   for(const k of ['displacements','signedApplied','signedReactions','staticCompliance','orthogonality','modes'])assert.deepEqual(r[k],previousDefault[k],k+' numerical parity with default current source');
   if(prior){assert.deepEqual(ev,prior.modeShapeEvidence);assert.deepEqual(r.modes.map(m=>m.frequencyHz),prior.modes.map(m=>m.frequencyHz));assert.equal(r.staticCompliance,prior.staticCompliance);}
   prior=r;await writeFile(join(out,'browser-'+tag+(rep===1?'':'-repeat')+'.json'),JSON.stringify(r));rows.push({tag,rep,nodes:r.physicalNodes,shapeValues:ev.vectors.length*ev.nodeIds.length*3,bytes,wallMs:wall,kernelMs:r.elapsedMs,sourceSha256:r.sourceSha256,reviewSha256:r.reviewSha256,frequencies:r.modes.map(m=>m.frequencyHz)});
  }
 }
 await p.screenshot({path:join(out,'10000-mode-evidence.png'),fullPage:true});
 // Static-only is an explicit reviewed assignment, never a fabricated mode.
 const sr=JSON.parse(await readFile(join(root,'r23-actual-source','review-small.json'),'utf8'));sr.modeCount=0;
 await select('small');await assignment.setInputFiles({name:'static-only-review.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sr))});await review();
 const stat=await run();assert.equal(stat.r.modeCount,0);assert.deepEqual(stat.r.modes,[]);assert.equal(stat.r.modeShapeEvidence,null);assert.equal(stat.r.staticCompliance,baseline.r.staticCompliance);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const report={passed:rows.length+3,rows,errors,external,engineeringQualified:false,scope:'Opt-in output mode vectors only; default solver and receipt unchanged'};await writeFile(join(out,'report.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await p.screenshot({path:join(out,'failure.png'),fullPage:true}).catch(()=>{});throw e}finally{await ctx.close();await browser.close()}
