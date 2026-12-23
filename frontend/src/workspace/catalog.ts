import {headers} from './catalogHeaders.ts';
import {readCatalogZip} from './catalogZip.ts';
export type Table=keyof typeof headers;
export type Row=Record<string,string>;
export type Catalog={id:string;version:string;mode:'distributable'|'private'|'unspecified';sha256:string;tables:Record<Table,Row[]>;eligibleSchedules:string[];counts:Record<Table,number>;limitations:string[]};
const dec=new TextDecoder('utf-8',{fatal:true}),hex=/^[a-f0-9]{64}$/,id=/^[A-Za-z0-9][A-Za-z0-9_.:/-]{0,159}$/;
const cleanId=(s:unknown)=>typeof s==='string'&&id.test(s)&&!['__proto__','prototype','constructor'].includes(s);
export async function sha256(b:ArrayBuffer|Uint8Array|string){if(!crypto?.subtle)throw Error('Use HTTPS or localhost for SHA256 verification');const bytes=typeof b==='string'?new TextEncoder().encode(b):b instanceof Uint8Array?new Uint8Array(b):b;return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');}
const fail=(s:string):never=>{throw Error('Catalog: '+s);};
// RFC4180 with strict quoting, no formula execution, bounded rows and cells.
export function csv(text:string):string[][]{
 if(text.length>8*1024*1024)fail('CSV exceeds 8 MiB');
 const rows:string[][]=[];let row:string[]=[],cell='',state:'start'|'plain'|'quoted'|'closed'='start';
 const push=()=>{if(cell.length>12000||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(cell))fail('invalid CSV cell');row.push(cell);cell='';state='start';};
 const line=()=>{push();if(row.length>128||rows.length>=25001)fail('CSV row/column limit');rows.push(row);row=[];};
 for(let i=0;i<text.length;i++){const c=text[i];if(state==='quoted'){if(c==='"'){if(text[i+1]==='"'){cell+='"';i++;}else state='closed';}else cell+=c;continue;}
  if(c===','){push();continue;}if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]!=='\n')fail('bare CR');if(c==='\r')i++;line();continue;}
  if(state==='closed')fail('data after closing quote');if(c==='"'){if(state!=='start')fail('quote in unquoted field');state='quoted';continue;}state='plain';cell+=c;
 }
 if(state==='quoted')fail('unclosed CSV quote');if(cell.length||state!=='start'||row.length)line();return rows;
}
const keys=Object.keys(headers) as Table[];
const dataTables=keys.filter(k=>!['sources','field_provenance','conflicts','gaps'].includes(k));
const rights=['REDISTRIBUTABLE_VERIFIED','PRIVATE_REFERENCE_ONLY','RIGHTS_UNCLEAR'];
const status=['VERIFIED','DERIVED_VERIFIED','REFERENCE_ONLY','CONFLICT','MISSING'];
const verified=(r:Row)=>['VERIFIED','DERIVED_VERIFIED'].includes(r.source_status);
const num=(r:Row,k:string,options:{min?:number;pos?:boolean;integer?:boolean}={})=>{const raw=r[k];if(raw==='')return undefined;if(!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw))fail(k+' must be finite decimal');const n=Number(raw);if(!Number.isFinite(n)||options.pos&&n<=0||options.min!==undefined&&n<options.min||options.integer&&!Number.isSafeInteger(n))fail(k+' outside domain');return n;};
const bounds:Record<string,{phase:string;t:[number,number];p:[number,number]}>={Methane:{phase:'gas',t:[280,340],p:[1e5,4e6]},Nitrogen:{phase:'gas',t:[260,340],p:[1e5,3e6]},CarbonDioxide:{phase:'gas',t:[290,320],p:[1e5,2e6]},Water:{phase:'liquid',t:[285,345],p:[2e5,5e6]},Propane:{phase:'liquid',t:[280,320],p:[2e6,4e6]}};
const engineeringFields=(table:Table,row:Row)=>Object.keys(row).filter(k=>k!==headers[table][0]&&k!=='source_status'&&!(k==='fluid_id'&&table!=='fluids')&&row[k]!=='');
const numeric:Partial<Record<Table,string[]>>={pipe_schedules:['dn','od_m','wall_m','id_m'],material_properties:['value_si','temp_k','reference_temp_k'],fluids:['t_min_k','t_max_k','p_min_abs_pa','p_max_abs_pa'],fluid_states:['temp_k','pressure_abs_pa','density_kg_m3','viscosity_pa_s','sound_speed_m_s','molar_mass_kg_kmol','cp_j_kg_k','cv_j_kg_k','gamma'],fluid_saturation:['temp_k','p_vapor_abs_pa'],support_templates:['rate_n_m','gap_m','travel_m','load_n'],plant_operating_cases:['temp_k','pressure_abs_pa','density_kg_m3','viscosity_pa_s','sound_speed_m_s','velocity_m_s','mass_flow_kg_s','wave_speed_m_s']};
export async function validateCatalog(buffer:ArrayBuffer):Promise<Catalog>{
 const files=await readCatalogZip(buffer),manifestBytes=files.get('manifest.json');if(!manifestBytes)fail('manifest.json required');
 const m=JSON.parse(dec.decode(manifestBytes!));
 if(m.schema!=='CFDEI-catalog-source-pack/0.1'||!cleanId(m.pack_id)||typeof m.version!=='string'||!/^\d+\.\d+\.\d+(?:-[A-Za-z0-9.-]+)?$/.test(m.version)||m.engineering_qualified!==false||!Array.isArray(m.files)||!m.prepared_utc||!Number.isFinite(Date.parse(m.prepared_utc))||m.source_repo!=='reallakshman19/CFDEI'||!(/^[a-f0-9]{40}$/).test(m.baseline_commit)||typeof m.purpose!=='string'||!m.purpose.trim()||!m.rights_summary||typeof m.rights_summary!=='object'||Array.isArray(m.rights_summary)||!Array.isArray(m.known_gaps))fail('unsupported manifest/version/qualification');
 const mode=m.rights_summary?.mode==='private'?'private':m.rights_summary?.mode==='distributable'?'distributable':'unspecified';
 const listed=new Set<string>();
 for(const f of m.files){if(!f||typeof f.path!=='string'||f.path==='manifest.json'||listed.has(f.path)||!hex.test(f.sha256)||!Number.isSafeInteger(f.bytes)||f.bytes<0)fail('manifest entry');
  const bytes=files.get(f.path);if(!bytes||bytes.length!==f.bytes||await sha256(bytes)!==f.sha256)fail('manifest hash/size mismatch '+f.path);listed.add(f.path);
 }
 if(files.size!==listed.size+1)fail('unlisted payload');
 for(const n of listed)if(!keys.some(k=>n===k+'.csv')&&!['README.md','QA_Report.md','validate_pack.py'].includes(n)&&!/^assets\/[A-Za-z0-9_.-]+\.(uxml|xml|stl)$/i.test(n))fail('unsupported payload '+n);
 for(const n of ['README.md','QA_Report.md','validate_pack.py'])if(!listed.has(n))fail('missing '+n);
 const tables={} as Record<Table,Row[]>,counts={} as Record<Table,number>;
 const maps={} as Record<Table,Map<string,Row>>;
 for(const k of keys){
  const f=files.get(k+'.csv');if(!f)fail('missing '+k+'.csv');const parsed=csv(dec.decode(f!));const head=parsed.shift();
  if(JSON.stringify(head)!==JSON.stringify(headers[k]))fail('exact header mismatch '+k);
  const mf=m.files.find((x:{path:string})=>x.path===k+'.csv');if(mf.rows!==parsed.length)fail('manifest row count '+k);
  const map=new Map<string,Row>();tables[k]=parsed.map((cells,i)=>{
   if(cells.length!==headers[k].length)fail(k+' column count row '+(i+2));
   if(cells.some(v=>/^\s*[=@]/.test(v)))fail('formula-like CSV cell '+k);const r=Object.fromEntries(headers[k].map((h,j)=>[h,cells[j]]));if(['field_provenance','conflicts','gaps'].includes(k)&&r.table_name)r.table_name=r.table_name.replace(/\.csv$/,'');const key=k==='field_provenance'?[r.table_name,r.record_id,r.field_name,r.source_id,r.locator].join('\u001f'):cells[0];
   if(k!=='field_provenance'&&!cleanId(key)||map.has(key))fail(k+' duplicate/invalid ID '+cells[0]);map.set(key,r);
   if(dataTables.includes(k)&&!status.includes(r.source_status))fail(k+' invalid source status');
   for(const n of numeric[k]??[])num(r,n,{pos:!['gap_m','travel_m','load_n','velocity_m_s','mass_flow_kg_s','value_si'].includes(n),integer:n==='dn',min:['gap_m','travel_m','rate_n_m','velocity_m_s','mass_flow_kg_s'].includes(n)?0:undefined});
   return r;
  });maps[k]=map;counts[k]=parsed.length;
 }
 const ref=(table:Table,key:string,optional=false)=>{if(optional&&!key)return;if(!maps[table].has(key))fail('orphan '+table+' reference '+key);};
 const provenance=new Map<string,Row[]>();
 for(const r of tables.sources){if(!rights.includes(r.rights_status)||!r.title||!r.edition||!r.publisher||!r.source_locator||!r.rights_basis||!Number.isFinite(Date.parse(r.accessed_date))||r.sha256&&!hex.test(r.sha256))fail('source identity/rights '+r.source_id);}
 for(const r of tables.field_provenance){if(!dataTables.includes(r.table_name as Table)||!cleanId(r.record_id)||!r.locator||!['INDEPENDENT_CHECKED','SOURCE_CHECKED','UNVERIFIED','CONFLICT'].includes(r.review_status))fail('invalid field provenance');const t=r.table_name as Table;ref(t,r.record_id);ref('sources',r.source_id);if(!(headers[t] as readonly string[]).includes(r.field_name))fail('unknown provenance field');const key=[t,r.record_id,r.field_name].join('|');const row=maps[t].get(r.record_id)!;if(r.normalized_value!==row[r.field_name])fail('provenance normalized value mismatch '+key);provenance.set(key,[...(provenance.get(key)??[]),r]);}
 const approved=(t:Table,r:Row,k:string)=>{const records=provenance.get([t,r[headers[t][0]],k].join('|'))??[];return records.length>0&&records.every(x=>['SOURCE_CHECKED','INDEPENDENT_CHECKED'].includes(x.review_status)&&maps.sources.get(x.source_id)?.rights_status==='REDISTRIBUTABLE_VERIFIED');};
 for(const t of dataTables)for(const r of tables[t])if(verified(r))for(const k of engineeringFields(t,r)){const records=provenance.get([t,r[headers[t][0]],k].join('|'));if(!records?.length||!records.some(x=>['SOURCE_CHECKED','INDEPENDENT_CHECKED'].includes(x.review_status)))fail('missing checked field evidence '+t+'/'+r[headers[t][0]]+'/'+k);}
 for(const r of tables.pipe_schedules){let a=num(r,'od_m',{pos:true}),w=num(r,'wall_m',{pos:true}),d=num(r,'id_m',{pos:true});if(a!==undefined&&w!==undefined&&(a<=2*w||d!==undefined&&Math.abs(a-2*w-d)>1e-10))fail('physical bore mismatch '+r.schedule_id);if(verified(r)&&(!r.nps||!r.schedule||!r.standard_designation||!r.edition||!r.wall_basis||a===undefined||w===undefined||d===undefined))fail('verified schedule missing basis/dimensions');}
 const properties=new Set<string>();for(const r of tables.material_properties){ref('material_grades',r.material_id);const units:Record<string,string>={young_modulus:'Pa',solid_density:'kg/m3',poisson_ratio:'1',thermal_expansion:'1/K'};if(units[r.property_key]!==r.unit_si)fail('property key/unit');const v=num(r,'value_si');if(v!==undefined&&(['young_modulus','solid_density'].includes(r.property_key)&&v<=0||r.property_key==='poisson_ratio'&&(v<=-1||v>=.5)))fail('material property domain');const k=[r.material_id,r.property_key,r.temp_k,r.reference_temp_k,r.condition,r.property_basis].join('|');if(properties.has(k))fail('duplicate material condition/property');properties.add(k);if(verified(r)&&(v===undefined||!r.property_basis||/curve/i.test(r.property_basis)&&!r.temp_k))fail('material basis missing');}
 for(const r of tables.fluids){const b=bounds[r.fluid_id];if(verified(r)&&(!b||r.declared_phase!==b.phase||!/^pure(?:[- ](?:fluid|component|single component))?$/i.test(r.composition_basis)||Number(r.t_min_k)!==b.t[0]||Number(r.t_max_k)!==b.t[1]||Number(r.p_min_abs_pa)!==b.p[0]||Number(r.p_max_abs_pa)!==b.p[1]))fail('fluid qualified domain mismatch');}
 for(const r of tables.fluid_states){ref('fluids',r.fluid_id);const b=bounds[r.fluid_id];if(verified(r)&&(!b||r.phase!==b.phase||Number(r.temp_k)<b.t[0]||Number(r.temp_k)>b.t[1]||Number(r.pressure_abs_pa)<b.p[0]||Number(r.pressure_abs_pa)>b.p[1]||['temp_k','pressure_abs_pa','density_kg_m3','viscosity_pa_s','sound_speed_m_s','molar_mass_kg_kmol','model_version'].some(x=>!r[x])))fail('fluid state outside qualified envelope or incomplete');}
 for(const r of tables.fluid_saturation){ref('fluids',r.fluid_id);const b=bounds[r.fluid_id];if(verified(r)&&(!b||b.phase!=='liquid'||!r.temp_k||Number(r.temp_k)<b.t[0]||Number(r.temp_k)>b.t[1]||!r.p_vapor_abs_pa||!r.model_version))fail('saturation point outside domain');}
 for(const r of tables.fluid_states)if(verified(r)){const sat=tables.fluid_saturation.find(s=>verified(s)&&s.fluid_id===r.fluid_id&&Number(s.temp_k)===Number(r.temp_k));if(sat&&r.phase==='liquid'&&Number(r.pressure_abs_pa)<1.1*Number(sat.p_vapor_abs_pa))fail('liquid state lacks saturation margin');}
 for(const r of tables.support_templates){if(verified(r)&&(!r.kind||!['GLOBAL','PIPE','UNRESOLVED'].includes(r.frame)||r.unilateral_capability&&!['true','false'].includes(r.unilateral_capability)||r.rate_n_m&&(!r.manufacturer||!r.model||!r.size||!r.condition)))fail('support basis');}
 for(const r of tables.plant_lines){ref('pipe_schedules',r.schedule_id,true);ref('material_grades',r.material_id,true);ref('geometry_assets',r.asset_id,true);}
 for(const r of tables.plant_operating_cases)ref('plant_lines',r.line_id);
 for(const n of listed)if(n.startsWith('assets/')&&!tables.geometry_assets.some(r=>'assets/'+r.file_name===n))fail('unreferenced geometry payload '+n);
 const missingGeometry:string[]=[];
 for(const r of tables.geometry_assets){if(!['UXML','XML','STL'].includes(r.format.toUpperCase())||!hex.test(r.sha256)||!r.file_name||!r.revision)fail('geometry asset metadata');const bytes=files.get('assets/'+r.file_name);if(bytes&&await sha256(bytes)!==r.sha256)fail('geometry asset checksum');if(!bytes)missingGeometry.push(r.asset_id);}
 if(mode==='distributable'){for(const t of dataTables)for(const r of tables[t]){if(!verified(r)||!engineeringFields(t,r).every(k=>approved(t,r,k)))fail('distributable rights firewall '+t+'/'+r[headers[t][0]]);}}
 for(const r of tables.conflicts){if(!dataTables.includes(r.table_name as Table)||!(headers[r.table_name as Table] as readonly string[]).includes(r.field_name))fail('conflict table/field');ref('sources',r.source_id_1);ref('sources',r.source_id_2);if(mode==='distributable'&&[r.source_id_1,r.source_id_2].some(k=>maps.sources.get(k)?.rights_status!=='REDISTRIBUTABLE_VERIFIED'))fail('distributable conflicts contain restricted source values; segregate privately');}
 const eligibleSchedules=mode==='private'?[]:tables.pipe_schedules.filter(r=>['od_m','wall_m','id_m'].every(k=>{const e=provenance.get(['pipe_schedules',r.schedule_id,k].join('|'))??[];return e.length>0&&e.length<=30&&e.every(x=>x.normalized_unit==='m'&&x.locator.length<=1000&&!/[\u0000-\u001f\u007f]/.test(x.locator)&&!!x.original_value&&!!x.original_unit&&[maps.sources.get(x.source_id)?.title,maps.sources.get(x.source_id)?.edition].every(v=>typeof v==='string'&&v.length<=1000&&!/[\u0000-\u001f\u007f]/.test(v)));})&&verified(r)&&!tables.conflicts.some(c=>c.table_name==='pipe_schedules'&&c.record_key===r.schedule_id)&&engineeringFields('pipe_schedules',r).every(k=>approved('pipe_schedules',r,k))).map(r=>r.schedule_id);
 return {id:m.pack_id,version:m.version,mode,sha256:await sha256(buffer),tables,eligibleSchedules,counts,limitations:['Structural, hash and field-evidence checks only; source claims and rights must be independently reviewed.','Only explicit FIT schedule dimensions, nominal thermowell parent context and reviewed SBC and transient nominal sections may be proposed. Material, fluid, support and plant records are review-only pending domain approval; no automatic transfer or defaults.','Private or unclear rights and conflicting candidates cannot be adopted.',...missingGeometry.map(id=>'Geometry asset '+id+': metadata only; payload absent, not verified or adoptable.')]};
}
