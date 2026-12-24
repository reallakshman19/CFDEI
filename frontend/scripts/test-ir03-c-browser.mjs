import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {chromium} from 'playwright';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence/ir03-c';await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}),context=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'}),p=await context.newPage(),errors=[],records=[];
p.on('pageerror',e=>errors.push(e.message));try{
 await p.goto(base);await p.getByRole('button',{name:'Open FIT network modal editor',exact:true}).click();
 const root=p.locator('[data-v15-fit]'),quick=root.locator('[data-cv03-quick]'),btn=n=>root.getByRole('button',{name:n,exact:true}),lbl=n=>root.getByLabel(n,{exact:true});
 await quick.locator('summary').click();
 for(const [k,v] of Object.entries({'Quick FIT case name':'IR03 physical projection','Quick FIT segment lengths m (comma separated)':'6,6','Quick FIT pipe OD m':'.1683','Quick FIT wall m':'.00711','Quick FIT Young modulus Pa':'200000000000','Quick FIT metal density kg/m³':'7850','Quick FIT fluid density kg/m³':'1000','Quick FIT source / assumptions basis':'Independent controlled example'})){
  if(k.includes('fluid density'))await quick.getByLabel('Quick FIT mass basis',{exact:true}).selectOption('filled');
  await quick.getByLabel(k,{exact:true}).fill(v);
 }
 await quick.getByLabel('Accept explicit local X route Y transverse frame').check();
 for(let i=0;i<3;i++)await quick.getByLabel('Quick FIT node '+i+' restraint').selectOption('pin');
 await btn('Preview quick modal route').click();await btn('Use proposed modal route').click();await btn('Confirm modal replacement').click();
 const solve=async(label,expected)=>{await lbl('Review FIT network modal case').check();await btn('Run network modal locally').click();await root.locator('[data-v15-current=yes]').waitFor();const [d]=await Promise.all([p.waitForEvent('download'),btn('Export network modal receipt JSON').click()]);const r=JSON.parse(await readFile(await d.path(),'utf8'));assert.ok(Math.abs(r.result.solution.modeHz-expected)/expected<.01);await writeFile(join(out,label+'.json'),JSON.stringify(r,null,2));records.push({label,expected,actual:r.result.solution.modeHz,inputSha:r.inputSha256,projection:r.result.directionProjection});return r};
 const pinned=await solve('parallel-equivalent',9.752056293972);
 await root.getByText('Physical route measurement',{exact:true}).click();await lbl('Measure from node').selectOption('N0');await lbl('Measure to node').selectOption('N2');assert.match(await root.locator('[data-physical-measure=MEASURED]').textContent(),/12\.000000 m/);
 await lbl('Select graph object').selectOption('attachment:S1');await lbl('FIT restraint direction basis').selectOption('vector');
 for(const [k,v] of [['X','0'],['Y','0'],['Z','1']])await lbl('FIT restraint direction '+k).fill(v);
 await lbl('FIT network restraint engagement').check();await btn('Preview modal evidence').click();await btn('Apply modal evidence').click();assert.ok(await btn('Export network modal receipt JSON').isDisabled());
 const orthogonal=await solve('orthogonal-physical',2.438014073493);assert.equal(orthogonal.result.directionProjection.find(x=>x.id==='S1').effectiveStiffnessNPerM,0);assert.notEqual(orthogonal.inputSha256,pinned.inputSha256);
 await lbl('FIT restraint direction Y').fill('1');await lbl('FIT restraint direction Z').fill('0');await lbl('FIT network restraint engagement').check();await btn('Preview modal evidence').click();await btn('Apply modal evidence').click();
 const parallel=await solve('parallel-physical',9.752056293972);assert.equal(parallel.result.directionProjection.find(x=>x.id==='S1').effectiveCondition,'pin');
 await lbl('Select graph object').selectOption('node:N1');await btn("Cycle nearby drawing objects").click();assert.notEqual(await lbl("Select graph object").inputValue(),"node:N1");await root.getByLabel("Declutter nonselected labels").check();assert.ok(await root.locator("[data-v15-current=yes]").isVisible());await root.getByLabel("Declutter nonselected labels").uncheck();await lbl("Select graph object").selectOption("node:N1");await lbl('Drawing Y').fill('300');await btn('Preview drawing position').click();await btn('Apply graph edit').click();assert.match(await root.locator('[data-physical-measure=MEASURED]').textContent(),/12\.000000 m/);assert.ok(await root.locator('[data-v15-current=yes]').isVisible());
 await p.screenshot({path:join(out,'vector-measure.png'),fullPage:true});assert.deepEqual(errors,[]);await writeFile(join(out,'summary.json'),JSON.stringify({records,measurementAfterLayout:'12 m',noPageErrors:true},null,2));
}finally{await browser.close();}
