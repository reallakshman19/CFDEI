import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium} from 'playwright';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','native-bundle');await mkdir(out,{recursive:true});
const scratch=await mkdtemp(join(tmpdir(),'cfdei-r7-'));const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});
let page=await ctx.newPage();const errors=[],api=[],external=[];
ctx.on('request',r=>{const u=new URL(r.url());if(u.pathname.includes('/api/'))api.push(r.url());if(['http:','https:'].includes(u.protocol)&&u.origin!==new URL(base).origin)external.push(r.url());});
const watch=p=>p.on('pageerror',e=>errors.push(e.message));watch(page);
const btn=n=>page.getByRole('button',{name:n,exact:true}),label=n=>page.getByLabel(n,{exact:true});
const prepare=async()=>{await btn('Results & exports').click();await btn('Prepare external native job').click();await btn('Export external job ZIP').waitFor();assert.equal(await btn('Launch Solver Job').count(),0);assert.equal(await label('Backend API').count(),0);};
const download=async(name,path)=>{const pending=page.waitForEvent('download');await btn(name).click();const d=await pending;await d.saveAs(path);return readFile(path);};
const inputs=(id)=>page.getByRole('checkbox',{name:/Synthetic regression mode/});
const proof=[];
async function exportJob(name,synthetic=true){
 if(synthetic)await inputs().check();else await inputs().uncheck();
 const path=join(out,name+'-job.zip');await download('Export external job ZIP',path);await page.locator('[data-external-job-export]').waitFor();
 const dest=join(scratch,name);const runner=JSON.parse(execFileSync('python',['scripts/test-native-bundle-runner.py',path,dest],{encoding:'utf8',timeout:90000}));proof.push({name,...runner});await writeFile(join(out,name+'-runner-proof.json'),JSON.stringify(runner,null,2));
 if(synthetic){for(const f of ['results.zip','raw-histories.zip','tampered.zip','wrong-kind.zip','unsafe.zip']){const bytes=await readFile(join(dest,f));if(f==='results.zip')await writeFile(join(out,name+'-results.zip'),bytes);if(f==='raw-histories.zip')await writeFile(join(out,name+'-raw.zip'),bytes);} }
 return {name,path,dest,runner};
}
const chooseBenchmark=async id=>{await label('Native benchmark').selectOption(id);await btn('Load native benchmark').click();};
try{
 await page.goto(base);await page.locator('[data-offline-ready="yes"]').waitFor({timeout:60000});await page.close();await ctx.setOffline(true);page=await ctx.newPage();watch(page);await page.goto(base);await page.locator('[data-offline-ready="yes"]').waitFor();
 assert.equal(await page.locator('[data-workspace-mode]').getAttribute('data-workspace-mode'),'static');
 await prepare();await chooseBenchmark('FIT-coarse');await label('Low-pass (Hz)').fill('250');await btn('Export external job ZIP').click();await page.locator('[data-external-job-error]').filter({hasText:'Nyquist'}).waitFor();await label('Low-pass (Hz)').fill('200');
 const live=await exportJob('fit-native-prepare',false);assert.equal(live.runner.synthetic,false);
 const fit=await exportJob('fit-synthetic');
 const jobs=[fit];
 for(const [id,name] of [['FIP-square_surrogate-L0.22-U10-coarse','fip-square'],['FIP-circular_saddle-L0.22-U10-coarse','fip-circular'],['TW-coarse-long','thermowell']]){
  await chooseBenchmark(id);await exportJob(name+'-native-prepare',false);jobs.push(await exportJob(name));
 }
 // Real analytical spool fixtures with explicit cap/plane declarations, not native mesh execution.
 const fixtureScript=`import sys,pathlib
sys.path.insert(0,'../backend/scripts')
from stl_benchmark_fixtures import fixture,encode,spool_surface
for k in ['multi','binary']:
 b,c=fixture(k);pathlib.Path(sys.argv[1],k+'.stl').write_bytes(b)
pathlib.Path(sys.argv[1],'open.stl').write_bytes(encode(spool_surface('multi')[:-1]))
`;
 execFileSync('python',['-c',fixtureScript,scratch]);
 await label('Native case family').selectOption('stl_spool_des');await label('Pipe ID (m)').fill('.08');await label('Duration (s)').fill('0.5');await label('Burn-in trim (s)').fill('0.1');await label('Output sampling (Hz)').fill('500');await label('Low-pass (Hz)').fill('200');await label('Primary FEA node ID').fill('2010');
 await label('Select local fluid-volume STL').setInputFiles(join(scratch,'open.stl'));await page.locator('[data-external-stl-error]').waitFor();await btn('Export external job ZIP').click();await page.locator('[data-external-job-error]').waitFor();
 await label('Select local fluid-volume STL').setInputFiles(join(scratch,'multi.stl'));await page.locator('[data-external-stl-ready]').waitFor();
 await page.getByRole('checkbox',{name:/I confirm the selected STL/}).check();await label('Interior fluid point XYZ (m)').fill('100,100,100');await btn('Export external job ZIP').click();await page.locator('[data-external-job-error]').filter({hasText:'outside'}).waitFor();
 await label('Interior fluid point XYZ (m)').fill('-.08,0,0');await label('Cells per diameter').fill('8');await label('Prism layers').fill('0');await page.getByRole('checkbox',{name:/Include pipe \(wall_1\)/}).check();await label('wall_1 FEA node ID').fill('2020');await label('wall_1 force centre XYZ (m)').fill('0,0,0');
 await exportJob('stl-ascii-native-prepare',false);jobs.push(await exportJob('stl-ascii'));await page.screenshot({path:join(out,'local-stl.png'),fullPage:true});
 await label('Select local fluid-volume STL').setInputFiles(join(scratch,'binary.stl'));await page.locator('[data-external-stl-ready]').filter({hasText:'Closed outward-oriented surface'}).waitFor();
 await page.getByRole('checkbox',{name:/I confirm the selected STL/}).check();await label('Interior fluid point XYZ (m)').fill('.18,0,0');await label('Inlet plane point XYZ (m)').fill('0,0,0');await label('Inlet outward normal XYZ').fill('-1,0,0');await label('Outlet plane point XYZ (m)').fill('.36,0,0');await label('Outlet outward normal XYZ').fill('1,0,0');await label('Cells per diameter').fill('8');await label('Prism layers').fill('0');
 await exportJob('stl-binary-native-prepare',false);jobs.push(await exportJob('stl-binary'));
 await btn('Open external result import').click();await label('Import external result ZIP').waitFor();
 // Last generated expected job is binary STL; reject another valid job.
 await label('Import external result ZIP').setInputFiles(join(fit.dest,'results.zip'));await page.locator('[data-external-result-error]').filter({hasText:'does not match'}).waitFor();
 // Cold reload: original job must be selected before result, no trusted auto-import.
 await page.reload();await btn('Results & exports').click();await label('Import external result ZIP').waitFor();assert.ok(await label('Import external result ZIP').isDisabled());
 for(const job of jobs){
  await label('Select original external job ZIP').setInputFiles(job.path);await page.locator('[data-external-expected]').filter({hasText:job.runner.jobId}).waitFor();
  await label('Import external result ZIP').setInputFiles(join(job.dest,'results.zip'));await page.locator('[data-external-imported]').filter({hasText:'Synthetic regression'}).waitFor();assert.match(await page.locator('[data-external-imported]').textContent(),/Engineering qualified: No/);
  if(job.name==='fit-synthetic'){await download('Download caesar_time_history.csv',join(out,'fit-imported-loads.csv'));await page.screenshot({path:join(out,'imported-fit.png'),fullPage:true});}
 }
 await label('Select original external job ZIP').setInputFiles(fit.path);await page.locator('[data-external-expected]').filter({hasText:fit.runner.jobId}).waitFor();
 for(const [f,err] of [['tampered.zip','hash mismatch'],['wrong-kind.zip','does not match'],['unsafe.zip','unsafe']]){
  await label('Import external result ZIP').setInputFiles(join(fit.dest,f));await page.locator('[data-external-result-error]').filter({hasText:err}).waitFor();assert.equal(await page.locator('[data-external-imported]').count(),0);
 }
 // Deliberate same-length cache tampering of the kit: runtime guard fails closed.
 await btn('Prepare external native job').click();await chooseBenchmark('FIT-coarse');const tampered=await page.evaluate(async()=>{for(const k of await caches.keys()){if(!k.startsWith('cfdei:precache:'))continue;const c=await caches.open(k);for(const q of await c.keys()){if(!q.url.endsWith('/assets/cfdei-native-kit/kit.json'))continue;const res=await c.match(q),bytes=new Uint8Array(await res.arrayBuffer());bytes[bytes.length-1]^=1;await c.put(q,new Response(bytes,{headers:{'Content-Type':'application/json'}}));return true;}}return false;});assert.ok(tampered);
 await btn('Export external job ZIP').click();await page.locator('[data-external-job-error]').filter({hasText:/hash mismatch|unavailable/}).waitFor();
 assert.deepEqual(errors,[]);assert.deepEqual(api,[]);assert.deepEqual(external,[]);
 const report={desktop:'1440x900',offline:true,jobExports:proof.length,deckParity:proof.every(p=>p.byteIdenticalDeck),extraFilesRejected:proof.every(p=>p.extraFileRejected),deckFiles:proof.reduce((n,p)=>n+p.deckFiles,0),sourceFiles:proof[0].sourceFiles,syntheticResultImports:jobs.length,nativeRuns:0,nativePrepareOnly:proof.filter(p=>!p.synthetic).length,apiRequests:api.length,externalRequests:external.length,pageErrors:errors.length,wrongJobRejected:true,wrongKindRejected:true,payloadTamperRejected:true,unsafePathRejected:true,kitTamperRejected:true,invalidStlRejected:true,invalidInteriorRejected:true,nyquistRejected:true,proof};
 await writeFile(join(out,'native-bundle-browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await ctx.close();await browser.close();await rm(scratch,{recursive:true,force:true});}
