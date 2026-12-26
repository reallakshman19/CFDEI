import {assertCalculatedParity} from './cross-engine-parity.mjs';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
import {testRows,testCsv} from './test-plant-batch-numerics.mjs';
import {batchHeaders,planBatch,parseCsv} from '../src/engineering/plantBatch.ts';
import {run} from '../src/engineering/runner.ts';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','plant-batch');await mkdir(out,{recursive:true});
const scratch=await mkdtemp(join(tmpdir(),'cfdei-r4-')),base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/';
const sha=b=>createHash('sha256').update(b).digest('hex');const xls=join(scratch,'plant.xlsx'),inline=join(scratch,'legacy.xlsx'),bomb=join(scratch,'oversize.xlsx');
await writeFile(join(scratch,'cases.json'),JSON.stringify({headers:batchHeaders,rows:testRows}));
// Generate actual conventional shared-string and inline-string XLSX files. A stale cached formula is deliberately present.
execFileSync('python',['-c',`import json,sys,datetime,zipfile,xlsxwriter,openpyxl
from pathlib import Path
p=Path(sys.argv[1]); d=json.loads((p/'cases.json').read_text()); cols=d['headers']; rows=d['rows']; wb=xlsxwriter.Workbook(str(p/'plant.xlsx')); wb.add_worksheet('README').write(0,0,'Choose Plant sheet'); ws=wb.add_worksheet('Plant'); ws.write_row(0,0,cols)
for i,r in enumerate(rows,1):
    for j,k in enumerate(cols):
        v=r.get(k)
        if v is not None: ws.write(i,j,v)
for i,kind in enumerate(['FORMULA','DATE'],len(rows)+1):
    r={**rows[0],'case_id':kind,'line_id':kind}
    for j,k in enumerate(cols):
        if r.get(k) is not None: ws.write(i,j,r[k])
    j=cols.index('density_kg_m3')
    if kind=='FORMULA': ws.write_formula(i,j,'=1000',None,1000)
    else: ws.write_datetime(i,j,datetime.datetime(2026,12,22),wb.add_format({'num_format':'yyyy-mm-dd'}))
wb.close(); w=openpyxl.Workbook(); s=w.active; s.title='Legacy';s.append(['Line_ID','Fluid_Type','Pipe_ID_mm','Wall_Thickness_mm','Span_Length_m','Density_kg_m3','Viscosity_Pa_s','Velocity_m_s','EOS']);s.append(['001','liquid',154.08,7.11,10,1000,.001,5,'srk']);w.save(p/'legacy.xlsx')
with zipfile.ZipFile(p/'oversize.xlsx','w',compression=zipfile.ZIP_DEFLATED) as z:z.writestr('xl/workbook.xml',b'0'*(17*1024*1024))
w=openpyxl.Workbook();s=w.active;s.title='Triage';s.append(cols)
for i in range(500):
 r={**rows[0],'case_id':'TRIAGE-'+str(i),'line_id':'LINE-'+str(i),'phase':'liquid','density_kg_m3':-5 if i%50==0 else 1000,'viscosity_pa_s':0.001,'mass_flow_kg_s':None,'flow_basis':'velocity','velocity_m_s':1+i*.02}
 s.append([r.get(k) for k in cols])
w.save(p/'triage500.xlsx')`,scratch]);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});
const button=(p,n)=>p.getByRole('button',{name:n,exact:true}),input=p=>p.getByLabel('Import plant CSV or XLSX',{exact:true});const requests=[],errors=[];
const record=(p)=>{p.on('pageerror',e=>errors.push(e.message));p.on('request',r=>{if(r.url().includes('/api/v1'))requests.push(r.url());});};
const openPanel=async p=>{await button(p,'Screening Register').click();const panel=p.getByRole('group',{name:'Local plant screening batch'});const details=p.locator('details[aria-label="Local plant screening batch"]');await details.waitFor();if(await details.getAttribute('open')===null)await details.locator(':scope > summary').click();await input(p).waitFor();};
const upload=async(p,name,b,type='text/csv')=>{await input(p).setInputFiles({name,mimeType:type,buffer:b});};
const ready=p=>p.locator('[data-plant-status]').filter({hasText:'Imported; review and run explicitly'}).waitFor();
const solve=async p=>{const start=performance.now();await button(p,'Run plant batch locally').click();await p.locator('[data-plant-status]').filter({hasText:'Batch complete'}).waitFor();return +(performance.now()-start).toFixed(1);};
const exportFile=async(p,label,name)=>{const pending=p.waitForEvent('download');await button(p,label).click();const bytes=await readFile(await(await pending).path());await writeFile(join(out,name),bytes);return bytes;};
const json=async(p,name)=>JSON.parse(await exportFile(p,'Export plant batch JSON',name));
const assertParity=(j,plan)=>{for(const c of plan.cases){const r=j.results.find(x=>x.case.id===c.id);assert.equal(r.status,['TRANS','CAV_FLASH'].includes(c.method)?'PARTIAL':'ASSESSED',c.id);assertCalculatedParity(r.result,run(c.method,r.case.inputs),c.id+' imported-input calculated parity');const expected=run(c.method,c.inputs);for(const [k,v] of Object.entries(expected.values)){if(typeof v==='number')assert.ok(Math.abs(r.result.values[k]-v)<=1e-10*Math.max(1,Math.abs(v)),c.id+' '+k);else assert.equal(r.result.values[k],v,c.id+' '+k);}assert.deepEqual(r.result.warnings,expected.warnings);assert.equal(r.case.propertySource,c.propertySource);}};
const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',acceptDownloads:true});
try{
 await ctx.addInitScript(origin=>localStorage.setItem('ei_api_base',origin+'/api/v1'),new URL(base).origin);const p=await ctx.newPage();record(p);await p.goto(base);await openPanel(p);
 // Template download and explicit import. No auto calculation or server calls.
 const template=await exportFile(p,'Download plant template CSV','plant-template.csv');assert.equal(parseCsv(template.toString()).length,8);
 await p.getByLabel('Plant template method',{exact:true}).selectOption('FIT');const single=await exportFile(p,'Download plant template CSV','fit-template.csv');assert.equal(parseCsv(single.toString()).length,2);assert.match(single.toString(),/EXAMPLE-FIT/);await p.getByLabel('Plant template method',{exact:true}).selectOption('ALL');
 const csv=Buffer.from(testCsv),source={filename:'seven.csv',format:'csv',sha256:sha(csv),bytes:csv.length};const plan=planBatch(source,parseCsv(testCsv));await upload(p,'seven.csv',csv);await ready(p);assert.match(await p.locator('[data-plant-summary]').textContent(),/PENDING: 7/);assert.match(await p.locator('[data-plant-source]').textContent(),new RegExp(source.sha256));await p.screenshot({path:join(out,'01-ready.png'),fullPage:true});
 const csvMs=await solve(p),j=await json(p,'seven-csv.json');assert.equal(j.source.sha256,source.sha256);assert.equal(j.summary.ASSESSED,5);assert.equal(j.summary.PARTIAL,2);assertParity(j,plan);const csvExport=await exportFile(p,'Export plant batch CSV','seven-csv-results.csv');assert.match(csvExport.toString(),/governing_lof/);await p.screenshot({path:join(out,'02-csv-results.png'),fullPage:true});
 // Open editable draft; results are not transferred and the source custody label is retained.
 await button(p,'Open plant case '+testRows[0].case_id).click();await p.getByLabel('Local method',{exact:true}).waitFor();assert.equal(await p.getByLabel('Local method',{exact:true}).inputValue(),'FIT');assert.equal(await p.locator('[data-result]').count(),0);await p.getByText(/Local plant batch seven.csv.*SHA256/).waitFor();await button(p,'Calculate locally').click();await p.locator('[data-local-status]').filter({hasText:'Calculated'}).waitFor();assert.ok(Math.abs(Number(await p.locator('[data-result="governing_lof"]').textContent())-.27668688083478665)<1e-7);await openPanel(p);assert.match(await p.locator('[data-plant-summary]').textContent(),/ASSESSED: 5/);
 const xb=await readFile(xls);await upload(p,'plant.xlsx',xb,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');const select=p.getByLabel('Plant workbook worksheet',{exact:true});await select.waitFor();assert.equal(await select.inputValue(),'');assert.equal(await button(p,'Run plant batch locally').count(),0);await select.selectOption('Plant');await ready(p);assert.equal(await p.locator('[data-plant-row-status="INVALID"]').count(),2);const xlsxMs=await solve(p),x=await json(p,'seven-xlsx.json');assert.equal(x.source.sheet,'Plant');assert.equal(x.source.sha256,sha(xb));assert.equal(x.summary.ASSESSED,5);assert.equal(x.summary.PARTIAL,2);assert.equal(x.summary.INVALID,2);assertParity(x,plan);assert.match(x.results.find(r=>r.case.id==='FORMULA').error,/Formula/);assert.match(x.results.find(r=>r.case.id==='DATE').error,/date/);await p.screenshot({path:join(out,'03-xlsx-results.png'),fullPage:true});
 // A malformed replacement must remove the prior results and block calculation/export.
 await upload(p,'oversize.xlsx',await readFile(bomb),'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');await p.locator('[data-plant-error]').filter({hasText:'expanded workbook'}).waitFor();assert.equal(await button(p,'Export plant batch JSON').count(),0);
 await upload(p,'bad.csv',Buffer.from('line_id,method,density_kg_m3,density kg m3\nX,FIT,1,2'));await p.locator('[data-plant-error]').filter({hasText:'duplicate normalized'}).waitFor();assert.equal(await button(p,'Run plant batch locally').count(),0);
 const traditional=await readFile(inline);await upload(p,'legacy.xlsx',traditional,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');await ready(p);await solve(p);const l=await json(p,'legacy-xlsx.json');assert.equal(l.layout,'legacy-line-list');assert.equal(l.results[0].case.lineId,'001');assert.equal(l.summary.ASSESSED,1);assert.equal(l.results[0].case.inputs.od_m,0.16830000000000003);
 // Exercise the full declared CSV row bound with real worker calculations, separate from cancellation.
 const scaleRows=Array.from({length:500},(_,i)=>({...testRows[i%testRows.length],case_id:'SCALE-'+i,line_id:'L'+i}));
 const scaleBytes=Buffer.from([batchHeaders,...scaleRows.map(r=>batchHeaders.map(k=>r[k]??''))].map(a=>a.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n'));
 await upload(p,'scale-500.csv',scaleBytes);await ready(p);const scaleMs=await solve(p);const scale=await json(p,'scale-500.json');const expectedPartial=scaleRows.filter(r=>['CAV_FLASH','TRANS'].includes(r.method)).length;assert.equal(scale.summary.ASSESSED,500-expectedPartial);assert.equal(scale.summary.PARTIAL,expectedPartial);assert.equal(scale.summary.INVALID,0);assert.equal(scale.results.length,500);for(const row of scale.results){assert.equal(row.status,['CAV_FLASH','TRANS'].includes(row.case.method)?'PARTIAL':'ASSESSED',row.case.id);assertCalculatedParity(row.result,run(row.case.method,row.case.inputs),row.case.id);}
 // Real XLSX triage: 490 assessed, 10 invalid; visible filter/sort must never truncate export.
 const triageBytes=await readFile(join(scratch,'triage500.xlsx'));await upload(p,'triage500.xlsx',triageBytes,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');await ready(p);await solve(p);const triage=await json(p,'triage500.json');assert.equal(triage.summary.ASSESSED,490);assert.equal(triage.summary.INVALID,10);assert.equal(triage.results.length,500);
 await p.getByLabel('Plant batch status filter',{exact:true}).selectOption('INVALID');assert.equal(await p.locator('[data-plant-row]').count(),10);
 await p.getByLabel('Search plant case or line',{exact:true}).fill('LINE-450');assert.equal(await p.locator('[data-plant-row]').count(),1);assert.equal(await p.locator('[data-plant-row]').getAttribute('data-plant-row'),'TRIAGE-450');
 await p.getByLabel('Search plant case or line',{exact:true}).fill('');await p.getByLabel('Plant batch status filter',{exact:true}).selectOption('ALL');await p.getByLabel('Plant batch method filter',{exact:true}).selectOption('FIT');await p.getByLabel('Plant batch sort',{exact:true}).selectOption('lof-desc');
 const top=triage.results.filter(r=>r.status==='ASSESSED').sort((a,b)=>b.result.values.governing_lof-a.result.values.governing_lof)[0];
 assert.equal(await p.locator('[data-plant-row]').first().getAttribute('data-plant-row'),top.case.id);assert.equal(Number(await p.locator('[data-plant-lof]').first().getAttribute('data-plant-lof')),top.result.values.governing_lof);
 const actualBand=top.result.values.band;await p.getByLabel('Plant batch band filter',{exact:true}).selectOption(actualBand);assert.equal(await p.locator('[data-plant-band]').filter({hasNotText:actualBand}).count(),0);assert.equal((await json(p,'triage-filtered-export.json')).results.length,500);
 const filteredCsv=await exportFile(p,'Export plant batch CSV','triage-filtered.csv');assert.equal(parseCsv(filteredCsv.toString()).length,501);
 await p.screenshot({path:join(out,'05-triage500.png'),fullPage:false});
 const triageProof={xlsxRows:500,assessed:490,invalid:10,topId:top.case.id,topLof:top.result.values.governing_lof,filteredExport:500,sourceSha256:sha(triageBytes),search:true,methodFilter:true,bandFilter:true,sort:true,singleTemplate:true};assert.equal(triage.source.sha256,triageProof.sourceSha256);
 // Large enough for deterministic cancellation, keeping completed rows and preventing stale replies.
 const many=Array.from({length:250},(_,i)=>({...testRows[0],case_id:'CANCEL-'+i,line_id:'L'+i}));const lines=[batchHeaders,...many.map(r=>batchHeaders.map(k=>r[k]??''))].map(a=>a.map(v=>'"'+String(v).replaceAll('"','""')+'"').join(',')).join('\n');await upload(p,'cancel.csv',Buffer.from(lines));await ready(p);const cancellation=await p.evaluate(()=>new Promise((resolve,reject)=>{const btn=[...document.querySelectorAll('button')].find(b=>b.textContent==='Cancel plant batch'),run=[...document.querySelectorAll('button')].find(b=>b.textContent==='Run plant batch locally'),summary=document.querySelector('[data-plant-summary]');let t=0;const timer=setTimeout(()=>{obs.disconnect();reject(Error('no cancellation'));},15000);const obs=new MutationObserver(()=>{if(!t&&/ASSESSED: [1-9]/.test(summary.textContent)&&!btn.disabled){t=performance.now();btn.click();}if(t&&/CANCELLED: [1-9]/.test(summary.textContent)){clearTimeout(timer);obs.disconnect();resolve(performance.now()-t);}});obs.observe(summary,{childList:true,subtree:true,characterData:true});run.click();}));await p.locator('[data-plant-status]').filter({hasText:'Cancelled'}).waitFor();const canceled=await json(p,'cancelled.json');assert.ok(canceled.summary.ASSESSED>0&&canceled.summary.CANCELLED>0);const before=canceled.summary.ASSESSED;await p.waitForTimeout(200);assert.equal((await json(p,'cancelled-repeat.json')).summary.ASSESSED,before);
 // Run the real cached app offline. Neither loader nor XLSX parser has been opened in this profile before the offline transition.
 const oc=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});let op=await oc.newPage();record(op);await op.goto(base);await op.locator('[data-offline-ready="yes"]').waitFor({timeout:30000});await op.close();await oc.setOffline(true);op=await oc.newPage();record(op);await op.goto(base);await op.locator('[data-offline-ready="yes"]').waitFor({timeout:30000});await openPanel(op);await upload(op,'plant.xlsx',xb,'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');await op.getByLabel('Plant workbook worksheet',{exact:true}).selectOption('Plant');await ready(op);await solve(op);const offline=await json(op,'offline-xlsx.json');assertParity(offline,plan);assert.equal(offline.summary.INVALID,2);assert.match(await op.locator('[data-offline-status]').textContent(),/Offline: using/);await op.screenshot({path:join(out,'04-offline-xlsx.png'),fullPage:true});await oc.close();assert.deepEqual(requests,[]);assert.deepEqual(errors,[]);
 const report={desktop:'1440x900',csv:7,xlsx:7,legacyXlsx:1,offlineXlsx:7,formulaAndDateRejected:2,oversizeRejected:true,duplicateHeaderRejected:true,sourceDigestVerified:true,editableDraftRecomputed:true,cancelled:canceled.summary.CANCELLED,completedBeforeCancel:before,cancelFeedbackMs:cancellation,csvWallMs:csvMs,xlsxWallMs:xlsxMs,scaleCases:500,scaleWallMs:scaleMs,triage:triageProof,apiRequests:0,pageErrors:0,nativeRuns:0};await writeFile(join(out,'plant-batch-browser.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await ctx.close();await browser.close();await rm(scratch,{recursive:true,force:true});}
