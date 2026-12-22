import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright';
import {readStoredZip,storeZip} from '../src/engineering/nativeBundleZip.ts';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','raw-history');await mkdir(out,{recursive:true});
const input=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','native-bundle'),base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']});const ctx=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true});let p=await ctx.newPage();const errors=[],api=[],external=[];
ctx.on('request',r=>{const u=new URL(r.url());if(u.pathname.includes('/api/'))api.push(r.url());if(['http:','https:'].includes(u.protocol)&&u.origin!==new URL(base).origin)external.push(r.url());});ctx.on('page',q=>q.on('pageerror',e=>errors.push(e.message)));
const btn=n=>p.getByRole('button',{name:n,exact:true}),label=n=>p.getByLabel(n,{exact:true}),status=()=>p.locator('[data-history-status]');
const evidence=[];let checks=0,maxScaled=0;
const near=(a,b,key,rel=1e-7,abs=2e-8)=>{if(Array.isArray(b)){assert.equal(a.length,b.length,key);b.forEach((x,i)=>near(a[i],x,key+'['+i+']',rel,abs));return;}if(b===null||typeof b==='boolean'||typeof b==='string'){assert.equal(a,b,key);return;}assert.ok(Number.isFinite(a)&&Number.isFinite(b),key+' finite');const e=Math.abs(a-b),tol=abs+rel*Math.abs(b);maxScaled=Math.max(maxScaled,e/tol);checks++;assert.ok(e<=tol,key+' browser '+a+' Python '+b+' diff '+e+' allowed '+tol);};
const ab=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),str=b=>new TextDecoder().decode(b);
const download=async(name,path)=>{const d=p.waitForEvent('download');await btn(name).click();const f=await d;await f.saveAs(path);return readFile(path);};
async function select(name){await label('Select original external job ZIP').setInputFiles(join(input,name+'-job.zip'));await p.locator('[data-external-expected]').waitFor();await label('Import raw history ZIP').setInputFiles(join(input,name+'-raw.zip'));await p.locator('[data-history-verified]').waitFor({timeout:30000});assert.match(await p.locator('[data-history-verified]').textContent(),/Synthetic history/);assert.equal(await p.locator('[data-history-result]').count(),0);}
async function analyze(name){await btn('Analyze raw histories locally').click();await p.locator('[data-history-result]').waitFor({timeout:45000});const report=JSON.parse(await download('Download browser-history-report.json',join(out,name+'-browser.json')));assert.equal(report.engineering_qualified,false);assert.equal(report.run_kind,'SYNTHETIC_REGRESSION');assert.equal(report.browser_provenance.schema,'CFDEI-R8-browser-history/1');return report;}
const forceKeys=['static_mean_n','rms_n','native_window_rms_n','filtered_to_native_rms_ratio','peak_freq_hz','resolution_hz','integrated_psd_n2','freq_hz','psd_n2_hz'];
const fipKeys=['expected_quarter_wave_hz','measured_peak_freq_hz','spectral_resolution_hz','native_supported_fs_hz','mean_pressure_pa','native_window_rms_pa','analysis_window_s','fs_hz','lowpass_cutoff_hz','p_rms_pa','spl_db','quarter_wave_resolved','quarter_wave_candidate','lockin_confirmed'];
const twKeys=['static_tip_mean_mm','native_supported_fs_hz','native_window_rms_uy_mm','observed_peak_tip_resultant_mm','observed_native_rows','analysis_window_s','fs_hz','lowpass_cutoff_hz','spectral_resolution_hz','spectrum_status','tip_peak_disp_mm','tip_rms_disp_mm','a_over_d','dominant_response_hz','root_dynamic_stress_mpa','endurance_limit_mpa','fatigue_safety_factor','passed_fatigue'];
function csvCompare(a,b){const aa=a.trim().split('\n'),bb=b.trim().split('\n');assert.equal(aa[0],bb[0]);assert.equal(aa.length,bb.length);for(let i=1;i<aa.length;i++)near(aa[i].split(',').map(Number),bb[i].split(',').map(Number),'FEA CSV row '+i,1e-7,2e-8);}
function inpData(s){const out={},loads=[];let key=null;for(const line of s.split(/\r?\n/)){const m=/^\*AMPLITUDE, NAME=(\w+)/.exec(line);if(m){key=m[1];out[key]=[];continue;}if(/^\*CLOAD/.test(line)){key=null;loads.push(line);continue;}if(key&&!line.startsWith('*')&&line.trim())out[key].push(...line.split(',').map(Number));else if(!key&&/^\d+,\s*\d+,/.test(line))loads.push(line.replace(/\s+/g,''));}return {out,loads};}
function xmlData(s){return [...s.matchAll(/<Bend\s+id="([^"]+)"\s+node_id="([^"]+)">([\s\S]*?)<\/Bend>/g)].map(m=>({id:m[1],node:m[2],axes:[...m[3].matchAll(/<Axis name="([^"]+)" static_mean_n="([^"]+)" rms_n="([^"]+)" peak_freq_hz="([^"]*)">\s*<TimeHistory>([^<]+)<\/TimeHistory>\s*<\/Axis>/g)].map(a=>({axis:a[1],mean:Number(a[2]),rms:Number(a[3]),peak:a[4]?Number(a[4]):null,values:a[5].split(',').map(Number)}))}));}
try{
 p.on('pageerror',e=>errors.push(e.message));await p.goto(base);await p.locator('[data-offline-ready="yes"]').waitFor({timeout:60000});await p.close();await ctx.setOffline(true);p=await ctx.newPage();await p.goto(base);await btn('Results & exports').click();await label('Select original external job ZIP').waitFor();
 for(const name of ['fit-synthetic','fip-square','fip-circular','thermowell','stl-ascii','stl-binary']){
  await select(name);const report=await analyze(name),zip=readStoredZip(ab(await readFile(join(input,name+'-results.zip'))));
  const ref=JSON.parse(str(zip.get('exports/'+(name.startsWith('fip')?'fip_spl_report.json':name==='thermowell'?'viv_fatigue_report.json':'psd_spectra.json'))));
  const before=checks;
  if(name.startsWith('fip')){
   for(const k of fipKeys)near(report[k],ref[k],name+' '+k);
   near(report.spectrum.freq_hz.map(x=>Number(x.toFixed(3))),ref.spectrum.freq_hz,'rounded FIP bins');
   near(report.spectrum.psd_pa2_hz.map(x=>Number(x.toPrecision(6))),ref.spectrum.psd_pa2_hz,'rounded FIP PSD',2e-6,2e-9);
   for(const window of ['full','first_half','second_half'])for(const [k,v] of Object.entries(ref.window_diagnostics[window]))near(report.window_diagnostics[window][k],v,window+' '+k,1e-6,2e-8);
   near(report.window_diagnostics.mean_shift_pa,ref.window_diagnostics.mean_shift_pa,'mean shift');near(report.window_diagnostics.half_rms_change_pct,ref.window_diagnostics.half_rms_change_pct,'half change');
   assert.equal(report.probe_coherence.status,'UNRESOLVED');
  }else if(name==='thermowell'){
   for(const k of twKeys)near(report[k],ref[k],k);
   if(ref.spectrum){near(report.spectrum.freq_hz,ref.spectrum.freq_hz,'TW frequency');near(report.spectrum.psd_mm2_hz,ref.spectrum.psd_mm2_hz,'TW PSD',1e-6,1e-10);}else assert.equal(report.spectrum,null);
   assert.equal(report.coupling_observations,null);
  }else{
   assert.deepEqual(Object.keys(report.bends),Object.keys(ref.bends));for(const [k,b] of Object.entries(ref.bends)){assert.equal(report.bends[k].node_id,b.node_id);near(report.bends[k].native_supported_fs_hz,b.native_supported_fs_hz,k+' rate');for(const a of ['fx','fy','fz'])for(const key of forceKeys)near(report.bends[k].axes[a][key],b.axes[a][key],k+' '+a+' '+key,1e-6,1e-8);}
   near(report.analysis_window_s,ref.analysis_window_s,'common time window');
   if(ref.selected_region_resultant){assert.deepEqual(report.selected_region_resultant.regions,ref.selected_region_resultant.regions);for(const a of ['fx','fy','fz'])for(const [k,v] of Object.entries(ref.selected_region_resultant.axes[a]))near(report.selected_region_resultant.axes[a][k],v,'region resultant '+a+' '+k);}
   assert.deepEqual(report.coherence_alerts.map(x=>[x.pair,x.axis,x.max_coherence,x.segments]),ref.coherence_alerts.map(x=>[x.pair,x.axis,x.max_coherence,x.segments]));
   const csv=str(await download('Download browser-neutral-loads.csv',join(out,name+'-loads.csv')));csvCompare(csv,str(zip.get('exports/caesar_time_history.csv')));
   const inp=inpData(str(await download('Download browser-calculix-loads.inp',join(out,name+'-loads.inp')))),py=inpData(str(zip.get('exports/calculix_loads.inp')));assert.deepEqual(inp.loads,py.loads);assert.deepEqual(Object.keys(inp.out),Object.keys(py.out));for(const k of Object.keys(py.out))near(inp.out[k],py.out[k],k+' CalculiX');
   const xml=xmlData(str(await download('Download browser-neutral-loads.xml',join(out,name+'-loads.xml')))),pyXml=xmlData(str(zip.get('exports/neutral_loads.xml')));assert.equal(xml.length,pyXml.length);for(let i=0;i<xml.length;i++){assert.equal(xml[i].id,pyXml[i].id);assert.equal(xml[i].node,pyXml[i].node);assert.equal(xml[i].axes.length,pyXml[i].axes.length);for(let j=0;j<xml[i].axes.length;j++){const a=xml[i].axes[j],b=pyXml[i].axes[j];assert.equal(a.axis,b.axis);near(a.mean,b.mean,'XML mean');near(a.rms,b.rms,'XML rms');near(a.peak,b.peak,'XML peak');near(a.values,b.values,'XML time history');}}
  }
  evidence.push({name,caseType:report.case_type,samples:report.analysis_window_s,checks:checks-before,rawDigest:report.browser_provenance.raw_archive_sha256});
  if(name==='fit-synthetic'){
   await p.screenshot({path:join(out,'fit-history.png'),fullPage:true});
   const b=Object.values(report.bends)[0],mx=b.axes.fx.static_mean_n,my=b.axes.fy.static_mean_n;
   await label('History plant Z rotation (deg)').fill('30');assert.equal(await p.locator('[data-history-result]').count(),0);const rotated=await analyze('fit-rotated');const r=Object.values(rotated.bends)[0];near(r.axes.fx.static_mean_n,Math.cos(Math.PI/6)*mx-Math.sin(Math.PI/6)*my,'explicit re-rotation');near(r.axes.fy.static_mean_n,Math.sin(Math.PI/6)*mx+Math.cos(Math.PI/6)*my,'explicit re-rotation');
   await label('History output rate (Hz)').fill('200000');await btn('Analyze raw histories locally').click();await p.locator('[data-history-error]').filter({hasText:/exceeds supported|quota/}).waitFor();assert.equal(await p.locator('[data-history-result]').count(),0);
   await btn('Restore original history settings').click();
   // Cancel a newly started worker before result adoption.
   await p.evaluate(()=>new Promise((resolve,reject)=>{const buttons=()=>Array.from(document.querySelectorAll('button'));const run=buttons().find(b=>b.textContent==='Analyze raw histories locally'),cancel=buttons().find(b=>b.textContent==='Cancel history analysis');const obs=new MutationObserver(()=>{if(!cancel.disabled){cancel.click();obs.disconnect();resolve(true);}});obs.observe(cancel,{attributes:true});run.click();setTimeout(()=>{obs.disconnect();reject(Error('cancel control not available'));},5000);}));
   await status().filter({hasText:'Cancelled'}).waitFor();await p.waitForTimeout(200);assert.equal(await p.locator('[data-history-result]').count(),0);const rerun=await analyze('fit-rerun');near(Object.values(rerun.bends)[0].axes.fx.rms_n,b.axes.fx.rms_n,'rerun parity');
  }
 }
 // Explicitly labeled synthetic multi-probe and constant controls. Preserve the
 // original case identity, recompute only raw entry SHA for these test variants.
 await label('Select original external job ZIP').setInputFiles(join(input,'fip-square-job.zip'));await p.locator('[data-external-expected]').filter({hasText:'FIP-square'}).waitFor();
 async function pressureVariant(kind){const files=readStoredZip(ab(await readFile(join(input,'fip-square-raw.zip')))),m=JSON.parse(str(files.get('raw-manifest.json'))),path=m.histories[0].path,lines=str(files.get(path)).split(/\r?\n/).filter(l=>l.trim()&&!l.startsWith('#'));let previous=Number(lines[0].trim().split(/\s+/)[1]);const rows=lines.map(l=>{const [t,q]=l.trim().split(/\s+/),v=Number(q),second=v+.23*(v-previous);previous=v;return kind==='multi'?t+' '+v+' '+second:t+' 101325';});const bytes=new TextEncoder().encode('# Time '+(kind==='multi'?'0 1':'0')+'\n'+rows.join('\n')+'\n');files.set(path,bytes);m.entries[path]={bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};files.set('raw-manifest.json',new TextEncoder().encode(JSON.stringify(m)));await label('Import raw history ZIP').setInputFiles({name:kind+'-synthetic.zip',mimeType:'application/zip',buffer:Buffer.from(storeZip(files))});await p.locator('[data-history-verified]').waitFor();return analyze('test-'+kind);}
 const multi=await pressureVariant('multi');assert.equal(multi.probe_coherence.status,'DIAGNOSTIC');assert.equal(multi.probe_coherence.pairs.length,1);assert.equal(multi.probe_coherence.pairs[0].status,'OBSERVED');const constant=await pressureVariant('constant');assert.equal(constant.p_rms_pa,0);assert.equal(constant.measured_peak_freq_hz,null);assert.equal(constant.spl_db,null);assert.equal(constant.quarter_wave_candidate,false);
 // Restore the binary spool identity for the wrong-job test.
 await label('Select original external job ZIP').setInputFiles(join(input,'stl-binary-job.zip'));await p.locator('[data-external-expected]').filter({hasText:'stl_spool_des'}).waitFor();
 // Wrong job, then valid CRC but altered manifest-bound content.
 await label('Import raw history ZIP').setInputFiles(join(input,'fit-synthetic-raw.zip'));await p.locator('[data-history-error]').filter({hasText:'does not match'}).waitFor();assert.equal(await p.locator('[data-history-result]').count(),0);
 await label('Select original external job ZIP').setInputFiles(join(input,'fit-synthetic-job.zip'));await p.locator('[data-external-expected]').waitFor();const files=readStoredZip(ab(await readFile(join(input,'fit-synthetic-raw.zip')))),name=[...files.keys()].find(k=>k.startsWith('raw/')),v=files.get(name).slice();v[v.length-1]^=1;files.set(name,v);await label('Import raw history ZIP').setInputFiles({name:'tampered.zip',mimeType:'application/zip',buffer:Buffer.from(storeZip(files))});await p.locator('[data-history-error]').filter({hasText:'SHA-256'}).waitFor();assert.equal(await p.locator('[data-history-result]').count(),0);
 assert.deepEqual(api,[]);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 const summary={desktop:'1440x900',offline:true,rawCases:evidence.length,multiProbeBrowser:true,constantGuardBrowser:true,pythonParityChecks:checks,maxScaled,settingsInvalidate:true,explicitRotation:true,rateRejection:true,workerCancellation:true,rerun:true,wrongJobRejected:true,rawTamperRejected:true,apiRequests:api.length,externalRequests:external.length,pageErrors:errors.length,nativeRuns:0,evidence};await writeFile(join(out,'raw-history-browser.json'),JSON.stringify(summary,null,2));console.log(JSON.stringify(summary));
}finally{await ctx.close();await browser.close();}
