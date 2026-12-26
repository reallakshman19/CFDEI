import type {SbcDraft} from './sbcTopology.ts';
import type {SbcFrameCase} from '../engineering/sbcReviewedFrame.ts';
export function verifySbcReviewedSource(s:SbcFrameCase,d:SbcDraft){
 const branch=d.graph.edges.filter(e=>d.edges.find(r=>r.id===e.id)?.role==='branch');if(!branch.length||branch.length!==s.members.length)throw Error('Review current SBC branch reaches first; exact source count required');
 for(const [a,b] of s.members){const e=branch.find(x=>x.from===a&&x.to===b||x.from===b&&x.to===a),x=s.nodes.find(n=>n.id===a),y=s.nodes.find(n=>n.id===b);if(!e||!x||!y||e.lengthM===null||Math.abs(Math.hypot(x.xy[0]-y.xy[0],x.xy[1]-y.xy[1])-e.lengthM)>Math.max(1e-8,e.lengthM*1e-8))throw Error('Reviewed physical leg IDs or lengths differ from current source');const r=d.edges.find(r=>r.id===e.id)!;if(!r.od||!r.bore||Math.abs(Number(r.od)-s.section.OD)>1e-9||Math.abs(Number(r.bore)-s.section.ID)>1e-9)throw Error('Reviewed uniform section differs from source branch section')}
 if(!d.nodes.some(n=>n.role==="parent"))throw Error("Current source parent attachment roles are required");
 for(const row of d.nodes.filter(n=>n.role==='parent')){if(!row.assessmentId.trim()||!/^([0-9a-f]{64})$/i.test(row.sourceSha)||!s.nodes.some(x=>x.id===row.id)||!s.fixed.some(x=>x.node===row.id&&x.parent?.attachmentAssessmentId===row.assessmentId&&x.parent?.attachmentAssessmentSha===row.sourceSha))throw Error('Exact reviewed parent attachment/result identity and digest required on every source parent')}
 // Source support/equipment station mapping has not been qualified; do not
 // silently treat those as absent when using the linked source mode.
 if(d.attachments.length)throw Error('Current source has attachment rows; explicit station-aware support/equipment/fitting mapping remains held. Use standalone diagnostic only after separate review.');
}
