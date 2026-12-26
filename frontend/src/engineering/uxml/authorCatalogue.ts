/** Exact downstream projection of the owner's published normalized catalogue.
 *  Source dimensions are NOT pressure-code or installed mass qualification. */
import {distance} from './model.ts';
import type {AuthorProfile,AuthorComponent,AuthorDraft,ComponentKind} from './pipingAuthoring.ts';
export const catalogueRevision='454dfc8c3337a67bfdd2bebd803efef75b86fcf8';
export const previousCatalogueRevision='25f7dcf8f389dc99db9e5b8813c8c0c6e2f88232';
export type Entry={id:string;kind:ComponentKind;nps:string;branchNps:string;schedule:string;branchSchedule:string;variant:string;file:string;source:string;sourceRow:number;version:string;standard:string;note:string;fields:Record<string,[number,string]>;classRating?:string;facing?:string;subtype?:string;endType?:string;ringNo?:string};
export type CatalogueBinding=Entry&{commit:string};
export type CatalogueChunk={meta:string[][];data:[number,string,string,string,number,Entry['fields']][]};
export type ComponentFilter={pressureClass?:string;facing?:string;subtype?:string;endType?:string;search?:string};
export const normalizeClassRating=(v?:string)=>{const s=(v??'').trim().toUpperCase();return s.startsWith('CL')?s.slice(2):s};
const normalizeRing=(v?:string)=>{const s=(v??'').trim().toUpperCase();if(!s)return '';return /^(RX|BX)/.test(s)?s:s.startsWith('R-')?s:s.startsWith('R')?'R-'+s.slice(1):'R-'+s};
export const unpackCatalogue=(chunk:CatalogueChunk):Entry[]=>chunk.data.map(([i,id,nps,branchNps,sourceRow,fields])=>{const [kind,file,source,version,standard,note,variant,schedule,branchSchedule,classRating='',facing='',subtype='',endType='',ringNo='']=chunk.meta[i]!;return {id,kind:kind as ComponentKind,nps,branchNps,sourceRow,fields,file,source,version,standard,note,variant,schedule,branchSchedule,...(classRating?{classRating}:{}),...(facing?{facing}:{}),...(subtype?{subtype}:{}),...(endType?{endType}:{}),...(ringNo?{ringNo}:{})}});
export const bindCatalogue=(entry:Entry):CatalogueBinding=>({...structuredClone(entry),commit:catalogueRevision});
const value=(r:Entry,k:string)=>r.fields[k]?.[0];
const close=(x:number|undefined|null,y:number|undefined|null)=>typeof x==='number'&&typeof y==='number'&&Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x-y)<=1e-6*Math.max(1,Math.abs(y));
const insist=(test:boolean,message:string)=>{if(!test)throw Error(message)};
export function verifiedBinding(b:CatalogueBinding,rows:Entry[]){const row=rows.find(r=>r.id===b.id);insist(!!row&&JSON.stringify(bindCatalogue(row))===JSON.stringify(b),'Catalogue source snapshot is missing or changed; select an exact record again or explicitly detach catalogue');}
export function profileDimensions(r:Entry){insist(r.kind==='PIPE','Select a pipe schedule');const odMm=value(r,'odMm'),wallMm=value(r,'wallMm'),nominalBoreMm=value(r,'nominalBoreMm');insist(!!odMm&&!!wallMm&&!!nominalBoreMm,'Incomplete pipe schedule');return {odMm:odMm!,wallMm:wallMm!,nominalBoreMm:nominalBoreMm!};}
export const componentValues=(r:Entry)=>{const dimensions:Record<string,number>={};for(const [k,[v]] of Object.entries(r.fields))if(!['angleDeg','tangentMm','lengthMm','runCenterMm','branchCenterMm','dryMassKg'].includes(k))dimensions[k]=v;const angleDeg=value(r,'angleDeg')??null,radiusMm=angleDeg&&value(r,'tangentMm')?value(r,'tangentMm')!/Math.tan(angleDeg*Math.PI/360):null;return {dimensions,angleDeg,radiusMm,dryMassKg:value(r,'dryMassKg')??null}};
export function validateCatalogueProfile(p:AuthorProfile){const r=p.catalogue;if(!r)return;insist(r.commit===catalogueRevision&&r.kind==='PIPE','Unsupported catalogue provenance');if(p.nps!==undefined&&p.nps!==''&&p.nps!==r.nps)throw Error('Profile NPS differs from catalogue pipe row');if(p.schedule!==undefined&&p.schedule!==''&&p.schedule!==r.schedule)throw Error('Profile schedule differs from catalogue pipe row');const v=profileDimensions(r);insist(close(p.odMm,v.odMm)&&close(p.wallMm,v.wallMm)&&close(p.nominalBoreMm,v.nominalBoreMm),'Catalogue dimensions modified; detach to use a custom profile');}
const isForgedClassRating=(r:Pick<Entry,'kind'|'endType'|'schedule'>|undefined)=>!!r?.schedule&&(r.endType==='THREADED'||r.endType==='SOCKET_WELD'||r.kind==='OLET')&&['2000','3000','6000','9000'].includes(r.schedule);
function matching(p:AuthorProfile|undefined,nps:string,schedule:string,r?:Pick<Entry,'kind'|'endType'|'schedule'|'classRating'|'facing'|'subtype'|'ringNo'>){
 if(!p?.catalogue)return false;
 if(r?.kind==='GASKET'&&r?.subtype==='RTJ'){if(p.facing&&p.facing.toUpperCase()!=='RTJ')return false;return r.facing==='RTJ'}
 if(p.catalogue.nps!==nps)return false;
 if(schedule&&!isForgedClassRating(r)&&p.catalogue.schedule!==schedule)return false;
 if(p.pressureClass&&r?.classRating&&normalizeClassRating(p.pressureClass)!==normalizeClassRating(r.classRating))return false;
 if(p.facing&&r?.facing&&r.facing!=='NA'&&p.facing.toUpperCase()!==r.facing.toUpperCase())return false;
 return true;
}
function rtjCompatibleRings(rows:Entry[],primary:AuthorProfile|undefined,pressureClass?:string):Set<string>{
 const out=new Set<string>();if(!primary?.catalogue)return out;
 const cls=normalizeClassRating(pressureClass||primary.pressureClass);
 for(const f of rows){if(f.kind==='FLANGE'&&f.nps===primary.catalogue.nps&&f.ringNo&&(!cls||!f.classRating||normalizeClassRating(f.classRating)===cls))out.add(normalizeRing(f.ringNo))}
 return out;
}
export function eligibleComponentEntries(rows:Entry[],kind:ComponentKind,primary:AuthorProfile|undefined,secondary:AuthorProfile|undefined,filter?:ComponentFilter){
 if(kind==='PIPE'||!primary?.catalogue)return [];
 const rings=kind==='GASKET'?rtjCompatibleRings(rows,primary,filter?.pressureClass):new Set<string>();
 const reqClass=normalizeClassRating(filter?.pressureClass),reqFacing=(filter?.facing??'').trim().toUpperCase(),reqSub=(filter?.subtype??'').trim().toUpperCase(),reqEnd=(filter?.endType??'').trim().toUpperCase(),q=(filter?.search??'').trim().toLowerCase();
 return rows.filter(r=>{
  if(r.kind!==kind)return false;
  if(r.kind==='GASKET'&&r.subtype==='RTJ'){
   if(primary.facing&&primary.facing.toUpperCase()!=='RTJ')return false;
   const rn=normalizeRing(r.ringNo||r.nps);if(!rings.size||(!rings.has(rn)&&!rings.has(rn.replace(/^RX-/, 'R-'))))return false;
  }else if(!matching(primary,r.nps,r.schedule,r))return false;
  if(r.branchNps&&!matching(secondary,r.branchNps,r.branchSchedule,r))return false;
  if(reqClass&&r.classRating&&normalizeClassRating(r.classRating)!==reqClass)return false;
  if(reqClass&&!r.classRating)return false;
  if(reqFacing&&reqFacing!=='ALL'&&r.facing&&r.facing!=='NA'&&r.facing.toUpperCase()!==reqFacing)return false;
  if(reqSub&&(r.subtype??'').toUpperCase()!==reqSub)return false;
  if(reqEnd&&(r.endType??'').toUpperCase()!==reqEnd)return false;
  if(q&&![r.id,r.variant,r.standard,r.subtype??'',r.classRating??'',r.facing??'',r.ringNo??''].some(s=>s.toLowerCase().includes(q)))return false;
  return true;
 });
}
export function validateCatalogueComponent(d:AuthorDraft,c:AuthorComponent){
 const r=c.catalogue;if(!r)return;insist(r.commit===catalogueRevision&&r.kind===c.kind,'Catalogue type changed; detach to use a custom fitting');
 const p=d.profiles.find(p=>p.id===c.profileId),q=d.profiles.find(p=>p.id===c.secondaryProfileId);
 insist(matching(p,r.nps,r.schedule,r)&&(!r.branchNps||matching(q,r.branchNps,r.branchSchedule,r)),'Catalogue NPS/schedule differs from exact selected connection profiles');
 const v=componentValues(r);for(const [k,num] of Object.entries(v.dimensions))insist(close(c.dimensions[k],num),'Catalogue dimension '+k+' modified; detach to use a custom fitting');
 insist(v.dryMassKg===null?c.dryMassKg===null:close(c.dryMassKg,v.dryMassKg),'Catalogue dry mass modified; detach to use explicit custom mass');
 if(c.kind==='ELBOW')insist(close(c.radiusMm,v.radiusMm)&&close(c.angleDeg,v.angleDeg),'Catalogue elbow angle/radius modified; detach to use custom elbow');
 const n=(id:string)=>d.nodes.find(x=>x.id===id);const a=n(c.from),b=n(c.to);
 const length=value(r,'lengthMm')??value(r,'faceToFaceMm')??value(r,'oletHeightMm')??value(r,'overallLengthMm');
 if(length!==undefined)insist(!!a&&!!b&&close(distance(a,b),length),'Exact catalogue overall length '+length+' mm must match selected ports');
 if(c.kind==='GASKET'&&value(r,'gasketThicknessMm')!==undefined)insist(!!a&&!!b&&close(distance(a,b),value(r,'gasketThicknessMm')),'Exact catalogue gasket thickness '+value(r,'gasketThicknessMm')+' mm must match selected ports');
 if(c.kind==='TEE'){const center=n(c.center),branch=n(c.branch);insist(!!a&&!!b&&!!center&&!!branch&&close(distance(a,center),value(r,'runCenterMm'))&&close(distance(b,center),value(r,'runCenterMm'))&&close(distance(center,branch),value(r,'branchCenterMm')),'Exact catalogue tee run/branch center-to-end lengths must match selected ports');}
 if(c.kind==='CROSS'){const center=n(c.center),branch=n(c.branch),opp=n(c.branchOpposite??'');insist(!!a&&!!b&&!!center&&!!branch&&!!opp&&close(distance(a,center),value(r,'runCenterMm'))&&close(distance(b,center),value(r,'runCenterMm'))&&close(distance(center,branch),value(r,'branchCenterMm'))&&close(distance(center,opp),value(r,'branchCenterMm')),'Exact catalogue cross run/branch center-to-end lengths must match selected ports');}
}
export function rebindLegacyCatalogueBinding(b:CatalogueBinding|undefined,rows:Entry[]):{status:'current'|'migrated'|'unmatched';binding?:CatalogueBinding;reason?:string}{
 if(!b)return {status:'current'};
 if(b.commit===catalogueRevision){const row=rows.find(r=>r.id===b.id);return row&&JSON.stringify(bindCatalogue(row))===JSON.stringify(b)?{status:'current',binding:b}:{status:'unmatched',reason:'Catalogue snapshot mismatch for '+b.id};}
 if(b.commit!==previousCatalogueRevision)return {status:'unmatched',reason:'Unsupported catalogue commit '+b.commit+' for '+b.id};
 const row=rows.find(r=>r.id===b.id);if(!row)return {status:'unmatched',reason:'Legacy ID absent from updated catalogue: '+b.id};
 if(row.kind!==b.kind||row.nps!==b.nps||row.branchNps!==b.branchNps||row.schedule!==b.schedule||row.branchSchedule!==b.branchSchedule||row.sourceRow!==b.sourceRow)return {status:'unmatched',reason:'Legacy provenance/schedule mismatch for '+b.id};
 for(const [k,[val]] of Object.entries(b.fields)){if(!row.fields[k]||!close(val,row.fields[k][0]))return {status:'unmatched',reason:'Dimension '+k+' differs in updated catalogue for '+b.id};}
 return {status:'migrated',binding:bindCatalogue(row)};
}
export function rebindDraftLegacyCatalogue(d:AuthorDraft,rows:Entry[]):{draft:AuthorDraft;migratedIds:string[];unmatchedIds:string[]}{
 const migratedIds:string[]=[],unmatchedIds:string[]=[];
 const profiles=d.profiles.map(p=>{if(!p.catalogue||p.catalogue.commit===catalogueRevision)return p;const res=rebindLegacyCatalogueBinding(p.catalogue,rows);if(res.status==='migrated'&&res.binding){migratedIds.push(p.id);return {...p,catalogue:res.binding,nps:p.nps??res.binding.nps,schedule:p.schedule??res.binding.schedule}}unmatchedIds.push(p.id+': '+(res.reason??'unmatched'));return p});
 const components=d.components.map(c=>{if(!c.catalogue||c.catalogue.commit===catalogueRevision)return c;const res=rebindLegacyCatalogueBinding(c.catalogue,rows);if(res.status==='migrated'&&res.binding){migratedIds.push(c.id);return {...c,catalogue:res.binding}}unmatchedIds.push(c.id+': '+(res.reason??'unmatched'));return c});
 return {draft:{...d,profiles,components,revision:migratedIds.length?d.revision+1:d.revision},migratedIds,unmatchedIds};
}
export const catalogueAttributes=(r:CatalogueBinding,prefix:string)=>({[prefix+'-ID']:r.id,[prefix+'-COMMIT']:r.commit,[prefix+'-VERSION']:r.version,[prefix+'-PUBLIC-ARTIFACT']:r.file,[prefix+'-SOURCE']:r.source,[prefix+'-SOURCE-ROW']:r.sourceRow,[prefix+'-STANDARD']:r.standard,[prefix+'-VARIANT']:r.variant,[prefix+'-NPS']:r.nps,[prefix+'-SCHEDULE']:r.schedule,...(r.classRating?{[prefix+'-CLASS']:r.classRating}:{}),...(r.facing&&r.facing!=='NA'?{[prefix+'-FACING']:r.facing}:{}),[prefix+'-FIELDS']:JSON.stringify(r.fields),[prefix+'-NOTE']:r.note});
