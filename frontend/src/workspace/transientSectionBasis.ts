import type {EdgeRow} from './transientReach.ts';
const MARK='\nCFDEI TRANS nominal section/1: ';
export const sectionFields=['idM','odM','wallM'] as const;
type Field=typeof sectionFields[number];
export const catalogFields={idM:'id_m',odM:'od_m',wallM:'wall_m'} as const;
// Compact source dictionary: pack identity and source titles retained once,
// while each field retains its source locator, raw value/unit and derivation.
type Source=[id:string,title:string,edition:string,rights:'REDISTRIBUTABLE_VERIFIED'];
type Ref=[sourceId:string,locator:string,originalValue:string,originalUnit:string,derivation:string];
type Origin={kind:'catalog';value:string;refs:Ref[]}|{kind:'manual';value:string;basis:string};
export type SectionEvidence={pack:{id:string;version:string;sha256:string;rowId:string};sources:Source[];fields:Record<Field,Origin>};
const exact=(x:unknown,keys:string[])=>{if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==keys.length||keys.some(k=>!Object.prototype.hasOwnProperty.call(x,k)))throw Error('Invalid transient section evidence');return x as Record<string,unknown>};
const str=(x:unknown,blank=false)=>{if(typeof x!=='string'||(!blank&&!x.trim())||x.length>1000)throw Error('Invalid transient section source text');return x};
const tuple=(x:unknown,n:number)=>{if(!Array.isArray(x)||x.length!==n)throw Error('Invalid transient source record');return x};
const number=(s:string)=>{if(!/^[+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s.trim())||!Number.isFinite(Number(s))||Number(s)<=0)throw Error('Invalid explicit section dimension');return Number(s)};
function decode(e:EdgeRow,x:unknown):SectionEvidence{
 const z=exact(x,['pack','sources','fields']),p=exact(z.pack,['id','version','sha256','rowId']);
 const pack={id:str(p.id),version:str(p.version),sha256:str(p.sha256),rowId:str(p.rowId)};
 if(!/^[a-f0-9]{64}$/.test(pack.sha256)||!Array.isArray(z.sources)||z.sources.length>90)throw Error('Invalid transient section source identity');
 const sources=z.sources.map(x=>{const [id,title,edition,rights]=tuple(x,4);if(rights!=='REDISTRIBUTABLE_VERIFIED')throw Error('Source rights not eligible');return [str(id),str(title),str(edition),rights] as Source});
 const ids=new Set(sources.map(s=>s[0]));if(ids.size!==sources.length)throw Error('Duplicate transient source identity');
 const fs=exact(z.fields,[...sectionFields]),used=new Set<string>();
 const fields=Object.fromEntries(sectionFields.map(k=>{
  const raw=fs[k] as Record<string,unknown>;
  if(raw?.kind==='manual'){const f=exact(raw,['kind','value','basis']),v=str(f.value);if(v!==e[k])throw Error('Transient section provenance mismatch');number(v);return [k,{kind:'manual',value:v,basis:str(f.basis)}]}
  const f=exact(raw,['kind','value','refs']),v=str(f.value);if(f.kind!=='catalog'||v!==e[k]||!Array.isArray(f.refs)||!f.refs.length||f.refs.length>30)throw Error('Transient section provenance mismatch');number(v);
  const refs=f.refs.map(x=>{const [id,loc,val,unit,der]=tuple(x,5),sourceId=str(id);if(!ids.has(sourceId))throw Error('Missing referenced transient source');used.add(sourceId);return [sourceId,str(loc),str(val),str(unit),str(der,true)] as Ref});
  if(new Set(refs.map(r=>JSON.stringify(r))).size!==refs.length)throw Error('Duplicate transient field evidence');
  return [k,{kind:'catalog',value:v,refs}];
 })) as Record<Field,Origin>;
 if(used.size!==ids.size)throw Error('Unreferenced transient source dictionary record');
 return {pack,sources,fields};
}
export function parseTransientSectionBasis(e:EdgeRow):{section:string;evidence:SectionEvidence|null}{
 const i=e.basis.indexOf(MARK);if(i<0)return {section:e.basis,evidence:null};
 const section=e.basis.slice(0,i);return {section,evidence:decode(e,JSON.parse(e.basis.slice(i+MARK.length)))};
}
export function serializeTransientSectionBasis(e:EdgeRow,section:string,evidence:SectionEvidence){
 if(section.includes(MARK))throw Error('Reserved transient section marker');
 const basis=section+MARK+JSON.stringify(decode(e,evidence));
 if(basis.length>1000)throw Error('Selected nominal section evidence exceeds v1 source bound; no source truncated');
 return basis;
}
export function editTransientSectionBasis(old:EdgeRow,next:EdgeRow,basis:string):EdgeRow{
 const {evidence}=parseTransientSectionBasis(old);
 if(next.basis.includes(MARK))throw Error('Reserved transient section marker');
 if(!evidence)return next;
 const fields={...evidence.fields};for(const k of sectionFields)if(old[k]!==next[k]){number(next[k]);fields[k]={kind:'manual',value:next[k],basis:str(basis)}}
 const used=new Set(sectionFields.flatMap(k=>{const v=fields[k];return v.kind==='catalog'?v.refs.map(r=>r[0]):[]}));
 const sources=evidence.sources.filter(s=>used.has(s[0]));
 // Preserve the original immutable pack reference for audit; manual fields
 // are explicitly marked, and no unused source is represented as adopted.
 return {...next,basis:serializeTransientSectionBasis(next,next.basis,{...evidence,sources,fields})};
}
export function requireSectionConsistency(e:EdgeRow){
 const {evidence}=parseTransientSectionBasis(e);if(!evidence)return;
 const id=number(e.idM),od=number(e.odM),wall=number(e.wallM);
 if(id>=od||Math.abs(od-2*wall-id)>1e-10)throw Error(e.id+' explicitly reviewed OD/wall/ID inconsistent; correct section before running');
}
