import {type GeometryDraft,type RawRecord,finite,rec,normalizeGraph,fail} from "../uxml/model.ts";
import {dependencyLocked} from "../uxml/edit.ts";
/** Explicit canonical-unit draft edits. The immutable original UXML is not
 * rewritten. Source-specific receiver metadata is outside the qualified writer. */
export function updateSupportQuantities(draft:GeometryDraft,supportId:string,rowIndex:number,gapMm:number|null|undefined,stiffnessNPerMm:number|null|undefined):GeometryDraft{
 if(dependencyLocked(draft))fail("SUPPORT_EDIT_LOCKED",supportId,"document","Unqualified source dependency records block draft edits");
 for(const [name,value] of [["gap",gapMm],["stiffness",stiffnessNPerMm]] as const)if(value!==null&&value!==undefined&&(!finite(value)||value<0))fail("SUPPORT_QUANTITY_INVALID",supportId,name,"Enter nonnegative numeric value, null or blank");
 const support=draft.supports.find(s=>s.id===supportId);
 if(!support)fail("SUPPORT_MISSING",supportId,"support","Select a source support");
 const graph=structuredClone(draft.graph),raw=graph.supports.find(s=>s.id===supportId);
 if(!raw)fail("SUPPORT_MISSING",supportId,"raw","Resolve source support");
 const primary=rec(raw.restraint),rows=Array.isArray(primary.additionalRestraints)?primary.additionalRestraints as RawRecord[]:[];
 if(!Number.isInteger(rowIndex)||rowIndex<0||rowIndex>rows.length)fail("SUPPORT_ROW_MISSING",supportId,"restraint","Choose a current restraint row");
 const row=rowIndex===0?primary:rows[rowIndex-1],units={...rec(row.units)};
 delete row.gapMm;delete units.gap;delete units.stiffness;
 if(Object.keys(units).length)row.units=units;else delete row.units;
 if(gapMm===undefined){delete row.gap;delete row.gapUnit;}else{row.gap=gapMm;row.gapUnit="mm";}
 if(stiffnessNPerMm===undefined){delete row.stiffness;delete row.stiffnessUnit;}else{row.stiffness=stiffnessNPerMm;row.stiffnessUnit="N/mm";}
 const comp=draft.components.find(c=>c.id===support!.componentId),isAuthored=rec(comp?.raw.rawAttributes)["CFDEI-DRAFT"]===true;
 const locks=isAuthored?draft.exportLocks:[...draft.exportLocks,`${supportId}: source restraint quantity override is geometry JSON-only until receiver source mapping is qualified.`];
 return normalizeGraph(graph,draft.source,draft.id,draft.revision+1,locks,[...draft.changes,`Explicit support quantity override ${supportId} row ${rowIndex}; canonical mm/N/mm; no engagement inferred`]);
}
