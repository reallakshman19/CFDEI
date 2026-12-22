import {coherenceSpectrum,mean,nativeMean,nativeRms,resampleHistories,rms,rotate,rotateColumns,rotation,spectrum,LIMITS,type Rows} from './math.ts';
import {forceGroup,mergeRestartsForPressure,parseDisplacement} from './parse.ts';
import {validateSpec,type RawBundle,type RawCase} from './bundle.ts';
export type Settings={burn_in_s:number;target_fs_hz:number;lowpass_cutoff_hz:number;plant_rotation_deg:{rx_deg:number;ry_deg:number;rz_deg:number}};
export type Analysis={report:Record<string,unknown>;files:Record<string,string>;samples:number};
const axes=['fx','fy','fz'] as const;
const fail=(s:string):never=>{throw Error(s);};
const finite=(x:number)=>Number.isFinite(x);
export const settingsFrom=(s:RawCase):Settings=>({burn_in_s:s.burn_in_s,target_fs_hz:s.target_fs_hz,lowpass_cutoff_hz:s.lowpass_cutoff_hz,plant_rotation_deg:{...s.plant_rotation_deg}});
export function checkSettings(s:Settings){
 if(![s.burn_in_s,s.target_fs_hz,s.lowpass_cutoff_hz,s.plant_rotation_deg.rx_deg,s.plant_rotation_deg.ry_deg,s.plant_rotation_deg.rz_deg].every(finite)||s.burn_in_s<0||s.target_fs_hz<=0||s.lowpass_cutoff_hz<=0||s.lowpass_cutoff_hz>=s.target_fs_hz/2)fail('Enter finite burn-in/rate/rotation and cutoff strictly below target Nyquist');
}
const esc=(s:unknown)=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&apos;');
const sig=(x:number)=>x.toPrecision(12);
const round=(x:number,digits:number)=>Number(x.toFixed(digits));
function pressureWindow(y:Float64Array,fs:number,nominal:number,cutoff:number){
 const lo=.88*nominal,hi=1.12*nominal;
 function win(v:Float64Array){
  const mu=mean(v),s=spectrum(Float64Array.from(v,x=>x-mu),fs),total=s.psd.reduce((a,b)=>a+b,0);let band=0,low=0,peak=-1;
  for(let i=0;i<s.freq_hz.length;i++){const f=s.freq_hz[i],p=s.psd[i];if(f<.5*nominal)low+=p;if(f>=lo&&f<=hi&&f>0){band+=p;if(peak<0||p>s.psd[peak])peak=i;}}
  const resolved=cutoff>hi&&s.resolution_hz<=.12*nominal&&(v.length-1)/fs*nominal>=10&&peak>=0;
  const mid=(v.length-1)/2;let num=0,den=0;for(let i=0;i<v.length;i++){const t=i-mid;num+=t*(v[i]-mu);den+=t*t;}const slope=num/den;
  const detrended=Float64Array.from(v,(x,i)=>x-mu-slope*(i-mid));return {samples:v.length,duration_s:(v.length-1)/fs,rms_pa:s.rms,global_peak_hz:s.peak_freq_hz,resolution_hz:s.resolution_hz,linear_detrended_rms_pa:rms(detrended),low_frequency_energy_fraction:total>0?low/total:null,nominal_band_peak_hz:resolved&&total>0?s.freq_hz[peak]:null,nominal_band_energy_fraction:resolved&&total>0?band/total:null,nominal_band_resolved:resolved};
 }
 const split=Math.ceil(y.length/2),a=y.slice(0,split),b=y.slice(split),fa=win(a),fb=win(b);
 return {full:win(y),first_half:fa,second_half:fb,mean_shift_pa:mean(b)-mean(a),half_rms_change_pct:fa.rms_pa>0?100*(fb.rms_pa/fa.rms_pa-1):null,nominal_band_hz:[lo,hi],interpretation:'Window diagnostics only; no physical lock-in proof.'};
}
export function pressureCoherence(fluct:Float64Array[],fs:number,nominal:number,cutoff:number){
 if(fluct.length<2)return {status:'UNRESOLVED',reason:'Fewer than two actual pressure probes'};
 const samples=fluct[0].length,x=4*fs/nominal,rounded=x-Math.floor(x)===.5?Math.floor(x)+(Math.floor(x)%2):Math.round(x),n=Math.max(16,rounded);
 if(samples<2*n||cutoff<1.12*nominal||n>LIMITS.fft)return {status:'UNRESOLVED',reason:'Insufficient resolved pressure windows or browser FFT quota',samples};
 const pairs:Record<string,unknown>[]=[];
 for(let j=1;j<fluct.length;j++){
  if(rms(fluct[0])===0||rms(fluct[j])===0){pairs.push({reference_probe:0,other_probe:j,status:'UNRESOLVED',reason:'Zero fluctuation'});continue;}
  const c=coherenceSpectrum(fluct[0],fluct[j],fs,n);let i=0;for(let k=1;k<c.frequency.length;k++)if(Math.abs(c.frequency[k]-nominal)<Math.abs(c.frequency[i]-nominal))i=k;
  if(!finite(c.coherence[i])||!finite(c.phase[i]))pairs.push({reference_probe:0,other_probe:j,status:'UNRESOLVED',reason:'Nonfinite cross-spectrum'});
  else pairs.push({reference_probe:0,other_probe:j,status:'OBSERVED',frequency_hz:c.frequency[i],coherence:c.coherence[i],phase_deg:c.phase[i]});
 }
 return {status:'DIAGNOSTIC',samples,segment_samples:n,bin_width_hz:fs/n,pairs,interpretation:'Synchronized probe cross-spectrum only; not physical lock-in proof'};
}
function pressure(raw:RawBundle,s:Settings){
 const rows=mergeRestartsForPressure(raw.files,raw.manifest.histories),{target,result}=resampleHistories([rows],s.burn_in_s,s.target_fs_hz,s.lowpass_cutoff_hz),p=result[0],sp=spectrum(p.fluct[0],s.target_fs_hz);
 const dl=raw.spec.dead_leg_spec!,nominal=dl.sound_speed_m_s/(4*dl.branch_length_m),resolved=sp.resolution_hz<=.12*nominal&&s.lowpass_cutoff_hz>nominal&&(target[target.length-1]-target[0])*nominal>=10;
 const report={line_id:raw.spec.line_id,case_type:raw.spec.case_type,expected_quarter_wave_hz:round(nominal,2),measured_peak_freq_hz:sp.peak_freq_hz,spectral_resolution_hz:sp.resolution_hz,native_supported_fs_hz:p.nativeFs,mean_pressure_pa:p.mean[0],native_window_rms_pa:nativeRms(rows,target[0],target[target.length-1])[0],analysis_window_s:[target[0],target[target.length-1]],fs_hz:s.target_fs_hz,lowpass_cutoff_hz:s.lowpass_cutoff_hz,p_rms_pa:round(sp.rms,2),spl_db:sp.rms>0?round(20*Math.log10(sp.rms/20e-6),2):null,window_diagnostics:pressureWindow(p.fluct[0],s.target_fs_hz,nominal,s.lowpass_cutoff_hz),probe_coherence:pressureCoherence(p.fluct,s.target_fs_hz,nominal,s.lowpass_cutoff_hz),quarter_wave_resolved:resolved,quarter_wave_candidate:resolved&&sp.peak_freq_hz!==null&&Math.abs(sp.peak_freq_hz-nominal)<=.12*nominal,lockin_confirmed:false,spectrum:{freq_hz:sp.freq_hz,psd_pa2_hz:sp.psd},limitations:'Cap probe 0 is primary; additional explicitly synchronized scalar probes are coherence diagnostics only. No acoustic safety or lock-in verdict.'};
 return {report,files:{},samples:target.length};
}
function thermowell(raw:RawBundle,s:Settings){
 const segment=raw.manifest.histories[0],{rows,axes}=parseDisplacement(raw.files.get(segment.path)!);
 const native=rows.filter(r=>r[0]>=s.burn_in_s);if(native.length<2)fail('No observed displacement interval after burn-in');
 let start=native[0][0],end=native[native.length-1][0],mu=nativeMean(rows,start,end),nativeFs=0,nativeR=nativeRms(rows,start,end)[1]*1000;
 let gap=0;for(let i=1;i<native.length;i++)gap=Math.max(gap,native[i][0]-native[i-1][0]);nativeFs=1/gap;
 let sp:ReturnType<typeof spectrum>|null=null,tipPeak:number|null=null,tipRms:number|null=null,stress:number|null=null,fatigue:number|null=null,reason:string|null=null,samples=native.length;
 const tw=raw.spec.thermowell_spec!;
 try{const {target,result}=resampleHistories([rows],s.burn_in_s,s.target_fs_hz,s.lowpass_cutoff_hz),p=result[0];start=target[0];end=target[target.length-1];samples=target.length;mu=p.mean;nativeFs=p.nativeFs;nativeR=nativeRms(rows,start,end)[1]*1000;const uy=p.fluct[1];tipPeak=uy.reduce((a,b)=>Math.max(a,Math.abs(b)),0);tipRms=rms(uy);stress=1.758*tw.youngs_modulus_pa*(tw.root_od_m/tw.insertion_length_m**2)*tipPeak/1e6;fatigue=stress>0?tw.endurance_limit_mpa/stress:null;sp=spectrum(Float64Array.from(uy,x=>x*1000),s.target_fs_hz);}
 catch(e){reason=e instanceof Error?e.message:String(e);}
 const rawPeak=rows.reduce((p,r)=>Math.max(p,Math.hypot(...r.slice(1))),0)*1000;
 return {report:{line_id:raw.spec.line_id,case_type:raw.spec.case_type,static_tip_mean_mm:mu.map(x=>1000*x),native_supported_fs_hz:nativeFs,native_window_rms_uy_mm:nativeR,observed_peak_tip_resultant_mm:rawPeak,observed_native_rows:rows.length,analysis_window_s:[start,end],fs_hz:s.target_fs_hz,lowpass_cutoff_hz:s.lowpass_cutoff_hz,spectral_resolution_hz:sp?.resolution_hz??null,spectrum_status:sp?'OBSERVED':'UNRESOLVED',spectrum_reason:reason,spectrum:sp?{freq_hz:sp.freq_hz,psd_mm2_hz:sp.psd}:null,tip_peak_disp_mm:tipPeak===null?null:tipPeak*1000,tip_rms_disp_mm:tipRms===null?null:tipRms*1000,a_over_d:tipPeak===null?null:tipPeak/tw.tip_od_m,dominant_response_hz:sp?.peak_freq_hz??null,root_dynamic_stress_mpa:stress,endurance_limit_mpa:tw.endurance_limit_mpa,fatigue_safety_factor:fatigue,passed_fatigue:null,coupling_observations:null,axes,limitations:'Observed displacement only; no wet eigenmode, coupling work balance or fatigue qualification. Root stress is the same uniform-cantilever proxy.'},files:{},samples};
}
function forces(raw:RawBundle,s:Settings,progress:(completed:number,total:number)=>void){
 const spec=raw.spec,bends=spec.bends,groups=bends.map(b=>forceGroup(raw.files,raw.manifest.histories,b.bend_id));const {target,result}=resampleHistories(groups.map(g=>g.rows),s.burn_in_s,s.target_fs_hz,s.lowpass_cutoff_hz),R=rotation(s.plant_rotation_deg.rx_deg,s.plant_rotation_deg.ry_deg,s.plant_rotation_deg.rz_deg),t0=target[0],t1=target[target.length-1];
 const reports:Record<string,unknown>={},all:Float64Array[][]=[],columns:{name:string;values:Float64Array}[]=[],xml:string[]=[],amp:string[]=[],cload:string[]=[];const means:number[][]=[],alerts:Record<string,unknown>[]=[];
 for(let i=0;i<bends.length;i++){
  const b=bends[i],g=groups[i],p=result[i],plantMean=rotate(p.mean,R),fluct=rotateColumns(p.fluct,R),nr=nativeRms(g.rows,t0,t1,R);all.push(fluct);means.push(plantMean);
  const fm=spec.density_kg_m3*Math.PI*spec.pipe_id_m**2/4*spec.inlet_velocity_m_s**2,sign=p.mean[0]>0&&p.mean[1]<0;
  const metrics:Record<string,unknown>={node_id:b.node_id,axes:{},momentum_check:spec.case_type==='elbow_fit_des'?{diagnostic_only:true,expected_momentum_force_n:round(fm,2),measured_static_fx_n:round(p.mean[0],2),measured_static_fy_n:round(p.mean[1],2),sign_convention_ok:sign,within_momentum_band:sign&&Math.max(Math.abs(p.mean[0]-fm),Math.abs(p.mean[1]+fm))/Math.max(fm,1e-6)<=.35}:{diagnostic_only:true,sign_convention_ok:null,within_momentum_band:null},native_supported_fs_hz:p.nativeFs};
  xml.push('<Bend id="'+esc(b.bend_id)+'" node_id="'+b.node_id+'">');
  for(let k=0;k<3;k++){const ax=axes[k],v=fluct[k],sp=spectrum(v,s.target_fs_hz),a={static_mean_n:plantMean[k],rms_n:sp.rms,native_window_rms_n:nr[k],filtered_to_native_rms_ratio:nr[k]>0?sp.rms/nr[k]:null,peak_freq_hz:sp.peak_freq_hz,resolution_hz:sp.resolution_hz,integrated_psd_n2:sp.integrated_psd,freq_hz:sp.freq_hz,psd_n2_hz:sp.psd};(metrics.axes as Record<string,unknown>)[ax]=a;
   columns.push({name:b.bend_id+'_'+ax+'_N',values:v});xml.push('<Axis name="'+ax+'" static_mean_n="'+round(plantMean[k],3)+'" rms_n="'+a.rms_n+'" peak_freq_hz="'+(a.peak_freq_hz??'')+'"><TimeHistory>'+Array.from(v,sig).join(',')+'</TimeHistory></Axis>');
   const name=b.bend_id+'_'+ax.toUpperCase();amp.push('*AMPLITUDE, NAME='+name);let row:string[]=[];for(let j=0;j<v.length;j++){row.push(sig(target[j]-t0)+', '+sig(v[j]));if(row.length===4||j===v.length-1){amp.push(row.join(', '));row=[];}}cload.push('*CLOAD, AMPLITUDE='+name,b.node_id+', '+(k+1)+', 1.0');
  }
  if(g.moment){try{const mp=resampleHistories([g.rows,g.moment],s.burn_in_s,s.target_fs_hz,s.lowpass_cutoff_hz);if(mp.target.length!==target.length||mp.target.some((x,j)=>Math.abs(x-target[j])>1e-10))fail('Moment history does not cover the common force window');
    const mm=rotate(mp.result[1].mean,R),mf=rotateColumns(mp.result[1].fluct,R);metrics.moments_at_recorded_origin={reference_local_m:b.cof_r,units:'N m',static_mean_nm:mm,rms_nm:mf.map(rms),basis:'Recorded origin; rotated only, no automatic translation to structural node.',origin_note:'Reference is the original request-declared CFD force centre; actual native origin must be verified independently.'};
    xml.push('<MomentHistory units="N m" reference="recorded CFD origin">');for(let k=0;k<3;k++){const ax=['mx','my','mz'][k];columns.push({name:b.bend_id+'_'+ax+'_Nm',values:mf[k]});xml.push('<Axis name="'+ax+'" static_mean_nm="'+mm[k]+'">'+Array.from(mf[k],sig).join(',')+'</Axis>');}xml.push('</MomentHistory>');
   }catch(e){metrics.moment_note='Moment unavailable or incompatible; force export retained: '+String(e);}}
  else metrics.moment_note=g.note;
  xml.push('</Bend>');reports[b.bend_id]=metrics;progress(i+1,bends.length);
 }
 const report:Record<string,unknown>={line_id:spec.line_id,case_type:spec.case_type,fs_hz:s.target_fs_hz,burn_in_s:s.burn_in_s,lowpass_cutoff_hz:s.lowpass_cutoff_hz,plant_rotation_deg:s.plant_rotation_deg,analysis_window_s:[t0,t1],bandwidth_note:'Native RMS is piecewise-linear, time-weighted and unfiltered over the retained interval. No bandwidth or convergence qualification.',bends:reports,coherence_alerts:alerts};
 if(bends.length>1){
  if(new Set(bends.map(b=>b.patch_name)).size===bends.length){const a:Record<string,unknown>={};for(let k=0;k<3;k++){const v=Float64Array.from(target,(_,j)=>all.reduce((sum,f)=>sum+f[k][j],0)),sp=spectrum(v,s.target_fs_hz);a[axes[k]]={rms_n:sp.rms,peak_freq_hz:sp.peak_freq_hz,rss_uncorrelated_rms_n:Math.sqrt(all.reduce((sum,f)=>sum+rms(f[k])**2,0)),static_mean_n:means.reduce((sum,f)=>sum+f[k],0)};}report.selected_region_resultant={regions:bends.map(b=>b.bend_id),axes:a,basis:'Vector sum of distinct selected wall regions on common time grid; diagnostic only, not additional FEA load.'};}
  const n=Math.min(256,Math.floor(2*target.length/5)),overlap=Math.floor(n/2),segments=1+Math.floor((target.length-n)/(n-overlap));
  if(n<16||segments<4||bends.length>8)report.coherence_observation=bends.length>8?'Unresolved: browser coherence limited to eight regions':'Unresolved: fewer than four usable Welch segments';
  else{report.coherence_observation={segments,resolution_hz:s.target_fs_hz/n,note:'Estimated magnitude-squared coherence; not statistical proof of coupling.'};
   for(let i=0;i<bends.length;i++)for(let j=i+1;j<bends.length;j++)for(let k=0;k<3;k++){const c=coherenceSpectrum(all[i][k],all[j][k],s.target_fs_hz,n);let max=-Infinity;for(let z=0;z<c.coherence.length;z++)if(c.frequency[z]>0&&c.frequency[z]<=s.lowpass_cutoff_hz&&finite(c.coherence[z]))max=Math.max(max,c.coherence[z]);if(max>.30)alerts.push({pair:bends[i].bend_id+'-'+bends[j].bend_id,axis:axes[k],max_coherence:round(max,3),segments,note:'Estimated coherence > 0.30: retain phase-preserved time history.'});}
  }
 }
 if(target.length*columns.length>LIMITS.values)fail('FEA export exceeds browser value quota');
 const csv=['time_s,'+columns.map(c=>c.name).join(',')];for(let i=0;i<target.length;i++)csv.push([target[i]-t0,...columns.map(c=>c.values[i])].map(String).join(','));
 const kind=raw.manifest.run_kind,xmlHead='<DynamicPipeLoads line_id="'+esc(spec.line_id)+'" run_kind="'+kind+'" fs_hz="'+s.target_fs_hz+'" burn_in_s="'+s.burn_in_s+'">';
 const inp=['** '+kind+'; NOT ENGINEERING QUALIFIED','** Browser R8 dynamic pipe forces (N), original case '+spec.line_id.replace(/[\r\n]/g,' '),'** Zero-mean fluctuating loads only; apply static mean in intended static load case. No rotational CLOAD.','** Place CLOAD cards in intended dynamic STEP; CSV is neutral, not a native CAESAR import.',...amp,...cload].join('\n')+'\n';
 return {report,files:{'browser-neutral-loads.csv':csv.join('\n')+'\n','browser-calculix-loads.inp':inp,'browser-neutral-loads.xml':xmlHead+xml.join('')+'</DynamicPipeLoads>\n'},samples:target.length};
}
export function analyzeRaw(bundle:RawBundle,s:Settings,progress:(n:number,total:number)=>void=()=>{}):Analysis{
 validateSpec(bundle.spec);checkSettings(s);progress(0,Math.max(1,bundle.spec.bends.length));
 const kind=bundle.spec.case_type;
 const result=kind==='deadleg_fip_les'?pressure(bundle,s):kind==='thermowell_viv_fsi'?thermowell(bundle,s):forces(bundle,s,progress);
 const report={...result.report,run_kind:bundle.manifest.run_kind,engineering_qualified:false,browser_provenance:{schema:'CFDEI-R8-browser-history/1',job_id:bundle.manifest.job_id,job_manifest_sha256:bundle.manifest.job_manifest_sha256,case_sha256:bundle.manifest.case_sha256,raw_archive_sha256:bundle.sha256,settings:s,method:'Existing Python signal contract transcription; no native execution or independent native authenticity.',limits:LIMITS,source_entries:bundle.manifest.entries,raw_segments:bundle.manifest.histories,constant_axis_guard:"Exact constant raw channels produce zero fluctuation, rather than numerical roundoff spectral peaks."}};
 const files:Record<string,string>={...result.files,'browser-history-report.json':JSON.stringify(report,null,2)+'\n'};
 if(Object.values(files).reduce((n,f)=>n+f.length,0)>64*1024**2)fail('Browser result export exceeds 64 MiB quota');
 progress(Math.max(1,bundle.spec.bends.length),Math.max(1,bundle.spec.bends.length));return {report,files,samples:result.samples};
}
