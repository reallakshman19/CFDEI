// Source-geometry advisory adapter, not a solver-result bridge. Calculation
// cases/operating boundary conditions remain separate from authoring.
import {checkAuthoringReadiness,type ReadinessMethod,type ReadinessReport} from './authorReadiness.ts';
import type {AuthorDraft} from './pipingAuthoring.ts';
import type {MethodOverlayRecord,OverlaySeverity} from './directAuthoringStore.ts';
type TargetStatus={label:string;severity:OverlaySeverity;value?:string};
export const methodStatusLabel:Record<Exclude<ReadinessMethod,'DIRECT'>,string>={
 FIT:'FIT · empirical screening / separate modal FEA',
 FIP:'FIP · empirical screening / separate acoustic analysis',
 AIV:'AIV · empirical screening',
 SBC:'SBC · empirical screening / separate structural FEA',
 TRANS:'Transient · method of characteristics (MOC)',
 CAV_FLASH:'Cavitation / flashing · empirical screening',
 TW:'Thermowell · empirical screening / separate beam analysis',
};
export function prepareAuthorMethodStatus(draft:AuthorDraft,method:Exclude<ReadinessMethod,'DIRECT'>):
 {report:ReadinessReport;overlay:Omit<MethodOverlayRecord,'method'|'modelRevision'|'computedAtEpoch'>}{
 const report=checkAuthoringReadiness(draft,method);
 const nodes=new Map<string,TargetStatus>(),edges=new Map<string,TargetStatus>(),supports=new Map<string,TargetStatus>();
 const byProfile=new Map<string,string[]>();
 for(const c of draft.components)for(const id of new Set([c.profileId,c.secondaryProfileId])){const a=byProfile.get(id)??[];a.push(c.id);byProfile.set(id,a)}
 const add=(map:Map<string,TargetStatus>,id:string,label:string)=>{
  const old=map.get(id);map.set(id,{severity:'caution',label:old?old.label+' · '+label:label});
 };
 for(const issue of report.issues){
  const {kind,id}=issue.target;if(!id||issue.severity!=='warning')continue;
  if(kind==='node')add(nodes,id,issue.message);
  if(kind==='component')add(edges,id,issue.message);
  if(kind==='support')add(supports,id,issue.message);
  if(kind==='profile')for(const c of byProfile.get(id)??[])add(edges,c,issue.message);
 }
 const warnings=report.issues.filter(i=>i.severity==='warning').length;
 return {report,overlay:{status:'unknown',summary:`${warnings} model warning(s) · ${report.methodChecks.length} calculation input group(s) not assessed · no bound result`,
  nodeStatus:Object.fromEntries(nodes),edgeStatus:Object.fromEntries(edges),supportStatus:Object.fromEntries(supports)}};
}
