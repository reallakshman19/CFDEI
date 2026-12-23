import type {Catalog} from "./catalog.ts";
import type {FieldEvidence} from "./catalogEvidence.ts";
import {readCatalogEvidence,twCatalogContextBasis} from "./catalogEvidence.ts";
import type {FieldValues} from "../engineering/values.ts";
import {sectionContext} from "./twSection.ts";
import {fingerprint} from "./acousticVisual.ts";

export type TwCatalogMethod="TW"|"TW_EI";
export type TwParentPreview={baseKey:string;packSha256:string;rowId:string;next:FieldValues;evidence:FieldEvidence[]};
// Eligibility is already checked by validateCatalog; the explicit reviewed
// row is nominal parent context, never a physical solver-property adoption.
export function previewTwParent(pack:Catalog,method:TwCatalogMethod,values:FieldValues,rowId:string):TwParentPreview{
 if(method!=="TW"&&method!=="TW_EI")throw Error("Thermowell parent context only");
 const row=pack.tables.pipe_schedules.find(r=>r.schedule_id===rowId&&pack.eligibleSchedules.includes(rowId));
 if(!row||pack.mode==="private")throw Error("Select a structurally eligible distributable schedule");
 const fields=[["tw_parent_od_m","od_m"],["tw_parent_wall_m","wall_m"]] as const;
 const evidence:FieldEvidence[]=fields.map(([field,k])=>({
  field,packId:pack.id,packVersion:pack.version,packSha256:pack.sha256,rowId,
  basis:[row.standard_designation,row.edition,row.nps,row.schedule,row.wall_basis].join(" · "),
  catalogValueM:Number(row[k]),fieldValue:Number(row[k]),fieldUnit:"SI",state:"APPLIED",
  sources:pack.tables.field_provenance.filter(p=>p.table_name==="pipe_schedules"&&p.record_id===rowId&&p.field_name===k).map(p=>{
   const s=pack.tables.sources.find(s=>s.source_id===p.source_id);
   if(!s)throw Error("Missing source");
   return {id:s.source_id,title:s.title,edition:s.edition,locator:p.locator,rights:s.rights_status,originalValue:p.original_value,originalUnit:p.original_unit,derivation:p.derivation};
  })
 }));
 const next={...values,tw_parent_od_m:Number(row.od_m),tw_parent_wall_m:Number(row.wall_m),tw_parent_basis:twCatalogContextBasis(evidence[0])};
 const ctx=sectionContext(next);
 if(ctx.issues.length||ctx.id===undefined||Math.abs(ctx.id-Number(row.id_m))>1e-10)throw Error("Invalid nominal bore for selected catalog row");
 const verified=readCatalogEvidence(evidence,next,method);
 if(!verified?.every(e=>e.state==="APPLIED"))throw Error("Catalog provenance is not a matching explicit source");
 return {baseKey:fingerprint(values),packSha256:pack.sha256,rowId,next,evidence:verified};
}
export function applyTwParent(pack:Catalog,method:TwCatalogMethod,values:FieldValues,p:TwParentPreview){
 if(p.baseKey!==fingerprint(values)||p.packSha256!==pack.sha256)throw Error("Thermowell parent preview is stale; review again");
 const actual=previewTwParent(pack,method,values,p.rowId);
 if(fingerprint(actual.next)!==fingerprint(p.next)||JSON.stringify(actual.evidence)!==JSON.stringify(p.evidence))throw Error("Thermowell parent preview mismatch");
 return actual;
}
