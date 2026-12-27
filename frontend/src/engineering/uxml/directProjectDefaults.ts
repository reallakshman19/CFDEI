// Stored preferences are not engineering input authority. Bind them to a
// declared project and the exact selected profile, not a reusable local ID.
import type {AuthorDraft,AuthorProfile} from './pipingAuthoring.ts';
import {emptyDirectDefaults,type DirectDefaults,validateSupportOverrides} from './directAuthoring.ts';

function canonical(v:unknown):unknown{
 if(Array.isArray(v))return v.map(canonical);
 if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)]));
 return v;
}
export const profileFingerprint=(p:AuthorProfile)=>JSON.stringify(canonical({id:p.id,description:p.description,geometryOnly:p.geometryOnly??false,odMm:p.odMm,wallMm:p.wallMm,nominalBoreMm:p.nominalBoreMm,material:p.material,metalDensity:p.metalDensity,nps:p.nps??null,schedule:p.schedule??null,pressureClass:p.pressureClass??null,facing:p.facing??null,catalogue:p.catalogue??null}));
const scope=(d:Pick<AuthorDraft,'name'|'basis'>)=>({name:d.name.trim(),basis:d.basis.trim()});
const key=(d:Pick<AuthorDraft,'name'|'basis'>)=>'CFDEI-direct-project-2:'+encodeURIComponent(JSON.stringify(scope(d)));
type DefaultsRecord={schema:2;project:{name:string;basis:string};defaults:DirectDefaults;profileFingerprint:string|null;profile:AuthorProfile|null};
function validateDefaults(v:unknown):DirectDefaults{
 if(!v||typeof v!=='object')throw Error('Stored project preferences invalid');
 const x=v as Record<string,unknown>,base=emptyDirectDefaults();
 for(const k of Object.keys(base) as (keyof DirectDefaults)[]){
  if(k==='supportRowOverrides'){if(x[k]!==undefined)validateSupportOverrides(x[k]);continue;}
  if(x[k]!==undefined&&typeof x[k]!==typeof base[k])throw Error('Stored project preferences invalid: '+k);
 }
 if(typeof x.remember!=='boolean')throw Error('Stored project preference flags invalid');
 return {...base,...Object.fromEntries(Object.keys(base).filter(k=>x[k]!==undefined).map(k=>[k,x[k]]))} as DirectDefaults;
}
export function saveScopedProjectDefaults(storage:Storage,d:AuthorDraft,defaults:DirectDefaults){
 const project=scope(d);if(!project.name||!project.basis||project.name==='New piping model')throw Error('Name the project and enter its source basis before saving preferences');
 const p=d.profiles.find(x=>x.id===defaults.profileId);
 if(defaults.profileId&&!p)throw Error('Choose an existing reviewed profile before saving preferences');
 const record:DefaultsRecord={schema:2,project,defaults,profileFingerprint:p?profileFingerprint(p):null,profile:p??null};
 storage.setItem(key(d),JSON.stringify(record));
}
export function readScopedProjectDefaults(storage:Storage,d:AuthorDraft):DefaultsRecord|null{
 const raw=storage.getItem(key(d));if(!raw)return null;
 const x=JSON.parse(raw) as DefaultsRecord,expected=scope(d);
 if(x?.schema!==2||x?.project?.name!==expected.name||x?.project?.basis!==expected.basis)throw Error('Stored preferences are not scoped to this project');
 const defaults=validateDefaults(x.defaults);
 if(defaults.profileId){
  if(!x.profile||x.profile.id!==defaults.profileId||x.profileFingerprint!==profileFingerprint(x.profile))throw Error('Stored profile source/fingerprint invalid');
 }else if(x.profile!==null||x.profileFingerprint!==null)throw Error('Unexpected stored profile without selected identity');
 return {...x,defaults};
}
/** Auto apply only if an existing exact profile and either an existing line
 * or an empty line have already been established in this same project. */
export function automaticScopedDefaults(record:DefaultsRecord,d:AuthorDraft):DirectDefaults|null{
 const p=d.profiles.find(x=>x.id===record.defaults.profileId);
 if(!p||profileFingerprint(p)!==record.profileFingerprint)return null;
 if(record.defaults.line&&!d.components.some(c=>c.line===record.defaults.line))return null;
 return {...record.defaults};
}
/** Explicit restore may add a reviewed geometry-only profile if absent.
 * An existing colliding ID is never overwritten, even on explicit restore. */
export function explicitScopedDefaults(record:DefaultsRecord,d:AuthorDraft):{defaults:DirectDefaults;profileToAdd:AuthorProfile|null}{
 const p=d.profiles.find(x=>x.id===record.defaults.profileId);
 if(p&&profileFingerprint(p)!==record.profileFingerprint)throw Error('Saved profile ID refers to a different physical/source profile; select the intended existing profile and save again');
 if(record.defaults.profileId&&!p){
  if(!record.profile?.geometryOnly)throw Error('Saved physical profile requires explicit source review; select or recreate it before adopting preferences');
  return {defaults:{...record.defaults},profileToAdd:structuredClone(record.profile)};
 }
 return {defaults:{...record.defaults},profileToAdd:null};
}
