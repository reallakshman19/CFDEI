// Actual static UI regression. Synthetic branch and pipe records are explicit test
// controls, not plant qualification. Baseline mode witnesses both original defects.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join,resolve} from 'node:path';
import {normalizeGraph} from '../src/engineering/uxml/model.ts';
import {writeEditedUxml} from '../src/engineering/uxml/write.ts';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/', engine=process.env.CFDEI_BROWSER??'chromium', baseline=process.env.CFDEI_R01_BASELINE==='1';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence', 'tk-r01-'+engine+(baseline?'-baseline':''));
await mkdir(out,{recursive:true});
const browser=await ({chromium,firefox,webkit}[engine]).launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{}),checks=[],errors=[],external=[],receipts=[];
let context,page;
const sha=b=>createHash('sha256').update(b).digest('hex');
async function start(){
 if(context)await context.close();
 context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true});
 page=await context.newPage();page.setDefaultTimeout(45000);
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.pathname),r.abort())});
 await page.goto(base);
}
const btn=(root,name)=>root.getByRole('button',{name,exact:true});
const click=(root,name)=>btn(root,name).click();
async function download(root,name){const [f]=await Promise.all([page.waitForEvent('download'),click(root,name)]);return readFile(await f.path())}
const mark=s=>{checks.push(s);console.log('PASS '+s)};
const template=JSON.parse(await readFile(new URL('../tests/fixtures/uxml/synthetic-straight.json',import.meta.url),'utf8'));
function pipeSource(attrs,derived={},unit='KG'){
 const raw=structuredClone(template);raw.units.weight=unit;Object.assign(raw.components[0].rawAttributes,{'MATERIAL-DENSITY-KG-M3':7850,...attrs});
 Object.assign(raw.components[0].derived,derived);
 const d=normalizeGraph(raw,{fileName:'r01-synthetic.uxml',sha256:'a'.repeat(64),sizeBytes:1000,profile:'UXML-TOPOLOGY-FULL',unknownXml:[],assumptions:[],synthetic:true},'TK-R01');
 return Buffer.from(writeEditedUxml(d));
}
async function sourceCase(label,bytes,expected){
 await start();await click(page,'Desktop model workspace');await page.getByRole('tab',{name:'FIT',exact:true}).click();await click(page,'Open FIT network modal editor');
 const fit=page.locator('[data-v15-fit]'),scope=fit.getByText('Modal scope, files and example',{exact:true});
 if(!await scope.locator('..').evaluate(e=>e.open))await scope.click();
 await fit.getByLabel('Import UXML directly to FIT network',{exact:true}).setInputFiles({name:label+'.uxml',mimeType:'application/xml',buffer:bytes});
 await click(fit,'Confirm modal replacement');await click(fit,'Open full 3D source network');
 const spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'});await spatial.locator('svg[data-spatial-canvas="true"]').waitFor();
 const before=await download(spatial,'Export working topology evidence');await click(spatial,'Source checks');
 const panel=spatial.getByRole('region',{name:'Imported source model checks'});await panel.waitFor();
 await panel.getByLabel('Source warning category',{exact:true}).selectOption('weight');
 await panel.getByLabel('Find source warning',{exact:true}).fill('P1');
 const txt=await panel.innerText();
 if(baseline)assert.doesNotMatch(txt,expected);else{assert.match(txt,expected);const locate=panel.getByRole('button',{name:'Locate source P1',exact:true}).first();await locate.click();await btn(spatial,'Center on selected').waitFor()}
 assert.deepEqual(await download(spatial,'Export working topology evidence'),before);
 assert.deepEqual(await download(spatial,'Download original UXML'),bytes);
 receipts.push({kind:'source',label,sourceSha256:sha(bytes),topologySha256:sha(before),warningText:txt,baseline});
 await page.screenshot({path:join(out,label+'.png')});mark(label+' source warning '+(baseline?'missing on original build':'visible, locatable and bytes unchanged'));
}
try{
 await start();await page.getByRole('tab',{name:'FIP',exact:true}).click();await click(page,'Open FIP acoustic network editor');
 const f=page.locator('[data-v5-fip]'),fw=f.locator('[data-network-input-checks="FIP"]'),elig=f.locator('[data-v5-eligibility]'),fl=n=>f.getByLabel(n,{exact:true});
 await click(f,'Load simple branch fixture');await click(f,'Confirm FIP replacement');
 const warning=fw.locator('[data-warning-code="FIP_FLOW_REGIME"]'),run=btn(f,'Run FIP network locally'),receiptButton=btn(f,'Export FIP receipt JSON');
 const checkCase=async({basis,input,u,valid,doRun=false})=>{
  await fl('FIP flowBasis').selectOption(basis);
  await fl(basis==='velocity'?'FIP mass':'FIP velocity').fill('');
  await fl(basis==='velocity'?'FIP velocity':'FIP mass').fill(String(input));
  // Advisory must track current committed entered inputs even before explicit case review.
  const initialWarning=await warning.count();
  if(!baseline){assert.equal(initialWarning,valid?0:1);if(!valid)assert.match(await warning.innerText(),/at or above sound speed/i)}
  await fl('Review FIP case').check();
  if(valid){await elig.getByText(/Eligible bounded request/).waitFor();assert.ok(await run.isEnabled());assert.equal(await warning.count(),0)}
  else{await elig.getByText(/Velocity at\/above sound speed outside bounded EI scope/).waitFor();assert.ok(await run.isDisabled());assert.ok(await receiptButton.isDisabled());assert.equal(await f.locator('[data-v5-current="yes"]').count(),0);assert.equal(await warning.count(),baseline?0:1)}
  assert.ok(await btn(f,'Export FIP draft').isEnabled());
  const draft=JSON.parse(await download(f,'Export FIP draft'));assert.equal(draft.settings.flowBasis,basis);assert.equal(draft.settings[basis==='velocity'?'velocity':'mass'],String(input));assert.equal(draft.settings.reviewed,true);
  let request=null;
  if(doRun){await run.click();await f.locator('[data-v5-current="yes"]').waitFor();const raw=JSON.parse(await download(f,'Export FIP receipt JSON'));request=raw.request;assert.equal(request.values.velocity_m_s,u);assert.equal(request.values.sound_m_s,340);assert.equal(raw.engineeringQualified,false);assert.equal(raw.designAuthority,false)}
  receipts.push({kind:'FIP',basis,input,expectedU:u,sound:340,valid,warningBeforeReview:initialWarning,eligibility:await elig.innerText(),warningText:await fw.innerText(),request});
  await page.screenshot({path:join(out,basis+'-'+u+'.png')});mark(basis+' '+u+' m/s '+(valid?'request eligible':'authoritative refusal, advisory '+(baseline?'missing':'present'))+'; editable draft');
 };
 if(baseline){await checkCase({basis:'velocity',input:340,u:340,valid:false});await sourceCase('source-zero',pipeSource({'DRY-MASS-KG':0}),/explicitly states zero dry mass/i)}
 else{
  await checkCase({basis:'velocity',input:339,u:339,valid:true,doRun:true});
  await checkCase({basis:'velocity',input:340,u:340,valid:false});
  await checkCase({basis:'velocity',input:341,u:341,valid:false});
  // Fixture supplies ID=sqrt(0.01*4/pi); use the exact selected reach and
  // independent mass-flow relation, not an unrelated edge or a default density.
  const id=Math.sqrt(.01*4/Math.PI),denom=1.2*Math.PI*id*id/4;
  // Match the canonical evaluation grouping to preserve equality at the threshold.
  const k=1.2*(Math.PI*id*id/4);assert.ok(Math.abs(denom-k)<1e-15);
  for(const u of [339,340,341]){const input=k*u,expected=input/k;assert.ok(Math.abs(expected-u)<1e-10);if(u===340)assert.equal(expected,340);await checkCase({basis:'mass',input,u:expected,valid:u<340,doRun:u<340})}
  await sourceCase('source-zero',pipeSource({'DRY-MASS-KG':0}),/explicitly states zero dry mass/i);
  await sourceCase('source-negative',pipeSource({'DRY-MASS-KG':-2}),/non-finite or negative declared dry mass/i);
  await sourceCase('source-conflict',pipeSource({'DRY-MASS-KG':12},{engineeringAttributes:{'DRY-MASS-KG':13}}),/conflicting explicit DRY-MASS-KG/i);
  await sourceCase('source-unknown-weight',pipeSource({WEIGHT:15},{},'LB'),/without a confirmed KG unit/i);
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 await writeFile(join(out,'report.json'),JSON.stringify({engine,baseline,checks,receipts,errors,external},null,2));
 console.log(JSON.stringify({engine,baseline,passed:checks.length,checks,errors,external}));
}catch(e){await page?.screenshot({path:join(out,'failure.png')}).catch(()=>{});await writeFile(join(out,'failure.json'),JSON.stringify({checks,receipts,errors,external,error:String(e)},null,2));throw e}
finally{await context?.close();await browser.close()}
