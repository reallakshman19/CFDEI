import type {Catalog} from "./catalog.ts";
import {sbcKey,readSbc,type SbcDraft} from "./sbcTopology.ts";
import {parseSbcSectionBasis,serializeSbcSectionBasis,type SectionOrigins} from "./sbcSectionBasis.ts";
export type SbcSectionPreview={baseKey:string;packSha256:string;rowId:string;ids:string[];next:SbcDraft};
export function previewSbcSection(d:SbcDraft,pack:Catalog,ids:string[],rowId:string):SbcSectionPreview{
 readSbc(d);const row=pack.tables.pipe_schedules.find(r=>r.schedule_id===rowId&&pack.eligibleSchedules.includes(rowId));
 if(!row||pack.mode==="private")throw Error("Select a structurally eligible nominal schedule; private/restricted candidates are not adoptable");
 if(!ids.length||new Set(ids).size!==ids.length||ids.some(i=>!d.edges.some(e=>e.id===i&&!!e.role)))throw Error("Select existing explicitly declared main/branch reaches");
 const od=Number(row.od_m),bore=Number(row.id_m),wall=Number(row.wall_m);if(!(od>0&&bore>0&&bore<od&&wall>0&&Math.abs(od-2*wall-bore)<=1e-10))throw Error("Invalid nominal section dimensions");
 const origins=Object.fromEntries(([["od","od_m"],["bore","id_m"]] as const).map(([k,f])=>[k,{kind:"catalog nominal",value:String(Number(row[f])),packId:pack.id,version:pack.version,sha256:pack.sha256,rowId,field:f,sources:pack.tables.field_provenance.filter(p=>p.table_name==="pipe_schedules"&&p.record_id===rowId&&p.field_name===f).map(p=>{const s=pack.tables.sources.find(s=>s.source_id===p.source_id);if(!s)throw Error("Missing nominal section source");return {id:s.source_id,title:s.title,edition:s.edition,locator:p.locator,rights:s.rights_status,originalValue:p.original_value,originalUnit:p.original_unit,derivation:p.derivation}})}])) as SectionOrigins;
 const group=new Set(ids),edges=d.edges.map(e=>group.has(e.id)?{...e,od:origins.od.value,bore:origins.bore.value,basis:serializeSbcSectionBasis(parseSbcSectionBasis(e).section,origins)}:e);
 return {baseKey:sbcKey(d),packSha256:pack.sha256,rowId,ids:[...ids],next:readSbc({...d,revision:d.revision+1,edges,settings:{...d.settings,confirmed:false}})};
}
export function applySbcSection(d:SbcDraft,pack:Catalog,p:SbcSectionPreview){
 if(p.baseKey!==sbcKey(d)||p.packSha256!==pack.sha256)throw Error("SBC nominal section preview stale; review again");
 const next=previewSbcSection(d,pack,p.ids,p.rowId).next;if(sbcKey(next)!==sbcKey(p.next))throw Error("SBC nominal section preview mismatch");return next;
}
