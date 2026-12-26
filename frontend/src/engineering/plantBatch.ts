import {thermowellLabel} from "./thermowellMethod.ts";
import {csvCell} from './csvSafe.ts';
export {csvCell} from './csvSafe.ts';
import {checkFluidState,type FluidState,type FluidAdoption} from './fluidAdoption.ts';
import {profiles} from './profiles.ts';
import type {FieldValues,EngineeringResult} from './values.ts';
import {methodRevision} from './project.ts';
export const BATCH_METHODS=['FIT','FIP_EI','TW_EI','AIV','TRANS','CAV_FLASH','SBC'] as const;
export type BatchMethod=typeof BATCH_METHODS[number];
export const BATCH_LIMITS={fileBytes:5*1024*1024,expandedBytes:16*1024*1024,rows:500,columns:128,cells:64000,cellChars:4000,cases:2000} as const;
export type TableRow={number:number;cells:string[];formulaColumns?:number[];cellErrors?:number[]};
export type BatchSource={filename:string;format:'csv'|'xlsx';sha256:string;bytes:number;sheet?:string};
export type BatchCase={id:string;row:number;lineId:string;method:BatchMethod|null;inputs:FieldValues;propertySource:string;notes:string[];error?:string;fluidRequest?:FluidState;fluidAdoption?:FluidAdoption;effectiveInputs?:FieldValues};
export type BatchPlan={source:BatchSource;schema:'method-rows'|'legacy-line-list';rows:number;cases:BatchCase[];notes:string[]};
export type BatchStatus='PENDING'|'ASSESSED'|'PARTIAL'|'UNASSESSED'|'INVALID'|'CANCELLED';
export type BatchReceipt={case:BatchCase;status:BatchStatus;result?:EngineeringResult;error?:string;solveMs?:number};
export const metric:Record<BatchMethod,string>={FIT:'governing_lof',FIP_EI:'lof',TW_EI:'lof',AIV:'source_pwl_db',TRANS:'joukowsky_dp_pa',CAV_FLASH:'lof',SBC:'lof'};
const secondary:Record<BatchMethod,string[]>={FIT:['support','rho_v2_pa'],FIP_EI:['acoustic_hz'],TW_EI:['mounted_frequency_hz'],AIV:['ideal_nozzle','pressure_ratio'],TRANS:['fast_force_n'],CAV_FLASH:['physical_regime','disposition','down_minus_vapor_pa'],SBC:['nominal_stress_pa','first_rayleigh_hz']};
const present=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)||typeof v==='string'&&v!==''&&v!=='UNASSESSED';
const validResult=(r:EngineeringResult)=>Object.values(r.values).every(v=>v===null||typeof v==='string'||typeof v==='number'&&Number.isFinite(v));
export function receipt(c:BatchCase,result?:EngineeringResult,error?:string,solveMs?:number):BatchReceipt{
 if(c.error||error)return {case:c,status:'INVALID',error:c.error??error,solveMs};
 if(!result||!c.method)return {case:c,status:'PENDING'};
 if(!validResult(result))return {case:c,status:'INVALID',error:'Model returned a nonfinite scalar; not assessed',solveMs};
 if(c.method==='TRANS'&&result.values.phase_disposition!=='WITHIN_DECLARED_LIQUID_PHASE_BOUND')return {case:c,status:result.values.phase_disposition==='DOMAIN_INVALID'?'INVALID':'PARTIAL',result,solveMs};
 const assessed=typeof result.values[metric[c.method]]==='number';
 return {case:c,status:assessed?'ASSESSED':secondary[c.method].some(k=>present(result.values[k]))?'PARTIAL':'UNASSESSED',result,solveMs};
}
export function statusSummary(rows:BatchReceipt[]){return Object.fromEntries((['PENDING','ASSESSED','PARTIAL','UNASSESSED','INVALID','CANCELLED'] as const).map(s=>[s,rows.filter(r=>r.status===s).length]));}
export function batchReceipt(plan:BatchPlan,rows:BatchReceipt[]){return {schema:'CFDEI-local-plant-batch/1',methodRevision,source:plan.source,layout:plan.schema,sourceRows:plan.rows,totalCases:plan.cases.length,summary:statusSummary(rows),notes:plan.notes,results:rows};}
export function batchCsv(plan:BatchPlan,rows:BatchReceipt[]){return [ ['source_sha256','source_file','sheet','row','case_id','line_id','method','status','metric','value','basis','source','warnings','error','inputs_json','result_json','fluid_request_json','fluid_adoption_json','effective_inputs_json'],...rows.map(r=>[plan.source.sha256,plan.source.filename,plan.source.sheet??'',r.case.row,r.case.id,r.case.lineId,r.case.method??'',r.status,r.case.method?metric[r.case.method]:'',r.case.method?r.result?.values[metric[r.case.method]]:null,r.result?.values.governing_basis??r.result?.values.basis??thermowellLabel(r.case.method)??'',r.case.propertySource,[...r.case.notes,...(r.result?.warnings??[])].join(' | '),r.error??'',JSON.stringify(r.case.inputs),JSON.stringify(r.result?.values??{}),JSON.stringify(r.case.fluidRequest??null),JSON.stringify(r.case.fluidAdoption??null),JSON.stringify(r.case.effectiveInputs??null)])].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';}
const normalize=(s:string)=>s.trim().toLowerCase().replace(/[^a-z0-9]/g,'');
const decimal=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
function scalar(value:string,label:string):number {if(!decimal.test(value)||!Number.isFinite(Number(value)))throw Error(`${label}: enter a finite decimal value`);return Number(value);}
function strValue(v:string,label:string):string {if(v.length>BATCH_LIMITS.cellChars)throw Error(`${label}: cell exceeds limit`);return v;}
export function parseCsv(text:string):TableRow[]{
 text=text.replace(/^\uFEFF/,'');const out:TableRow[]=[];let row:string[]=[],cell='',quoted=false,closed=false,line=1,start=1,at=0;
 const push=()=>{if(cell.length>BATCH_LIMITS.cellChars)throw Error('CSV cell exceeds length limit');row.push(cell);cell='';closed=false;if(row.length>BATCH_LIMITS.columns)throw Error('CSV column limit exceeded');};
 const end=()=>{push();if(row.some(x=>x.trim())){out.push({number:start,cells:row});if(out.length>BATCH_LIMITS.rows+1)throw Error('CSV row limit exceeded');}row=[];start=line+1;};
 while(at<text.length){const ch=text[at++];if(quoted){if(ch==='"'){if(text[at]==='"'){cell+='"';at++;}else{quoted=false;closed=true;}}else{cell+=ch;if(ch==='\n')line++;}continue;}
  if(ch==='"'){if(cell!==''||closed)throw Error(`Malformed quote on CSV line ${line}`);quoted=true;continue;}
  if(ch===','){push();continue;}let newline=ch==='\r'||ch==='\n';if(newline){if(ch==='\r'&&text[at]==='\n')at++;end();line++;continue;}
  if(closed)throw Error(`Unexpected text after quoted CSV cell on line ${line}`);cell+=ch;if(cell.length>BATCH_LIMITS.cellChars)throw Error('CSV cell exceeds length limit');
 }
 if(quoted)throw Error('Unterminated quoted CSV field');if(cell!==''||row.length||closed)end();return out;
}
const metadata=['case_id','line_id','method','phase','fluid_property_source','input_source','notes','property_mode','property_fluid','property_temperature_k','property_pressure_mpa_abs'];
export const batchHeaders=[...new Set([...metadata,...BATCH_METHODS.flatMap(m=>profiles[m].fields.map(f=>f.key))])];
const canonical=new Map(batchHeaders.map(x=>[normalize(x),x]));
const aliases:Record<string,string[]>={line_id:['line_id','line_number','tag','line'],phase:['fluid_type','phase','service'],density_kg_m3:['density_kg_m3'],viscosity_pa_s:['viscosity_pa_s'],sound_m_s:['sound_speed_m_s','sound_m_s'],molar_mass_kg_kmol:['molar_mass_kg_kmol'],fluid_property_source:['fluid_property_source'],id_m:['pipe_id_m','id_m','internal_diameter_m'],id_mm:['pipe_id_mm','id_mm','internal_diameter_mm'],wall_m:['wall_thickness_m','wt_m','thickness_m'],wall_mm:['wall_thickness_mm','wt_mm','thickness_mm'],span_m:['span_length_m','span_m'],support:['support_class','support','stiffness'],mass_flow_kg_s:['mass_flow_kg_s','flow_kg_s','mdot_kg_s'],velocity_m_s:['fit_velocity_m_s','velocity_m_s','fluid_velocity_m_s'],fn_hz:['fit_natural_frequency_hz','natural_frequency_hz','fn_hz'],fn_rpm:['fit_natural_frequency_rpm','natural_frequency_rpm','fn_rpm'],flow_basis:['fit_flow_basis','flow_basis'],dead_length:['dead_leg_length_m','dead_leg_l_m','stub_length_m'],dead_id:['dead_leg_id_m','stub_id_m'],dead_id_mm:['dead_leg_id_mm','stub_id_mm'],p1:['valve_p1_bara','p1_bara','upstream_p_bara'],p2:['valve_p2_bara','p2_bara','downstream_p_bara'],temp_c:['temp_c','temperature_c','tc'],sonic:['sonic_at_branch'],tw_length:['tw_length_mm','tw_insertion_length_mm'],tw_root:['tw_root_od_mm'],tw_tip:['tw_tip_od_mm'],tw_bore:['tw_bore_id_mm'],tw_step:['tw_step_length_mm'],tw_young:['tw_youngs_modulus_pa'],tw_rho:['tw_solid_density_kg_m3'],tw_shape:['tw_shape'],tw_schedule:['tw_parent_schedule','parent_schedule'],tw_gussets:['tw_gussets','gussets'],eos:['eos'],composition:['composition_json','composition'],phase_basis:['multiphase_flow_basis_json'],gas_mass_kg_s:['gas_mass_kg_s'],gas_density_kg_m3:['gas_density_kg_m3'],liquid_mass_kg_s:['liquid_mass_kg_s'],liquid_density_kg_m3:['liquid_density_kg_m3']};
const aliasIndex=new Map(Object.entries(aliases).flatMap(([key,arr])=>arr.map(a=>[normalize(a),key] as const)));
const lookup=(map:Map<string,string>,name:string)=>map.get(name)?.trim()||undefined;
const requirePhase=(method:BatchMethod,phase:string|undefined)=>{
 if(method==='SBC')return;
 const allowed=method==='FIT'?['gas','liquid','multiphase']:method==='FIP_EI'||method==='AIV'?['gas']:method==='TRANS'||method==='CAV_FLASH'?['liquid']:['gas','liquid'];
 if(!phase||!allowed.includes(phase))throw Error(`${method}: explicitly declare phase (${allowed.join(' / ')}) for this screening method`);
};
const enumText=(s:string)=>s.toLowerCase().replace(/\s+/g,'_').replace(/-/g,'_');
const methodMap:Record<string,BatchMethod>={FIT:'FIT',FIP:'FIP_EI',FIP_EI:'FIP_EI',TW:'TW_EI',TW_EI:'TW_EI',THERMOWELL:'TW_EI',AIV:'AIV',TRANS:'TRANS',TRANSIENTS:'TRANS',CAV_FLASH:'CAV_FLASH',SBC:'SBC'};
export function planBatch(source:BatchSource,table:TableRow[]):BatchPlan{
 if(table.length<2)throw Error('Select a header row and at least one nonblank data row');if(table.length>BATCH_LIMITS.rows+1)throw Error('Row limit exceeded');
 const header=table[0];if(header.formulaColumns?.length||header.cellErrors?.length)throw Error('Formula headers are not allowed');if(header.cells.length>BATCH_LIMITS.columns)throw Error('Column limit exceeded');
 const names=header.cells.map(normalize);if(names.some(x=>!x)||new Set(names).size!==names.length)throw Error('Blank or duplicate normalized column names');
 const typed=names.includes('method');if(!typed&&['property_mode','property_fluid','property_temperature_k','property_pressure_mpa_abs'].some(k=>names.includes(normalize(k))))throw Error('Pure-fluid property columns require explicit method rows; no legacy fallback.');const schema=typed?'method-rows':'legacy-line-list';
 const index=typed?canonical:aliasIndex;const columns=names.map(n=>index.get(n));const unknown=header.cells.filter((_,i)=>!columns[i]);
 if(typed&&unknown.length)throw Error('Unknown method-row headers: '+unknown.join(', '));
 if(!columns.includes('line_id'))throw Error('Include line_id (legacy Line_ID/Line_Number/Tag/Line accepted)');
 const notes=typed?['One row is one explicit screening case. All numerical columns use the displayed SI units; FIT US values are not accepted in batch.']:['Legacy line list: FIT for every line; FIP, AIV and thermowell only if relevant columns contain values. No EOS, composition or GVF calculation. Use method rows for transients, cavitation and small-bore.'];
 if(unknown.length)notes.push('Legacy columns not mapped locally: '+unknown.join(', '));
 const cases:BatchCase[]=[];
 for(const row of table.slice(1)){
  if(row.cells.length>header.cells.length&&row.cells.slice(header.cells.length).some(x=>x.trim())){cases.push({id:`row-${row.number}`,row:row.number,lineId:'',method:null,inputs:{},propertySource:'',notes:[],error:'Row contains values beyond the header'});continue;}
  const mapped=new Map<string,string>();let rowError='';
  for(let j=0;j<columns.length;j++){const k=columns[j],v=(row.cells[j]??'').trim();if(!k||!v)continue;if(mapped.has(k)&&mapped.get(k)!==v)rowError=`Conflicting aliases for ${k}`;mapped.set(k,v);}
  const get=(key:string)=>lookup(mapped,key);const lineId=get('line_id')??'';const explicitId=get('case_id');const propertySource=get('fluid_property_source')??get('input_source')??'Entered values; external provenance not supplied';
  if(!lineId||lineId.length>200)rowError='Missing or overlong line identifier';if(row.cellErrors?.length)rowError="Spreadsheet error/date cell(s); enter explicit scalar data";if(row.formulaColumns?.length)rowError='Formula cell(s) present; paste explicit values rather than cached formulas';
  const phase=get('phase')?.toLowerCase();const rowNotes=[...(get('notes')?[get('notes')!]:[]),...(typed||!(get('eos')||get('composition')||get('phase_basis'))?[]:['EOS/composition/legacy phase-basis text ignored; only explicitly entered property values are used.'])];
  const chosen=typed?[methodMap[(get('method')??'').toUpperCase().replace(/[ /-]+/g,'_')]??null]:['FIT',...(get('dead_length')||get('dead_id')||get('dead_id_mm')?['FIP_EI']:[]),...(get('p1')||get('p2')?['AIV']:[]),...(get('tw_length')||get('tw_root')||get('tw_tip')?['TW_EI']:[])] as (BatchMethod|null)[];
  for(const method of chosen){const id=explicitId??`row-${row.number}-${method??'unknown'}`;const item:BatchCase={id,row:row.number,lineId,method,inputs:{},propertySource,notes:[...rowNotes]};cases.push(item);
   try{
    if(rowError)throw Error(rowError);if(!method)throw Error('Select a supported screening method: '+BATCH_METHODS.join(', '));if(id.length>200)throw Error('Case ID exceeds limit');requirePhase(method,phase);
    if(typed){const fields=profiles[method].fields;const permitted=new Set([...metadata,...fields.map(f=>f.key)]);for(const key of mapped.keys())if(!permitted.has(key))throw Error(`Unexpected nonblank ${key} for ${method}; separate the cases`);
     for(const f of fields){const v=get(f.key);if(!v)continue;item.inputs[f.key]=f.options||f.key==='source'||f.key==='phase_property_basis'?strValue(v,f.key):scalar(v,f.key);if(f.options&&!f.options.includes(v))throw Error(`${f.key}: select ${f.options.join(' / ')}`);}
     if(method==='FIT'){if(item.inputs.units&&item.inputs.units!=='SI')throw Error('Batch geometry and fluid columns are SI only');item.inputs.units='SI';item.inputs.phase=phase;item.inputs.source=String(item.inputs.source??propertySource);}
     const mode=get('property_mode');const fluid=get('property_fluid'),temp=get('property_temperature_k'),pressure=get('property_pressure_mpa_abs');
     if(mode&&mode!=='manual'&&mode!=='coolprop-pure')throw Error('property_mode must be manual or coolprop-pure');
     if(mode==='coolprop-pure'){
       if(!fluid||!temp||!pressure)throw Error('Opted-in row requires property_fluid, property_temperature_k, property_pressure_mpa_abs');
       const state={fluid,phase:phase as FluidState['phase'],T_K:scalar(temp,'property_temperature_k'),P_MPa_abs:scalar(pressure,'property_pressure_mpa_abs')};
       checkFluidState(method,item.inputs,state);item.fluidRequest=state;
     }else if(fluid||temp||pressure)throw Error('Property state requires explicit property_mode=coolprop-pure; no inferred EOS.');

    }else{
     const num=(k:string)=>get(k)===undefined?undefined:scalar(get(k)!,k);const mm=(k:string)=>num(k)===undefined?undefined:num(k)!/1000;
     const reconcile=(metres:string,millimetres:string)=>{const m=num(metres),m2=mm(millimetres);if(m!==undefined&&m2!==undefined&&Math.abs(m-m2)>1e-8*Math.max(Math.abs(m),Math.abs(m2),1e-12))throw Error(`${metres} and ${millimetres} disagree`);return m??m2;};
     const D=()=>reconcile('id_m','id_mm');const rho=()=>num('density_kg_m3');const mass=()=>num('mass_flow_kg_s');
     const velocity=()=>{const v=num('velocity_m_s'),m=mass();if(m===undefined)return v;const d=D(),r=rho();if(v!==undefined&&(d===undefined||r===undefined))return v;if(d===undefined||r===undefined||d<=0||r<=0)throw Error('Deriving velocity from mass flow requires positive explicit pipe ID and density');const calc=4*m/(Math.PI*r*d*d);if(v!==undefined&&Math.abs(v-calc)>1e-4*Math.max(Math.abs(v),Math.abs(calc),1e-12)){const basis=get('flow_basis');if(!['velocity','mass_flow'].includes(basis??''))throw Error('Velocity and mass flow conflict; declare flow_basis');return basis==='velocity'?v:calc;}return v??calc;};
     if(method==='FIT'){const d=D(),w=reconcile('wall_m','wall_mm');item.inputs={units:'SI',phase,od_m:d!==undefined&&w!==undefined?d+2*w:undefined,id_m:d,wall_m:w,span_m:num('span_m'),support:get('support')?enumText(get('support')!):undefined,density_kg_m3:rho(),viscosity_pa_s:num('viscosity_pa_s'),velocity_m_s:num('velocity_m_s'),mass_flow_kg_s:mass(),flow_basis:get('flow_basis')?enumText(get('flow_basis')!):undefined,fn_hz:num('fn_hz'),fn_rpm:num('fn_rpm'),source:propertySource,gas_mass_kg_s:num('gas_mass_kg_s'),gas_density_kg_m3:num('gas_density_kg_m3'),liquid_mass_kg_s:num('liquid_mass_kg_s'),liquid_density_kg_m3:num('liquid_density_kg_m3')};}
     else if(method==='FIP_EI')item.inputs={length_m:num('dead_length'),diameter_m:reconcile('dead_id','dead_id_mm'),main_id_m:D(),density_kg_m3:rho(),viscosity_pa_s:num('viscosity_pa_s'),sound_m_s:num('sound_m_s'),velocity_m_s:velocity()};
     else if(method==='AIV'){const sonic=get('sonic')?.toLowerCase();if(sonic&&!['true','false','1','0'].includes(sonic))throw Error('Invalid sonic_at_branch');item.inputs={pressure_basis:'absolute',up_pa:num('p1')===undefined?undefined:num('p1')!*1e5,down_pa:num('p2')===undefined?undefined:num('p2')!*1e5,mass_kg_s:mass(),temperature_k:num('temp_c')===undefined?undefined:num('temp_c')!+273.15,molar_mass_kg_kmol:num('molar_mass_kg_kmol'),sonic_factor:sonic===undefined?undefined:['true','1'].includes(sonic)?'sonic':'nonsonic'};if(!sonic)item.notes.push('Sonic state not supplied; declare sonic or nonsonic in method rows (or explicitly choose upper estimate).');}
     else if(method==='TW_EI')item.inputs={length_m:mm('tw_length'),root_od_m:mm('tw_root'),tip_od_m:mm('tw_tip'),bore_m:mm('tw_bore'),reduced_length_m:mm('tw_step'),young_pa:num('tw_young'),solid_density:num('tw_rho'),shape:get('tw_shape'),parent_schedule:get('tw_schedule'),gussets:get('tw_gussets'),density_kg_m3:rho(),viscosity_pa_s:num('viscosity_pa_s'),velocity_m_s:velocity()};
     item.inputs=Object.fromEntries(Object.entries(item.inputs).filter(([,v])=>v!==undefined));
     item.notes.push('Legacy columns translated to SI method inputs; missing mounting/properties remain unassessed, not server defaults.');
    }
    // Keep the chosen engineering domain separate from existing solver defaults.
    item.notes.push(item.fluidRequest?'Explicit pure-fluid request; manual values retained, no fallback on EOS failure.':method==='SBC'?'SBC uses explicit scores/solid dimensions; no fluid property synthesis.':`Declared phase: ${phase}. No EOS or inferred fluid property.`);
   }catch(e){item.error=e instanceof Error?e.message:String(e);}
  }
 }
 if(cases.length>BATCH_LIMITS.cases)throw Error('Expanded screening case limit exceeded');const counts=new Map<string,number>();for(const c of cases)counts.set(c.id,(counts.get(c.id)??0)+1);for(const c of cases)if(counts.get(c.id)!>1)c.error='Duplicate case identifier: '+c.id;
 return {source,schema,rows:table.length-1,cases,notes};
}
export function exampleTemplate(only?:BatchMethod){
 const rows:FieldValues[]=[]; // values are demonstrative, never populated into imported cases automatically
 for(const method of BATCH_METHODS.filter(m=>!only||m===only)){const phase=method==='FIT'||method==='TRANS'||method==='CAV_FLASH'?'liquid':method==='SBC'?'':'gas';const values:FieldValues={...profiles[method].reference};if(method==='AIV')Object.assign(values,{mass_kg_s:5,temperature_k:300,molar_mass_kg_kmol:28.97,sonic_factor:'nonsonic'});if(method==='SBC')Object.assign(values,{geometry_score:.66,location_score:.9,main_lof:.7});rows.push({case_id:`EXAMPLE-${method}`,line_id:`DEMO-${method}`,method,phase,fluid_property_source:'Synthetic example; replace with actual verified inputs',...values});}
 return [batchHeaders,...rows.map(r=>batchHeaders.map(k=>r[k]??''))].map(r=>r.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
