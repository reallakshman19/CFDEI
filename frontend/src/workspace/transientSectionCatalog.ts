import type {Catalog} from './catalog.ts';
import {readTransient,transKey,type Draft} from './transientReach.ts';
import {parseTransientSectionBasis,serializeTransientSectionBasis,sectionFields,catalogFields,type SectionEvidence} from './transientSectionBasis.ts';
export type SectionPreview={baseKey:string;packSha256:string;rowId:string;ids:string[];next:Draft};
export function previewTransientSection(d:Draft,pack:Catalog,ids:string[],rowId:string):SectionPreview{
 readTransient(d);const row=pack.tables.pipe_schedules.find(r=>r.schedule_id===rowId&&pack.eligibleSchedules.includes(rowId));
 if(!row||pack.mode==='private')throw Error('Select reviewed structurally eligible nominal section');
 if(!ids.length||new Set(ids).size!==ids.length||ids.some(i=>!d.edges.some(e=>e.id===i)))throw Error('Select existing explicit reach IDs');
 const od=Number(row.od_m),id=Number(row.id_m),wall=Number(row.wall_m);
 if(!(id>0&&id<od&&wall>0&&Math.abs(od-2*wall-id)<=1e-10))throw Error('Invalid nominal section dimensions');
 const sources=new Map<string,SectionEvidence['sources'][number]>();
 const fields=Object.fromEntries(sectionFields.map(k=>{
  const f=catalogFields[k],refs=pack.tables.field_provenance.filter(p=>p.table_name==='pipe_schedules'&&p.record_id===rowId&&p.field_name===f).map(p=>{
   const s=pack.tables.sources.find(x=>x.source_id===p.source_id);if(!s||s.rights_status!=='REDISTRIBUTABLE_VERIFIED')throw Error('Missing eligible source');
   sources.set(s.source_id,[s.source_id,s.title,s.edition,s.rights_status]);return [s.source_id,p.locator,p.original_value,p.original_unit,p.derivation];
  });
  return [k,{kind:'catalog',value:String(Number(row[f])),refs}];
 })) as SectionEvidence['fields'];
 const evidence={pack:{id:pack.id,version:pack.version,sha256:pack.sha256,rowId},sources:[...sources.values()],fields};
 const selected=new Set(ids),edges=d.edges.map(e=>{if(!selected.has(e.id))return e;const next={...e,idM:fields.idM.value,odM:fields.odM.value,wallM:fields.wallM.value};return {...next,basis:serializeTransientSectionBasis(next,parseTransientSectionBasis(e).section,evidence)}});
 return {baseKey:transKey(d),packSha256:pack.sha256,rowId,ids:[...ids],next:readTransient({...d,revision:d.revision+1,edges,settings:{...d.settings,confirmed:false}})};
}
export function applyTransientSection(d:Draft,pack:Catalog,preview:SectionPreview){
 if(preview.baseKey!==transKey(d)||preview.packSha256!==pack.sha256)throw Error('Transient nominal section preview stale; review again');
 const next=previewTransientSection(d,pack,preview.ids,preview.rowId).next;
 if(transKey(next)!==transKey(preview.next))throw Error('Transient nominal section preview mismatch');
 return next;
}
