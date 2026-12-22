import {readStoredZip} from '../nativeBundleZip.ts';
import type {ExpectedJob} from '../nativeBundle';
import {LIMITS} from './math.ts';
import type {Segment} from './parse.ts';
export type RawCase={case_type:'elbow_fit_des'|'stl_spool_des'|'deadleg_fip_les'|'thermowell_viv_fsi';line_id:string;dry_run:boolean;pipe_id_m:number;density_kg_m3:number;inlet_velocity_m_s:number;burn_in_s:number;target_fs_hz:number;lowpass_cutoff_hz:number;plant_rotation_deg:{rx_deg:number;ry_deg:number;rz_deg:number};dead_leg_spec?:{branch_length_m:number;sound_speed_m_s:number;junction_edge:string;geometry:string};thermowell_spec?:{insertion_length_m:number;root_od_m:number;tip_od_m:number;youngs_modulus_pa:number;endurance_limit_mpa:number};bends:{bend_id:string;patch_name:string;node_id:number;cof_r:number[]}[]};
type Entry={bytes:number;sha256:string};
type Manifest={schema:'CFDEI-R8-raw/1';job_id:string;job_manifest_sha256:string;case_sha256:string;case_type:RawCase['case_type'];run_kind:'SYNTHETIC_REGRESSION'|'EXTERNAL_NATIVE_UNVERIFIED';engineering_qualified:false;histories:Segment[];entries:Record<string,Entry>};
export type RawBundle={spec:RawCase;manifest:Manifest;files:Map<string,Uint8Array>;sha256:string};
const dec=new TextDecoder('utf-8',{fatal:true});
const fail=(s:string):never=>{throw Error(s);};
const object=(x:unknown):x is Record<string,unknown>=>!!x&&typeof x==='object'&&!Array.isArray(x);
const n=(x:unknown):x is number=>typeof x==='number'&&Number.isFinite(x);
const positive=(x:unknown)=>n(x)&&x>0;
const ident=(s:unknown)=>typeof s==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/.test(s);
export const sha=async(b:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new Uint8Array(b))),x=>x.toString(16).padStart(2,'0')).join('');
const parse=<T>(b:Uint8Array|undefined,l:string):T=>{if(!b)fail('Missing '+l);try{return JSON.parse(dec.decode(b));}catch{throw Error('Invalid '+l);}};
export function validateSpec(spec:RawCase){
 if(!object(spec)||!['elbow_fit_des','stl_spool_des','deadleg_fip_les','thermowell_viv_fsi'].includes(spec.case_type)||typeof spec.line_id!=='string'||typeof spec.dry_run!=='boolean'||spec.line_id.length>128||/[\x00-\x1f]/.test(spec.line_id))fail('Invalid raw job case');
 if(![spec.pipe_id_m,spec.density_kg_m3,spec.inlet_velocity_m_s,spec.target_fs_hz,spec.lowpass_cutoff_hz].every(positive)||!n(spec.burn_in_s)||spec.burn_in_s<0||!object(spec.plant_rotation_deg)||![spec.plant_rotation_deg.rx_deg,spec.plant_rotation_deg.ry_deg,spec.plant_rotation_deg.rz_deg].every(n))fail('Invalid raw job operating/processing fields');
 if(!Array.isArray(spec.bends)||!spec.bends.length||spec.bends.length>64||spec.bends.some(b=>!object(b)||!ident(b.bend_id)||!ident(b.patch_name)||!Number.isSafeInteger(b.node_id)||b.node_id<=0||!Array.isArray(b.cof_r)||b.cof_r.length!==3||!b.cof_r.every(n))||new Set(spec.bends.map(b=>b.bend_id)).size!==spec.bends.length||new Set(spec.bends.map(b=>b.node_id)).size!==spec.bends.length)fail('Invalid wall/node mapping');
 if(spec.case_type==='deadleg_fip_les'&&(!spec.dead_leg_spec||![spec.dead_leg_spec.branch_length_m,spec.dead_leg_spec.sound_speed_m_s].every(positive)))fail('Invalid dead-leg acoustic basis');
 if(spec.case_type==='thermowell_viv_fsi'&&(!spec.thermowell_spec||![spec.thermowell_spec.insertion_length_m,spec.thermowell_spec.root_od_m,spec.thermowell_spec.tip_od_m,spec.thermowell_spec.youngs_modulus_pa,spec.thermowell_spec.endurance_limit_mpa].every(positive)))fail('Invalid thermowell material/geometry basis');
 return spec;
}
export async function readRawArchive(buffer:ArrayBuffer,expected:ExpectedJob):Promise<RawBundle>{
 if(buffer.byteLength>LIMITS.bytes)fail('32 MiB raw ZIP quota');
 const files=readStoredZip(buffer),m=parse<Manifest>(files.get('raw-manifest.json'),'raw manifest'),j=expected.manifest;
 if(m?.schema!=='CFDEI-R8-raw/1'||m.job_id!==j.job_id||m.job_manifest_sha256!==expected.sha256||m.case_sha256!==j.case_sha256||m.case_type!==j.case_type||m.engineering_qualified!==false||m.run_kind!==(j.synthetic_requested?'SYNTHETIC_REGRESSION':'EXTERNAL_NATIVE_UNVERIFIED'))fail('Raw archive does not match original job identity or run kind');
 if(!object(m.entries)||Object.keys(m.entries).length!==files.size-1||!Array.isArray(m.histories)||m.histories.length<1||m.histories.length>LIMITS.segments||files.size!==m.histories.length+2)fail('Raw archive entry or segment quota mismatch');
 const caseBytes=files.get('case.json');if(!caseBytes||await sha(caseBytes)!==j.case_sha256)fail('Raw case custody mismatch');
 const spec=validateSpec(parse<RawCase>(caseBytes!,'raw case'));if(spec.case_type!==j.case_type||spec.line_id!==expected.lineId||spec.dry_run!==j.synthetic_requested)fail('Raw case identity mismatch');
 const wanted=new Set(['raw-manifest.json','case.json']);const force=spec.case_type==='elbow_fit_des'||spec.case_type==='stl_spool_des',regions=new Set(spec.bends.map(b=>b.bend_id));const keys=new Set<string>();
 for(const s of m.histories){if(!object(s)||typeof s.path!=='string'||!/^raw\/history-\d{3}\.txt$/.test(s.path)||wanted.has(s.path)||typeof s.source!=='string'||s.source.length>300||!n(s.start))fail('Invalid raw history descriptor');wanted.add(s.path);
  if(force? !['force','moment'].includes(s.kind)||typeof s.region!=='string'||!regions.has(s.region):spec.case_type==='deadleg_fip_les'?s.kind!=='pressure'||s.region!==null:s.kind!=='tip'||s.region!==null)fail('Raw history family/region mismatch');
  const key=s.kind+'|'+s.region+'|'+s.start;if(keys.has(key))fail('Duplicate restart descriptor');keys.add(key);}
 if(force&&spec.bends.some(b=>!m.histories.some(s=>s.kind==='force'&&s.region===b.bend_id))||spec.case_type==='thermowell_viv_fsi'&&m.histories.length!==1)fail('Missing force region or invalid tip history');
 if(files.size!==wanted.size||[...files.keys()].some(k=>!wanted.has(k)))fail('Unexpected raw archive entry');
 for(const [name,b] of files){if(name==='raw-manifest.json')continue;const e=m.entries[name];if(!object(e)||e.bytes!==b.length||typeof e.sha256!=='string'||await sha(b)!==e.sha256)fail('Raw history SHA-256/byte mismatch: '+name);}
 return {spec,manifest:m,files,sha256:await sha(new Uint8Array(buffer))};
}
