import {directAxialSequence,type DirectAxialRow,type DirectDefaults,type DirectPoint} from './directAuthoring.ts';
import type {AuthorDraft} from './pipingAuthoring.ts';
import type {PointMm} from './model.ts';
import {profileFingerprint} from './directProjectDefaults.ts';
export type ReviewedAssembly={name:string;rows:DirectAxialRow[];profileBindings:Record<string,string>};
const fields=(r:DirectAxialRow)=>[r.profileId,...(r.secondaryProfileId?[r.secondaryProfileId]:[])];
export function defineAssembly(d:AuthorDraft,name:string,rows:DirectAxialRow[]):ReviewedAssembly{
 if(!name.trim()||!rows.length||rows.length>64)throw Error('Name a reviewed assembly of 1–64 physical rows');
 const profileBindings:Record<string,string>={};for(const r of rows){if(!Number.isFinite(r.length)||r.length<.002||r.mass!==null&&(!Number.isFinite(r.mass)||r.mass<0)||['TEE','OLET'].includes(r.kind))throw Error('Review every axial assembly length, mass and component kind');for(const id of fields(r)){const p=d.profiles.find(v=>v.id===id);if(!p)throw Error('Assembly profile no longer exists: '+id);profileBindings[id]=profileFingerprint(p);}}
 // The typed row snapshots are explicit user-entered definitions, not a model/clipboard import.
 return {name:name.trim(),rows:structuredClone(rows),profileBindings};
}
export function placeAssembly(d:AuthorDraft,settings:DirectDefaults,start:DirectPoint,vector:PointMm,assembly:ReviewedAssembly,independent=false){
 for(const r of assembly.rows)for(const id of fields(r)){const p=d.profiles.find(q=>q.id===id);if(!p||assembly.profileBindings[id]!==profileFingerprint(p))throw Error('Assembly profile/source changed: '+id+'. Review and redefine the template.');}
 return directAxialSequence(d,settings,start,vector,assembly.rows,independent);
}
