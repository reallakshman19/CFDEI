import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {project,resultCsv} from '../src/engineering/project.ts';
import {profiles} from '../src/engineering/profiles.ts';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r19-tw');
await mkdir(out,{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}),ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true}),p=await ctx.newPage(),errors=[],external=[],checks=[];
p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.href),r.abort())});
const btn=n=>p.getByRole('button',{name:n,exact:true}),lbl=n=>p.getByLabel(n,{exact:true}),field=k=>p.locator('[data-field="'+k+'"]'),status=p.locator('[data-local-status]'),metric=k=>p.locator('[data-result="'+k+'"]');
const choose=async m=>{const tab=p.getByRole('tab',{name:'TW',exact:true});if(await tab.getAttribute('aria-selected')!=='true')await tab.click();await lbl('Local method').selectOption(m);await btn('Use editable example').click();};
const calculate=async expected=>{await btn('Calculate locally').click();await status.filter({hasText:expected}).waitFor({timeout:90000});};
const download=async(name,file)=>{const b=btn(name);await b.focus();await b.evaluate(e=>e.scrollIntoView({block:'center',behavior:'instant'}));await b.evaluate(e=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));const [d]=await Promise.all([p.waitForEvent('download'),b.press('Enter')]);const contents=await readFile(await d.path(),'utf8');await writeFile(join(out,file),contents);return contents;};
const json=async n=>JSON.parse(await download('Export JSON',n));
const apply=async values=>{for(const [k,v] of Object.entries(values)){const f=field(k);if(await f.count()){if(await f.evaluate(e=>e.tagName==='SELECT'))await f.selectOption(String(v));else await f.fill(String(v));}}};
const current=async(expected)=>{const actual=await json(expected);assert.equal(actual.assessment.engineering_qualified,false);return actual;};
try{
 await p.goto(base);await choose('TW');
 const inputs=JSON.parse(await readFile(new URL('../tests/fixtures/r19-r20/inputs.json',import.meta.url))),reference=JSON.parse(await readFile(new URL('../tests/fixtures/r19-r20/expected.json',import.meta.url)));
 assert.equal(await field('reviewed_tip_mass_kg').inputValue(),'');assert.equal(await field('reviewed_tip_rotary_kg_m2').inputValue(),'');
 await calculate('Calculated');const legacy=await current('legacy-no-opt-in.json');assert.equal(legacy.result.values.reviewed_beam_revision,undefined);checks.push('Legacy TW example remains opt-in with empty reviewed equipment inputs');
 for(const index of [3,4,5]){const x=inputs.r19.cases[index],ref=reference.r19.cases[index];await apply({geometry:x.profile==='stepped'?'stepped':'tapered',mounting:'springs',length_m:x.L,root_od_m:x.root_od,tip_od_m:x.tip_od,bore_m:x.bore,young_pa:x.E,solid_density:x.rho,reduced_length_m:x.reduced_length??'',root_translation_n_m:x.k_translation,root_rotation_nm_rad:x.k_rotation,sensor_mass_kg_m:x.distributed_sensor,added_mass_kg_m:x.distributed_added,reviewed_tip_mass_kg:x.tip_mass,reviewed_tip_rotary_kg_m2:x.tip_rotary,reviewed_uniform_load_n_m:x.uniform_load_n_m,reviewed_beam_basis:'Explicit independent synthetic source equipment and mounting review',tip_force_n:x.force_n,elements:16,tolerance:1e-7,iterations:200});
 await calculate('Calculated');const j=await current(x.id+'.json'),r=j.result.values,expected=ref.reference_levels.at(-1).frequency_hz[0];for(const [a,b] of [[r.fundamental_hz,expected],[r.tip_deflection_m,ref.exact_compliance.tip_deflection_m],[r.nominal_root_bending_pa,ref.exact_compliance.nominal_root_bending_pa]])assert.ok(Math.abs(a/b-1)<.005);
 assert.equal(r.reviewed_beam_revision,'R19-explicit-linear-EB-tip-equipment/1');assert.equal(r.lof,undefined);assert.match(r.engineering_disposition,/DIAGNOSTIC ONLY/);
 const csv=await download('Export CSV',x.id+'.csv');assert.equal(csv,resultCsv(j));assert.match(csv,/R19-explicit-linear-EB/);checks.push(x.id+' browser frequency, static, stress and exported authority');
 }
 await field('reviewed_tip_rotary_kg_m2').fill('-1');await calculate('Review input');const invalid=await current('negative-inertia.json');assert.equal(invalid.result,null);assert.equal(await metric('fundamental_hz').count(),0);checks.push('Adverse negative inertia refuses stale frequency');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);const report={passed:checks.length,checks,errors,external,engineeringQualified:false};await writeFile(join(out,'browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}catch(e){await writeFile(join(out,'failure.json'),JSON.stringify({error:String(e),body:(await p.locator('body').innerText()).slice(-18000),errors,external},null,2));throw e;}finally{await ctx.close();await browser.close();}
