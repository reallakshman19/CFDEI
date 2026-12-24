import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {chromium} from 'playwright';
const base=process.env.CFDEI_TEST_URL??'http://127.0.0.1:4173/CFDEI/',out=process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence/ir03-transfer';
await mkdir(out,{recursive:true});const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE,args:['--no-sandbox','--disable-dev-shm-usage']}),rows=[],errors=[],records=[];
for(const [kind,pipe] of [['elbow_fit_des',.12],['deadleg_fip_les',.12],['thermowell_viv_fsi',.3334]])for(const tag of ['A','B']){
 const b=tag==='B',t=kind==='thermowell_viv_fsi';
 rows.push({line_id:kind+'-'+tag,fluid_type:kind==='deadleg_fip_les'?'gas':'liquid',fluid_provenance:'Synthetic browser transfer only',density_kg_m3:b?1.2:1.1,viscosity_pa_s:1.85e-5,sound_speed_m_s:347.2,velocity_m_s:b?9:10,molar_mass_kg_kmol:28.97,fit_lof:null,fit_band:'UNASSESSED',aiv_pwl_db:null,fip_lockin_risk:false,fip_quarter_wave_hz:null,tw_viv_risk:false,tw_freq_ratio:null,escalate_to_cfd:true,recommended_module:kind,recommendation:'Synthetic custody only',input_data:{pipe_id_m:pipe+(b?.02:0),press_bara:1.01325,temp_c:26.85,...(kind==='deadleg_fip_les'?{dead_leg_id_m:b?.05:.055,dead_leg_length_m:b?.20:.22}:{}),...(t?{tw_insertion_length_m:b?.19:.2,tw_root_od_m:b?.025:.024,tw_tip_od_m:b?.025:.024,tw_bore_id_m:b?.009:.008,tw_fillet_radius_m:0,tw_youngs_modulus_pa:b?2e11:1.93e11,tw_solid_density_kg_m3:b?7850:8000,tw_damping_ratio:.0005,tw_sensor_density_kg_m3:2707.1,tw_step_length_m:null,tw_mounting:'semi_infinite'}:{})}});
}
try{const c=await browser.newContext({viewport:{width:1440,height:900},acceptDownloads:true,serviceWorkers:'block'}),p=await c.newPage();p.on('pageerror',e=>errors.push(e.message));
 await p.route('**/api/v1/**',async r=>{const path=new URL(r.request().url()).pathname;const body=path.endsWith('/health')?{status:'ok',demo_mode:true,auth_enabled:false}:path.endsWith('/screening/ei')?{task_id:'test-ir03'}:path.endsWith('/screening/ei/test-ir03')?{status:'SUCCESS',results:rows}:[];await r.fulfill({json:body,headers:{'access-control-allow-origin':'*'}})});
 const btn=n=>p.getByRole('button',{name:n,exact:true}),lbl=n=>p.getByLabel(n,{exact:true}),get=async(n)=>{const [d]=await Promise.all([p.waitForEvent('download'),btn(n).click()]);return JSON.parse(await readFile(await d.path(),'utf8'))};
 await p.goto(base);await btn('Enable Native 3D Mode').click();await lbl('Backend API').fill(new URL('/api/v1',base).href);await btn('Connect').click();await p.getByRole('status').filter({hasText:'Isolated demo API'}).waitFor();await btn('Screening Register').click();await btn('Run server sample batch').click();
 for(const kind of ['elbow_fit_des','deadleg_fip_les','thermowell_viv_fsi']){let first;
  for(const [i,tag] of ['A','B','A'].entries()){
   await p.getByRole('row').filter({hasText:kind+'-'+tag}).getByRole('button',{name:'Open native case builder',exact:true}).click();
   const r=await get('Export native transfer evidence JSON');assert.equal(r.request_sha256,createHash('sha256').update(r.request_json).digest('hex'));assert.deepEqual(JSON.parse(r.request_json),r.request);assert.equal(r.reviewed,false);assert.equal(r.build_evidence.status,"VERIFIED_WORKER_BYTES");assert.ok(r.build_evidence.workers.every(w=>/^[a-f0-9]{64}$/.test(w.sha256)));assert.ok(await btn('Launch Solver Job').isDisabled());assert.equal(r.request.mesh_profile,null);assert.equal(r.request.dry_run,true);
   if(i===0)first=r.request;if(i===1)assert.notDeepEqual(r.request,first);if(i===2)assert.deepEqual(r.request,first);records.push({kind,tag,requestSha:r.request_sha256,sourceSha:r.source_sha256,reviewRequired:true,nativeExecution:false});await writeFile(join(out,kind+'-'+i+'.json'),JSON.stringify(r,null,2));
   // Deliberately contaminate editable state before switching source cases.
   await lbl('Mesh resolution').selectOption('fine');await lbl('Duration (s)').fill('8');if(kind==='elbow_fit_des'){await lbl('Plant Z-Rotation (deg)').fill('90');await lbl('Bend Radius (xD)').fill('3');}if(kind==='deadleg_fip_les')await lbl('Stub Length (m)').fill('9');if(kind==='thermowell_viv_fsi')await lbl('Young’s modulus (Pa)').fill('100000000000');
   await btn('Screening Register').click();
  }
 }
 assert.deepEqual(errors,[]);await writeFile(join(out,'summary.json'),JSON.stringify({records,pageErrors:errors,nativeExecution:false},null,2));await c.close();
}finally{await browser.close()}
