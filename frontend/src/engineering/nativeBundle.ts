import {nativePreflight,type NativeMeshRequest} from './nativePreflight';
import {nativeKitSha256} from './nativeKit.generated';
import {storeZip,readStoredZip} from './nativeBundleZip';
import {inspectLocalStl,validateLocalPorts,type LocalStl} from './nativeLocalStl';
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true});
const json=(x:unknown)=>enc.encode(JSON.stringify(x,null,2)+'\n');
const obj=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const validHash=(x:unknown)=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const num=(x:unknown)=>typeof x==='number'&&Number.isFinite(x);
const positive=(x:unknown)=>num(x)&&Number(x)>0;
const finiteVec=(x:unknown)=>Array.isArray(x)&&x.length===3&&x.every(num);
const safeId=(x:unknown)=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(x);
const safePatch=(x:unknown)=>typeof x==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,95}$/.test(x);
const bounded=(x:unknown,min:number,max:number)=>num(x)&&Number(x)>=min&&Number(x)<=max;
const int=(x:unknown,min:number,max:number)=>bounded(x,min,max)&&Number.isInteger(x);
const fail=(s:string):never=>{throw Error(s);};
export const familyArtifacts={elbow_fit_des:['psd_spectra.json','calculix_loads.inp','caesar_time_history.csv','neutral_loads.xml'],stl_spool_des:['psd_spectra.json','calculix_loads.inp','caesar_time_history.csv','neutral_loads.xml'],deadleg_fip_les:['fip_spl_report.json'],thermowell_viv_fsi:['viv_fatigue_report.json']} as const;
type Family=keyof typeof familyArtifacts;
type Entry={bytes:number;sha256:string};
type JobManifest={schema:'CFDEI-R7-job/1';job_id:string;case_type:Family;case_sha256:string;kit_sha256:string;stl_sha256:string|null;mpi_ranks:number;synthetic_requested:boolean;entries:Record<string,Entry>;browser_surface_qa?:ReturnType<typeof validateLocalPorts>};
export type ExpectedJob={manifest:JobManifest;sha256:string;lineId:string};
type ResultManifest={schema:'CFDEI-R7-result/1';job_id:string;job_manifest_sha256:string;case_sha256:string;case_type:Family;run_kind:'SYNTHETIC_REGRESSION'|'EXTERNAL_NATIVE_UNVERIFIED';engineering_qualified:false;mesh_qa:Record<string,unknown>;entries:Record<string,Entry>};
export type ImportedNative={manifest:ResultManifest;report:Record<string,unknown>;files:Map<string,Uint8Array>;archiveSha:string};
const sha=async(b:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(b))),x=>x.toString(16).padStart(2,'0')).join('');
function parse<T>(bytes:Uint8Array|undefined,label:string):T{if(!bytes||bytes.length>60*1024**2)fail('Missing/oversized '+label);try{return JSON.parse(dec.decode(bytes));}catch{throw Error('Invalid JSON: '+label);}}
async function fileEntries(files:Map<string,Uint8Array>){return Object.fromEntries(await Promise.all([...files].map(async([name,bytes])=>[name,{bytes:bytes.length,sha256:await sha(bytes)}])));}
async function verifiedEntries(files:Map<string,Uint8Array>,entries:unknown,manifestName:string){
 if(!obj(entries)||Object.keys(entries).length!==files.size-1||files.has(manifestName)===false)fail('Manifest entry count mismatch');
 for(const [name,b] of files){if(name===manifestName)continue;const e=(entries as Record<string,unknown>)[name];if(!obj(e)||!validHash(e.sha256)||e.bytes!==b.length||await sha(b)!==e.sha256)fail('Entry byte/hash mismatch: '+name);}
}
function checkRequest(raw:unknown,mpi:number,stl?:LocalStl){
 if(!obj(raw))fail('Invalid native request object');const spec=raw as Record<string,unknown>,family=spec.case_type as Family;
 if(!Object.prototype.hasOwnProperty.call(familyArtifacts,family)||typeof spec.line_id!=='string'||spec.line_id.length<1||spec.line_id.length>128||/[\x00-\x1f]/.test(spec.line_id)||typeof spec.dry_run!=='boolean'||!int(mpi,1,16))fail('Invalid family, line ID, run type or MPI ranks (1–16)');
 for(const k of ['pipe_id_m','density_kg_m3','viscosity_pa_s','inlet_velocity_m_s','sim_duration_s'])if(!positive(spec[k]))fail('Enter positive finite '+k);
 if(!bounded(spec.bend_radius_d,.500000001,10)||!bounded(spec.burn_in_s,0,Number(spec.sim_duration_s))||Number(spec.burn_in_s)>=Number(spec.sim_duration_s)||!bounded(spec.target_fs_hz,50,2000000)||!bounded(spec.lowpass_cutoff_hz,10,Number(spec.target_fs_hz)/2)||Number(spec.lowpass_cutoff_hz)>=Number(spec.target_fs_hz)/2||Number(spec.sim_duration_s)*Number(spec.target_fs_hz)>2000000)fail('Check bend radius, duration, burn-in, history quota and cutoff below Nyquist');
 if(['elbow_fit_des','stl_spool_des'].includes(family)&&Number(spec.sim_duration_s)<=.05)fail('FIT/spool duration must exceed 0.05 s');
 if(![null,'coarse','medium','fine'].includes(spec.mesh_profile as string|null)||typeof spec.run_precursor_rans!=='boolean'||typeof spec.capture_interface_windows!=='boolean')fail('Choose explicit mesh and run settings');
 const rot=spec.plant_rotation_deg;if(!obj(rot)||!['rx_deg','ry_deg','rz_deg'].every(k=>num(rot[k])))fail('Enter finite rotation angles');
 if(!Array.isArray(spec.bends)||!spec.bends.length||spec.bends.length>64)fail('At least one explicit wall/FEA mapping required');const bends=spec.bends as Record<string,unknown>[];
 if(bends.some(b=>!obj(b)||!safeId(b.bend_id)||!safePatch(b.patch_name)||!int(b.node_id,1,Number.MAX_SAFE_INTEGER)||!finiteVec(b.cof_r))||['bend_id','patch_name','node_id'].some(k=>new Set(bends.map(b=>b[k])).size!==bends.length))fail('Invalid or duplicate wall, bend ID or FEA node mapping');
 if(family!=='stl_spool_des'){
  if(stl)fail('STL must only accompany a spool case');
  const pf=nativePreflight(spec as unknown as NativeMeshRequest);if(pf?.issues.length)fail(pf.issues.join(' '));
  if(family==='thermowell_viv_fsi'){const t=spec.thermowell_spec;if(!obj(t)||!positive(t.youngs_modulus_pa)||Number(t.youngs_modulus_pa)<=1e9||!bounded(t.poisson_ratio,.00000001,.49999999)||!positive(t.solid_density_kg_m3)||Number(t.solid_density_kg_m3)<=500||!positive(t.endurance_limit_mpa)||Number(t.endurance_limit_mpa)<=10||!bounded(t.structural_damping_ratio,.00000001,.19999999)||!num(t.fillet_radius_m)||Number(t.fillet_radius_m)<0||!num(t.sensor_density_kg_m3)||Number(t.sensor_density_kg_m3)<0)fail('Invalid thermowell material data');}
  return undefined;
 }
 if(!stl||!obj(spec.stl_spool_spec)||spec.mesh_profile!==null)fail('Provide a local closed fluid-volume STL and explicit mappings');
 const c=spec.stl_spool_spec as Record<string,unknown>;
 if(!int(c.n_prism_layers,0,15)||!int(c.layer_grow_buffer,0,5)||!positive(c.first_layer_thickness_m)||Number(c.first_layer_thickness_m)<=1e-6||!bounded(c.expansion_ratio,1.000000001,1.5)||!int(c.cells_per_diameter,4,100)||!int(c.refinement_level,0,3))fail('Invalid STL mesh settings');
 return validateLocalPorts(stl!,c,Number(spec.pipe_id_m),bends.map(b=>String(b.patch_name)));
}
async function jobId(caseSha:string,kitSha:string,geometrySha:string|null,ranks:number){return sha(enc.encode('R7|'+caseSha+'|'+kitSha+'|'+(geometrySha??'-')+'|'+ranks));}
async function kit(){
 const url=new URL(import.meta.env.BASE_URL+'assets/cfdei-native-kit/kit.json',location.origin);
 const r=await fetch(url,{credentials:'omit',redirect:'error'});if(!r.ok||r.url!==url.href)fail('Pinned local execution kit unavailable; prepare offline app online first');const raw=new Uint8Array(await r.arrayBuffer());
 if(raw.length>2*1024**2||await sha(raw)!==nativeKitSha256)fail('Pinned execution kit hash mismatch');
 const parsed=parse<{schema:string;entries:Record<string,Entry&{base64:string}>}>(raw,'execution kit');if(parsed.schema!=='CFDEI-R7-kit/1'||!obj(parsed.entries))fail('Invalid execution kit');
 const files=new Map<string,Uint8Array>();for(const [name,e] of Object.entries(parsed.entries)){const bytes=Uint8Array.from(atob(e.base64),v=>v.charCodeAt(0));if(bytes.length!==e.bytes||await sha(bytes)!==e.sha256)fail('Execution kit entry hash mismatch: '+name);files.set(name,bytes);}
 files.set("kit-source.json",raw);return files;
}
export async function createNativeBundle(request:unknown,ranks:number,stlBuffer?:ArrayBuffer,stlParsed?:LocalStl){
 const spec=JSON.parse(JSON.stringify(request)) as Record<string,unknown>;
 const stl=stlBuffer?stlParsed??inspectLocalStl(stlBuffer):undefined;
 const qa=checkRequest(spec,ranks,stl);
 const files=await kit();let stlSha:string|null=null;
 if(stlBuffer){const bytes=new Uint8Array(stlBuffer);stlSha=await sha(bytes);const c=spec.stl_spool_spec as Record<string,unknown>;const {force_patch,additional_walls,...rest}=c;spec.stl_spool_spec={...rest,stl_filename:stlSha.slice(0,32)+'.stl'};files.set('geometry/fluid-volume.stl',bytes);}
 const caseBytes=json(spec);files.set('case.json',caseBytes);const caseSha=await sha(caseBytes);
 const manifest:JobManifest={schema:'CFDEI-R7-job/1',job_id:await jobId(caseSha,nativeKitSha256,stlSha,ranks),case_type:spec.case_type as Family,case_sha256:caseSha,kit_sha256:nativeKitSha256,stl_sha256:stlSha,mpi_ranks:ranks,synthetic_requested:Boolean(spec.dry_run),entries:await fileEntries(files),...(qa?{browser_surface_qa:qa}:{})};
 const m=json(manifest);files.set('job-manifest.json',m);return {bytes:storeZip(files),expected:{manifest,sha256:await sha(m),lineId:String(spec.line_id)} as ExpectedJob};
}
export async function readExpectedJob(buffer:ArrayBuffer):Promise<ExpectedJob>{
 const files=readStoredZip(buffer),raw=files.get('job-manifest.json'),m=parse<JobManifest>(raw,'job manifest');
 if(m?.schema!=='CFDEI-R7-job/1'||!Object.prototype.hasOwnProperty.call(familyArtifacts,m.case_type)||!validHash(m.case_sha256)||!validHash(m.kit_sha256)||!validHash(m.job_id)||!int(m.mpi_ranks,1,16)||typeof m.synthetic_requested!=='boolean'||!(m.stl_sha256===null||validHash(m.stl_sha256)))fail('Invalid job identity');
 await verifiedEntries(files,m.entries,'job-manifest.json');const source=files.get('kit-source.json');if(!source||await sha(source)!==m.kit_sha256)fail('Original execution kit hash mismatch');const kitMeta=parse<{schema:string;entries:Record<string,Entry>}>(source,'kit source');if(kitMeta.schema!=='CFDEI-R7-kit/1'||!obj(kitMeta.entries))fail('Invalid original execution kit');const names=new Set(['job-manifest.json','kit-source.json','case.json',...(m.stl_sha256?['geometry/fluid-volume.stl']:[]),...Object.keys(kitMeta.entries)]);if(names.size!==files.size||[...files.keys()].some(k=>!names.has(k)))fail('Unexpected original job entry');for(const [k,e] of Object.entries(kitMeta.entries)){const b=files.get(k);if(!b||b.length!==e.bytes||await sha(b)!==e.sha256)fail('Original kit entry mismatch: '+k);}const c=files.get('case.json'),g=files.get('geometry/fluid-volume.stl');const spec=parse<Record<string,unknown>>(c,'case');
 if(!c||await sha(c)!==m.case_sha256||(g?await sha(g):null)!==m.stl_sha256||spec.case_type!==m.case_type||spec.dry_run!==m.synthetic_requested||m.job_id!==await jobId(m.case_sha256,m.kit_sha256,m.stl_sha256,m.mpi_ranks)||typeof spec.line_id!=='string')fail('Job identity/case mismatch');
 return {manifest:m,sha256:await sha(raw!),lineId:spec.line_id as string};
}
export async function readNativeResult(buffer:ArrayBuffer,expected:ExpectedJob):Promise<ImportedNative>{
 const files=readStoredZip(buffer),m=parse<ResultManifest>(files.get('result-manifest.json'),'result manifest'),job=expected.manifest;
 if(m?.schema!=='CFDEI-R7-result/1'||m.job_id!==job.job_id||m.job_manifest_sha256!==expected.sha256||m.case_sha256!==job.case_sha256||m.case_type!==job.case_type||m.engineering_qualified!==false||m.run_kind!==(job.synthetic_requested?'SYNTHETIC_REGRESSION':'EXTERNAL_NATIVE_UNVERIFIED')||!obj(m.mesh_qa))fail('Result does not match original job identity, scope or run kind');
 if(job.synthetic_requested?m.mesh_qa.passed!==null:m.mesh_qa.passed!==true||!positive(m.mesh_qa.cells)||!positive(m.mesh_qa.min_volume_m3)||!bounded(m.mesh_qa.max_non_orthogonality_deg,0,65))fail('Missing or inconsistent mesh receipt');
 await verifiedEntries(files,m.entries,'result-manifest.json');
 const wanted=new Set(['result-manifest.json','deck-receipt.json',...familyArtifacts[m.case_type].map(x=>'exports/'+x)]);if(files.size!==wanted.size||[...files.keys()].some(k=>!wanted.has(k)))fail('Unexpected or missing result artifact');
 const deck=parse<Record<string,unknown>>(files.get('deck-receipt.json'),'deck receipt');if(deck.schema!=='CFDEI-R7-deck/1'||deck.job_id!==job.job_id||deck.native_mesh_executed!==false||!obj(deck.files)||!Object.keys(deck.files).length)fail('Deck receipt mismatch');
 const report=parse<Record<string,unknown>>(files.get('exports/'+familyArtifacts[m.case_type][0]),'report');if(!obj(report)||report.case_type!==job.case_type||report.line_id!==expected.lineId||report.run_kind!==m.run_kind||report.engineering_qualified!==false)fail('Report identity/provenance mismatch');
 return {manifest:m,report,files,archiveSha:await sha(new Uint8Array(buffer))};
}
