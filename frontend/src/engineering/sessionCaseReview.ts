// Unsaved temporary/named workspace switching retains manual draft inputs only.
// No result or active solver/property overlay can become current on restoration.
// The parent stores this in a scoped in-memory map, never in localStorage.
import type {LocalDraft,LocalProject} from './project.ts';
export function sessionDraftFromProject(p:LocalProject):LocalDraft {
 return structuredClone({method:p.method,inputs:p.inputs,inputOrigin:p.source_property_evidence?.length?"Retained manual inputs; review source property again":p.fluid_evidence?'Retained manual inputs; review fluid properties again':p.modal_evidence?.application==='active'?'Retained manual inputs; prior model frequency not adopted':p.input_origin,caseContext:p.case_context,geometryBinding:p.geometry_binding,modalForm:p.modal_form,catalogProvenance:p.catalog_provenance,runMode:p.run_mode,benchmarkId:p.benchmark?.id});
}
