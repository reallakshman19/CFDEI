// Explicit source-independent property group transaction. Only selected
// component references change; nominal sections and catalogue identity remain.
import {addAuthorProfile,validateAuthorDraft,type AuthorDraft,type AuthorProfile} from './pipingAuthoring.ts';
import type {CadPreview} from './cadAuthoring.ts';
export const operatingFields=['material','temperatureC','pressureKPa','metalDensity','fluidDensity','insulationMm','insulationDensity','corrosionMm'] as const;
export type OperatingKey=typeof operatingFields[number];
export type OperatingPatch=Partial<Pick<AuthorProfile,OperatingKey>>;
export type PressureReference='absolute'|'gauge';
export type OperatingProvenance={sourceProfileId:string;basis:string;scope:string;values:OperatingPatch;pressureReference?:PressureReference};
export function validateOperatingProvenance(p:AuthorProfile){const r=p.operatingProvenance;if(!r)return;if(typeof r.basis!=='string'||!r.basis.trim()||typeof r.scope!=='string'||!r.scope.trim()||typeof r.sourceProfileId!=='string'||!r.sourceProfileId.trim()||!r.values||!Object.keys(r.values).length)throw Error('Operating assignment provenance is incomplete');for(const [k,v] of Object.entries(r.values))if(!operatingFields.includes(k as OperatingKey)||p[k as OperatingKey]!==v)throw Error('Operating property differs from explicit assignment evidence '+k);if(r.pressureReference!==undefined&&!['absolute','gauge'].includes(r.pressureReference))throw Error('Pressure reference must be explicit absolute/gauge');}
export function previewOperatingAssignment(d:AuthorDraft,ids:string[],patch:OperatingPatch,basis:string,pressureReference?:PressureReference):CadPreview{
 if(!basis.trim()||!ids.length||ids.length>1500||new Set(ids).size!==ids.length)throw Error('Select exact components and enter operating source/review basis');
 const entries=Object.entries(patch);if(!entries.length||entries.some(([k,v])=>!operatingFields.includes(k as OperatingKey)||(k==='material'?typeof v!=='string'||!v.trim():typeof v!=='number'||!Number.isFinite(v))))throw Error('Enter at least one explicit valid operating field; blank fields keep prior values');
 if(patch.temperatureC!==undefined&&patch.temperatureC<=-273.15)throw Error('Temperature must be above absolute zero');
 if(patch.pressureKPa!==undefined){if(!pressureReference||!['absolute','gauge'].includes(pressureReference))throw Error('Pressure change requires explicit absolute or gauge reference');if(pressureReference==='absolute'&&patch.pressureKPa<=0)throw Error('Absolute pressure must be positive')}else if(pressureReference)throw Error('Enter pressure value before changing reference');
 validateAuthorDraft(d);const selected=new Set(ids),components=d.components.filter(c=>selected.has(c.id));if(components.length!==ids.length)throw Error('Selected component is missing; refresh selection');
 const profileIds=[...new Set(components.flatMap(c=>[c.profileId,c.secondaryProfileId].filter(Boolean)))];if(profileIds.length>200)throw Error('Review at most 200 original profiles per assignment');
 const replacements=new Map<string,string>(),newProfiles:AuthorProfile[]=[];let next=d;
 for(const id of profileIds){const original=d.profiles.find(p=>p.id===id);if(!original)throw Error('Selected component profile absent '+id);const stem=id.slice(0,53)+'.OP'+(d.revision+1);let key=stem,i=1;while(next.profiles.some(p=>p.id===key))key=stem+'.'+i++;
 const affected=components.filter(c=>c.profileId===id||c.secondaryProfileId===id),scope=affected.length+' selected component(s); line(s): '+[...new Set(affected.map(c=>c.line))].join(', ').slice(0,500),priorRef=original.operatingProvenance?.pressureReference;
 const newProfile:AuthorProfile={...original,...patch,id:key,operatingProvenance:{sourceProfileId:id,basis:basis.trim().slice(0,500),scope,values:{...patch},...(pressureReference||priorRef?{pressureReference:pressureReference??priorRef}:{})}};
 next=addAuthorProfile(next,newProfile);replacements.set(id,key);newProfiles.push(newProfile)}
 const updated=next.components.map(c=>selected.has(c.id)?{...c,profileId:replacements.get(c.profileId)!,secondaryProfileId:c.secondaryProfileId?replacements.get(c.secondaryProfileId)!:''}:c);next={...next,components:updated,revision:d.revision+1};validateAuthorDraft(next);
 const by=new Map(d.nodes.map(n=>[n.id,n]));const paths=components.flatMap(c=>c.kind==='TEE'?[[by.get(c.from)!,by.get(c.center)!,by.get(c.to)!],[by.get(c.center)!,by.get(c.branch)!]]:c.kind==='ELBOW'?[]:[[by.get(c.from)!,by.get(c.to)!]]);
 return {draft:next,paths,summary:`Assign ${entries.length} explicit field(s) to ${ids.length} selected component(s), ${newProfiles.length} independent profile(s). Unselected components unchanged; no E(T), restraint, mass or code acceptance inferred. `+entries.map(([k,v])=>k+' = '+v).join(' · '),revision:d.revision}
}
