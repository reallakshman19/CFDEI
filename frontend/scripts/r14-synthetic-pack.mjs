// Test-only, explicitly fictional values. Never imported or seeded by the app.
import {headers} from '../src/workspace/catalogHeaders.ts';
import {storeZip} from '../src/engineering/nativeBundleZip.ts';
import {sha256} from '../src/workspace/catalog.ts';
const enc=new TextEncoder();
const quote=v=>'"'+String(v??'').replaceAll('"','""')+'"';
export function syntheticRows({rights='REDISTRIBUTABLE_VERIFIED',status='VERIFIED',version='0.1.0'}={}){
 const rows=Object.fromEntries(Object.keys(headers).map(k=>[k,[]]));
 rows.sources.push({source_id:'SYNTH-SOURCE',title:'SYNTHETIC TEST FIXTURE NOT ENGINEERING DATA',designation:'SYNTH',edition:'TEST-ONLY',publisher:'Synthetic fixture',source_type:'test',accessed_date:'2026-01-01',source_locator:'synthetic test',rights_status:rights,rights_basis:'Created solely for test; fictional values'});
 rows.pipe_schedules.push({schedule_id:'SYNTH-SCH',standard_designation:'SYNTHETIC NOT ASME',edition:'TEST-ONLY',nps:'SYNTH',dn:'100',schedule:'TEST',od_m:'0.1',wall_m:'0.005',id_m:'0.09',wall_basis:'fictional nominal wall',material_scope:'no material inference',source_status:status});
 for(const r of rows.pipe_schedules)for(const [k,v] of Object.entries(r))if(!['schedule_id','source_status'].includes(k))rows.field_provenance.push({table_name:'pipe_schedules',record_id:r.schedule_id,field_name:k,source_id:'SYNTH-SOURCE',locator:'test row '+k,original_value:v,original_unit:k.endsWith('_m')?'m':'label',normalized_value:v,normalized_unit:k.endsWith('_m')?'m':'label',derivation:k==='id_m'?'OD minus twice wall':'fictional test value',condition:'test only',review_status:'SOURCE_CHECKED'});
 return {rows,version};
}
export async function makePack(payload=syntheticRows()){
 const {rows,version}=payload,files=new Map(),manifest={schema:'CFDEI-catalog-source-pack/0.1',pack_id:'SYNTHETIC-TEST-ONLY',version,prepared_utc:'2026-01-01T00:00:00Z',source_repo:'reallakshman19/CFDEI',baseline_commit:'4daf4a0a94a72898bedad4cfda8922f75049717e',purpose:'SYNTHETIC TEST ONLY',engineering_qualified:false,files:[],rights_summary:{},known_gaps:[]};
 for(const [k,h] of Object.entries(headers)){
  const list=rows[k],bytes=enc.encode([h.join(','),...list.map(r=>h.map(c=>quote(r[c])).join(','))].join('\r\n')+'\r\n');
  files.set(k+'.csv',bytes);manifest.files.push({path:k+'.csv',bytes:bytes.length,sha256:await sha256(bytes),rows:list.length});
 }
 for(const n of ['README.md','QA_Report.md','validate_pack.py']){const bytes=enc.encode('Synthetic test only; not engineering data.');files.set(n,bytes);manifest.files.push({path:n,bytes:bytes.length,sha256:await sha256(bytes)});}
 files.set('manifest.json',enc.encode(JSON.stringify(manifest)));
 return {files,manifest,zip:storeZip(files)};
}
