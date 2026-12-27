// Real CAD actions, explicit synthetic fixture inputs, actual downloaded JSON/UXML.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {blankAuthorDraft} from '../src/engineering/uxml/pipingAuthoring.ts';
import {directProfile,directRoute,directReplaceComponent,directSupport,emptyDirectDefaults} from '../src/engineering/uxml/directAuthoring.ts';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:8845/CFDEI/',out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','tk01-tk03-'+(process.env.CFDEI_BROWSER??'chromium'));await mkdir(out,{recursive:true});
const engine=process.env.CFDEI_BROWSER??'chromium';
const pw=await import('playwright'),launcher=pw[engine];assert.ok(launcher,'Unknown browser');
const browser=await launcher.launch(engine==='chromium'?{executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}:{}),ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'}),p=await ctx.newPage(),errors=[],external=[],checks=[];
p.setDefaultTimeout(60000);p.on('pageerror',e=>errors.push(e.message));await ctx.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin&&u.pathname.startsWith('/CFDEI/')&&!u.pathname.includes('/api/')?r.continue():(external.push(u.pathname),r.abort())});
const defs={...emptyDirectDefaults(),line:'MODEL-A',profileId:'P1',rating:'300',facing:'RF',elbowRadius:'150'};
function model(name,od,wall,bore,line){
 let d={...blankAuthorDraft(),name,basis:'Explicit synthetic scope '+name};
 d=directProfile(d,{nps:od===114.3?'4':'6',schedule:'STD',od,wall,bore,rating:od===114.3?'300':'150',facing:'RF',description:'Exact synthetic profile '+od}).draft;
 d=directProfile(d,{nps:'4',schedule:'XS',od,wall:8.56,bore,rating:'300',facing:'RF',description:'Second exact synthetic profile'}).draft;
 d=directRoute(d,{...defs,line,profileId:'P1'},[{x:0,y:0,z:0},{x:2000,y:0,z:0}]);
 return d;
}
const d=directReplaceComponent(model('TK Project A',114.3,6.02,100,'MODEL-A'),'E1',{dryMassKg:20}),other=model('TK Project B',168.3,7.11,150,'MODEL-B'),withSupport=directSupport(d,'E1',500,'REST').draft;
const two=directRoute(d,defs,[{x:0,y:1000,z:0},{x:2000,y:1000,z:0}]),corner=directRoute(d,defs,[{...d.nodes[1],nodeId:d.nodes[1].id},{x:2000,y:1000,z:0}]);
const fit=p.locator('[data-v15-fit]'),a=fit.getByRole('region',{name:'Blank 3D piping authoring workspace'}),button=(name,r=a)=>r.getByRole('button',{name,exact:true}),click=(name,r=a)=>button(name,r).click(),label=n=>a.getByLabel(n,{exact:true}),mark=name=>{checks.push(name);console.log('PASS '+name)};
async function openDock(name){if((await button(name).getAttribute('aria-pressed'))!=='true')await click(name)}
async function restore(q){await label('Restore authoring draft JSON').setInputFiles({name:q.name+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(q))});await a.getByText('Reopened independent authoring draft (no solver result)',{exact:true}).waitFor();await openDock('Master table');if(q.components.length)await button('Master row E1').waitFor();}
async function download(name){const [f]=await Promise.all([p.waitForEvent('download',{timeout:30000}),click(name)]);return readFile(await f.path())}
async function save(name){const raw=await download('Save authoring draft JSON');if(name)await writeFile(join(out,name+'.json'),raw);return JSON.parse(raw)}
const length=q=>{const c=q.components.find(c=>c.id==='E1'),n=q.nodes.find(n=>n.id===c.from),m=q.nodes.find(n=>n.id===c.to);return Math.hypot(n.x-m.x,n.y-m.y,n.z-m.z)};
const mass=q=>q.components.find(c=>c.id==='E1').dryMassKg;
async function selectPipe(){await click('Select');await click('Master row E1')}
async function pipeInspector(){await openDock('Project setup');await a.getByRole('tab',{name:'Pipe',exact:true}).click()}
async function prefs(){return {line:await label('Active line name').inputValue(),profile:await label('Direct active profile').inputValue(),rating:await label('Project rating').inputValue()}}
async function setPrefs(line,rating){await pipeInspector();await label('Active line name').fill(line);await label('Direct active profile').selectOption('P1');await label('Project rating').fill(rating);await label('Project facing').fill('RF')}
async function expectPrefs(expected){await pipeInspector();assert.deepEqual(await prefs(),expected)}
async function openPreferences(){const details=a.getByText('Project preferences',{exact:true}).locator('..');if(!await details.evaluate(e=>e.open))await a.getByText('Project preferences',{exact:true}).click()}
try{
 await p.goto(base);await click('Desktop model workspace',p);await p.getByRole('tab',{name:'FIT',exact:true}).click();await click('Open FIT network modal editor',p);await click('Draw new 3D piping model',fit);await click('Direct model');await restore(d);await selectPipe();
 const original=await save('before-edit');let field=label('Master selected pipe length mm');
 await field.fill('3500');await field.press('Escape');assert.equal(await field.inputValue(),'2000');assert.deepEqual(await save('cancel-master'),original);mark('TK01 master Escape preserves exact draft, mass and revision');
 await pipeInspector();field=label('Inspector selected pipe length mm');await field.fill('3300');await field.press('Escape');assert.equal(await field.inputValue(),'2000');assert.deepEqual(await save('cancel-inspector'),original);mark('TK01 inspector Escape preserves exact draft');
 await field.fill('4000');await field.press('Enter');let resized=await save('resized');assert.equal(length(resized),4000);assert.equal(mass(resized),null);await a.getByText(/Explicit dry mass cleared for E1/).waitFor();mark('TK01 Enter applies length once and marks previous mass unknown');
 await click('Review / export');await click('Validate geometry-only export');let xml=await download('Export newly authored UXML');await writeFile(join(out,'resized.uxml'),xml);assert.ok(!xml.toString().includes('&quot;DRY-MASS-KG&quot;'));assert.ok(!xml.toString().includes('&quot;WEIGHT&quot;'));mark('TK01 actual resized geometry export omits old active mass');
 await click('Direct model');await click('Undo authoring');assert.equal(mass(await save('undo-resize')),20);await click('Redo authoring');assert.equal(mass(await save('redo-resize')),null);mark('TK01 length undo/redo preserves before/after mass');
 await restore(d);await selectPipe();await pipeInspector();await setPrefs('MODEL-A','300');await label('Direct active profile').selectOption('P2');await click('Review filtered pipe assignment');await click('Apply reviewed pipe assignment');let grouped=await save('group-profile');assert.equal(grouped.components[0].profileId,'P2');assert.equal(mass(grouped),null);mark('TK01 actual group wall assignment invalidates explicit mass');
 await restore(withSupport);await click('Select');await click('Master row S1');await openDock('Project setup');await a.getByRole('tab',{name:'Support',exact:true}).click();const station=label('Inspector support station mm'),stationBefore=await save();await station.fill('750');await station.press('Escape');assert.deepEqual(await save('cancel-support'),stationBefore);await station.fill('750');await station.press('Enter');assert.equal((await save('support-commit')).supports[0].stationMm,750);mark('TK01 support station Escape cancels, Enter commits');

 // Project A save, B new scope, undo/redo, warm A restore, same-ID collision and explicit missing-profile restore.
 await restore(d);await setPrefs('MODEL-A','300');await openPreferences();await click('Save project defaults');
 await restore(other);await expectPrefs({line:'',profile:'',rating:''});mark('TK02 different project cannot inherit same-ID profile or old line/rating');
 await setPrefs('MODEL-B','150');await openPreferences();await click('Save project defaults');
 await click('Undo authoring');await expectPrefs({line:'MODEL-A',profile:'P1',rating:'300'});assert.equal(await label('Authored model name').inputValue(),d.name);
 await click('Redo authoring');await expectPrefs({line:'MODEL-B',profile:'P1',rating:'150'});assert.equal(await label('Authored model name').inputValue(),other.name);mark('TK02 cross-project undo and redo restore the exact associated defaults');
 await restore(d);await expectPrefs({line:'MODEL-A',profile:'P1',rating:'300'});mark('TK02 warm same-project exact profile auto-prefill');
 const collision={...other,name:d.name,basis:d.basis};await restore(collision);await expectPrefs({line:'',profile:'',rating:''});await openPreferences();await click('Use saved project defaults');await a.getByRole('alert').filter({hasText:/different physical\/source profile/}).waitFor();assert.deepEqual(await prefs(),{line:'',profile:'',rating:''});mark('TK02 same project-key profile collision refuses explicit and automatic old binding');
 const blank={...blankAuthorDraft(),name:d.name,basis:d.basis};await restore(blank);await expectPrefs({line:'',profile:'',rating:''});await openPreferences();await click('Use saved project defaults');await expectPrefs({line:'MODEL-A',profile:'P1',rating:'300'});let restored=await save('explicit-profile');assert.equal(restored.profiles[0].odMm,114.3);mark('TK02 missing known geometry profile added only after explicit preference restore');

 await restore(d);await selectPipe();await pipeInspector();const beforeDelete=await save('before-delete');await click('Delete');assert.equal(await button('Master row E1').count(),0);let empty=await save('empty-draft');assert.equal(empty.components.length,0);assert.equal(empty.nodes.length,0);await click('Undo authoring');assert.deepEqual(await save('undo-delete'),beforeDelete);await click('Redo authoring');assert.equal((await save('redo-delete')).components.length,0);mark('TK03 sole pipe Delete reaches empty editable draft and undo/redo exact');
 await restore(two);await selectPipe();await pipeInspector();await click('Delete');let one=await save('one-pipe');assert.deepEqual(one.components.map(c=>c.id),['E2']);assert.equal(one.nodes.length,2);mark('TK03 independent pipe Delete preserves unrelated component and joints');
 await restore(withSupport);await selectPipe();await pipeInspector();const protectedDraft=await save();await click('Delete');await a.getByRole('alert').filter({hasText:/Remove hosted restraints/}).waitFor();assert.deepEqual(await save('protected-unmodified'),protectedDraft);mark('TK03 supported pipe refuses atomically with actionable warning');
 await restore(corner);await selectPipe();await pipeInspector();const cornerBefore=await save();await click('Delete');await button('Confirm pipe and reviewed corners deletion').waitFor();await click('Cancel deletion');assert.deepEqual(await save('cancel-corner-deletion'),cornerBefore);await click('Delete');await click('Confirm pipe and reviewed corners deletion');const cornerAfter=await save('confirmed-corner-deletion');assert.equal(cornerAfter.components.length,1);assert.equal(cornerAfter.components[0].kind,'PIPE');assert.equal(cornerAfter.nodes.length,2);await click('Undo authoring');assert.deepEqual(await save('undo-corner-deletion'),cornerBefore);mark('TK03 corner-dependent deletion requires explicit reviewed confirmation, cancel inert, undo exact');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);await p.screenshot({path:join(out,'qualified.png')});const receipt={engine,passed:checks.length,checks,errors,external};await writeFile(join(out,'report.json'),JSON.stringify(receipt,null,2));console.log(JSON.stringify(receipt));
}catch(e){await p.screenshot({path:join(out,'failure.png')}).catch(()=>{});await writeFile(join(out,'failure.json'),JSON.stringify({checks,error:String(e),errors,external},null,2));throw e}
finally{await browser.close()}
