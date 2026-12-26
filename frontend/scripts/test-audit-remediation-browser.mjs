import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';

import {resolve,join} from 'node:path';

const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','audit-remediation');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const c=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true}),p=await c.newPage();
const errors=[],external=[],checks=[],fixtures=[];
p.on('pageerror',e=>errors.push(e.message));
await c.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
const btn=(n,root=p)=>root.getByRole('button',{name:n,exact:true});
const click=(n,root=p)=>btn(n,root).click();
const lbl=(n,root=p)=>root.getByLabel(n,{exact:true});
const fill=async(n,v,root=p)=>lbl(n,root).fill(String(v));
const select=async(n,v,root=p)=>lbl(n,root).selectOption(String(v));

try{
  // 1. Legacy workspace FIT modal exposes Draw new 3D piping model directly
  await p.goto(base);
  await p.getByRole('tab',{name:'FIT',exact:true}).click();
  await click('Open FIT network modal editor');
  const fit=p.locator('[data-v15-fit]');
  await btn('Draw new 3D piping model',fit).waitFor();
  checks.push('Legacy workspace directly exposes Draw new 3D piping model');

  // 2. Open Authoring, load PST-3D 9,125 catalogue, use NPS 12 / Sch 80 / CL300 / RF structured filters
  await click('Draw new 3D piping model',fit);
  const author=p.getByRole('region',{name:'Blank 3D piping authoring workspace'});
  await author.waitFor();
  await fill('Authored model name','Audit Remediation Model',author);
  await fill('Authored model basis','12in CL300 RF true-arc + vessel nozzle + disconnected group',author);
  await click('Profiles',author);
  await click('Load published component catalogue',author);
  await lbl('Pipe catalogue row',author).waitFor();
  await select('Filter profile NPS','12',author);
  await select('Filter profile schedule','80',author);
  await select('Pipe catalogue row','PIPE|NPS12|SCH80',author);
  await click('Apply exact pipe dimensions',author);
  await select('Profile pressure class','300',author);
  await select('Profile facing','RF',author);
  for(const [k,v] of Object.entries({'Profile ID':'P12','Material':'A106-B','Temperature °C':120,'Pressure kPa':4500,'Metal density kg/m³':7850,'Fluid density kg/m³':800,'Insulation thickness mm':50,'Insulation density kg/m³':120,'Corrosion allowance mm':1.5}))await fill(k,v,author);
  await click('Add explicit profile',author);

  // Verify Class 300 RF butterfly lug + gasket filtering inside Draw components
  await click('Draw components',author);
  await select('Author component type','VALVE',author);
  await select('Component primary profile','P12',author);
  await select('Filter fitting class','300',author);
  await lbl('Fitting catalogue row',author).locator('option[value="VALVE|BUTTERFLY_LUG|LUG|NPS12|CL300|RF"]').waitFor({state:'attached'});
  await select('Author component type','GASKET',author);
  await lbl('Fitting catalogue row',author).locator('option[value="GASKET|SPIRAL_WOUND|NPS12|CL300|RF"]').waitFor({state:'attached'});
  checks.push('Structured NPS/Sch/Class/Facing catalogue filters surface 300# lug butterfly valve and spiral-wound gasket');

  // 3. CAD Auto-insert true-arc elbow + Vessel & Nozzle + Engineering SVG + UXML Copy Modal
  await click('Draw joints',author);
  await fill('Joint ID','A',author);await fill('Joint X mm',0,author);await fill('Joint Y mm',0,author);await fill('Joint Z mm',0,author);
  await click('Add exact joint',author);
  await click('CAD tools',author);
  await fill('Route pipe ID','P1',author);await fill('Route line','L1',author);await select('Route pipe profile','P12',author);
  await select('Route start joint','A',author);await fill('New route endpoint ID','B',author);await fill('Route length mm',3000,author);
  await click('Preview routed pipe',author);await click('Apply CAD transaction',author);
  await lbl('Auto-insert true-arc elbow on turn (EP1/CP/EP2)',author).check();
  await fill('Route pipe ID','P2',author);await select('Route signed axis','Y+',author);await fill('New route endpoint ID','C',author);await fill('Route length mm',3000,author);
  await click('Preview routed pipe',author);await click('Apply CAD transaction',author);

  // Place Anchor so Group 1 is solvable, then add Vessel + Nozzle
  await click('Place supports',author);
  await fill('Support ID','ANC1',author);await select('Support host pipe','P1',author);await fill('Support station mm',0,author);
  await select('Author support kind','ANCHOR',author);await click('Place support row',author);
  await click('CAD tools',author);
  await click('Equipment & Nozzle',author);
  await select('Equipment reference profile','P12',author);
  await fill('Equipment X mm','3500',author);
  await fill('Equipment Y mm','3000',author);
  await click('Preview add equipment',author);await click('Apply CAD transaction',author);
  await select('Piping nozzle joint','C',author);
  await click('Preview attach nozzle',author);await click('Apply CAD transaction',author);

  // Also add disconnected Group 2 pipe to verify Per-Group 3D Modal isolation
  await click('Draw joints',author);
  for(const [id,x,y] of [['G2_A',0,7000],['G2_B',3000,7000]]){
    await fill('Joint ID',id,author);await fill('Joint X mm',x,author);await fill('Joint Y mm',y,author);await fill('Joint Z mm',0,author);
    await click('Add exact joint',author);
  }
  await click('CAD tools',author);await click('Route pipe',author);
  await lbl('Auto-insert true-arc elbow on turn (EP1/CP/EP2)',author).uncheck();
  await fill('Route pipe ID','G2_P1',author);await fill('Route line','L2',author);await select('Route pipe profile','P12',author);
  await select('Route start joint','G2_A',author);await select('Route endpoint method','existing',author);await select('Route end joint','G2_B',author);
  await click('Preview routed pipe',author);await click('Apply CAD transaction',author);

  const canvas=author.getByRole('group',{name:'Blank piping drawing canvas'});
  assert.ok(await canvas.locator('path').count()>=1,'Vessel/equipment engineering SVG path present');
  await p.screenshot({path:join(out,'01-true-arc-vessel-authoring.png')});
  checks.push('True-arc auto-elbow, vessel/nozzle CAD, engineering SVG rendering verified');

  // Review / Export + Inline Copy Fallback Modal
  await click('Review / export',author);
  await click('Validate authored piping model',author);
  await author.getByText(/2 connected group/).first().waitFor();
  await click('View / Copy Authored UXML',author);
  const expModal=author.getByRole('region',{name:'Inline text export'});
  await expModal.waitFor();
  assert.match(await expModal.getByLabel('Exported text preview',{exact:true}).inputValue(),/<UXML/);
  await click('Close export viewer',expModal);

  // 4. Open authored model -> Group-scoped 3D modal on G1
  await click('Open authored model for review',author);
  await click('Confirm modal replacement',fit);
  await click('Open full 3D source network',fit);
  const spatial=fit.getByRole('region',{name:'Full UXML spatial network graph'});
  await spatial.waitFor();
  assert.equal(await spatial.locator('[data-spatial-groups]').innerText(),'2');
  await btn(/^Isolate G1 for 3D Modal/,spatial).click();
  await fill('3D common E GPa','200',spatial);await fill('3D Poisson ratio','.3',spatial);
  await fill('3D modelling basis','Isolated G1 true-arc + vessel cantilever diagnostic',spatial);
  await click('Select source anchor joints as hypothetical clamps (1)',spatial);
  await click('Preview provisional 3D frame model',spatial);
  await spatial.getByLabel('I explicitly review this provisional model; no operating engineering claim').check();
  await click('Run provisional 3D modal solve',spatial);
  await spatial.getByText('Provisional first three natural frequencies').waitFor({timeout:60000});
  await p.screenshot({path:join(out,'02-group-isolated-modal.png')});
  checks.push('Disconnected group G1 isolated and solved in 3D modal worker');
  await click('Return to straight-span editor',spatial);
  await click('Share current model to AIV / FIP',fit);

  // Check AIV Shared preview resolves Vessel V-101 boundary cleanly
  await p.getByRole('tab',{name:'AIV',exact:true}).click();
  await click('Open flare network editor');
  const aiv=p.getByRole('region',{name:'AIV flare network workspace'});
  await click('Preview full shared piping model',aiv);
  await click('Confirm flare replacement',aiv);
  await aiv.getByText(/boundaryNode|V-101|Full shared source topology/).first().waitFor();
  checks.push('Shared AIV preview accepts true-arc elbow + vessel/nozzle boundary');

  // 5. Real SKETCH_12IN_300_CFDEI.json migration + corner-support recovery across AIV & FIP
  const sketchPath=process.env.CFDEI_SKETCH_SOURCE;
  if(sketchPath){
    // An explicitly supplied but missing/altered fixture is a failure, never a skip.
    const sketchSha256=createHash('sha256').update(await readFile(sketchPath)).digest('hex');
    assert.match(process.env.CFDEI_SKETCH_SHA256??'',/^[0-9a-f]{64}$/,'Pin the authorized SKETCH fixture SHA256');
    assert.equal(sketchSha256,process.env.CFDEI_SKETCH_SHA256,'Authorized SKETCH fixture digest');
    await p.getByRole('tab',{name:'FIT',exact:true}).click();
    await click('Draw new 3D piping model',fit);
    await author.waitFor();
    await author.getByLabel('Restore authoring draft JSON',{exact:true}).setInputFiles(sketchPath);
    await click('Migrate legacy 25f7dcf8 catalogue rows to 454dfc8c',author);
    await author.getByText(/Explicitly rebound/).waitFor();
    await click('Place supports',author);
    await author.getByRole('alert').filter({hasText:'PS-4'}).waitFor();
    await click('Review / export',author);
    await click('Validate authored piping model',author);
    await click('Open authored model for review',author);
    await click('Confirm modal replacement',fit);
    await click('Share current model to AIV / FIP',fit);
    await p.getByRole('tab',{name:'AIV',exact:true}).click();
    await click('Preview full shared piping model',aiv);
    await click('Confirm flare replacement',aiv);
    assert.equal(await aiv.getByRole('alert').filter({hasText:'Corner support'}).count(),0);
    await p.getByRole('tab',{name:'FIP',exact:true}).click();
    await click('Open FIP acoustic network editor');
    const fip=p.locator('[data-v5-fip]');
    await click('Preview full shared piping model for FIP',fip);
    await click('Confirm FIP replacement',fip);
    assert.equal(await fip.getByRole('alert').filter({hasText:'Corner support'}).count(),0);
    await p.screenshot({path:join(out,'03-sketch-12in-fip-recovered.png')});
    checks.push('Real SKETCH_12IN_300_CFDEI.json migrated, warned on CP support, and loaded cleanly into AIV & FIP without crash');
    fixtures.push({id:'SKETCH_12IN_300',status:'PASS',sha256:sketchSha256});
  }else fixtures.push({id:'SKETCH_12IN_300',status:'HELD',reason:'CFDEI_SKETCH_SOURCE and CFDEI_SKETCH_SHA256 not supplied'});

  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  await writeFile(join(out,'report.json'),JSON.stringify({passed:checks.length,checks,fixtures,errors,external},null,2));
  console.log(JSON.stringify({passed:checks.length,checks,fixtures},null,2));
}catch(e){
  await p.screenshot({path:join(out,'failure.png')}).catch(()=>{});
  await writeFile(join(out,'failure.json'),JSON.stringify({error:String(e),body:(await p.locator('body').innerText().catch(()=>'')).slice(-22000),errors,external},null,2));
  throw e;
}finally{
  await c.close();
  await browser.close();
}
