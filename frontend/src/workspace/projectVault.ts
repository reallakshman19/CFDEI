import {newCaseContext} from '../engineering/casePresentation.ts';
import {readProject,withDigest,type LocalDraft,type LocalProject} from '../engineering/project.ts';
import {normalizeGraph,sections,type RawGraph} from '../engineering/uxml/model.ts';
import {importUxml,type ImportedGeometry} from '../engineering/uxml/parse.ts';
import {sha256} from './catalog.ts';
import {validateDrafts,type NamedDraft} from './projectDrafts.ts';
export type AssetSnapshot={format:'UXML';fileName:string;sourceSha256:string;originalBase64:string;id:string;revision:number;graph:RawGraph;changes:string[];exportLocks:string[]};
export type Revision={number:number;savedUtc:string;caseJson:string;caseSha256:string;asset?:AssetSnapshot;assetSha256?:string};
export type NamedCase={id:string;name:string;revisions:Revision[]};
export type NamedProject={schema:'CFDEI-named-project/1';id:string;name:string;createdUtc:string;cases:NamedCase[];drafts?:NamedDraft[]};
export const PROJECT_LIMIT=48*1024*1024;
const fail=(m:string):never=>{throw Error('Project: '+m);};
const clean=(v:unknown,max:number)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const validDate=(v:unknown)=>typeof v==='string'&&Number.isFinite(Date.parse(v));
function inspectJson(v:unknown){const stack:[unknown,number][]=[[v,0]];let count=0;while(stack.length){const [x,d]=stack.pop()!;if(++count>3e6||d>64)fail('JSON nesting or node limit');if(typeof x==='number'&&!Number.isFinite(x))fail('nonfinite number');if(x&&typeof x==='object'){for(const [k,val] of Object.entries(x)){if(['__proto__','prototype','constructor'].includes(k))fail('unsafe JSON key');stack.push([val,d+1]);}}}}
const encoder=new TextEncoder();
function bounded(raw:string){if(encoder.encode(raw).length>PROJECT_LIMIT)fail('48 MiB portable project limit; export separate projects or smaller histories');}
function base64(bytes:Uint8Array){let s='';for(let i=0;i<bytes.length;i+=16384)s+=String.fromCharCode(...bytes.subarray(i,i+16384));return btoa(s);}
function unbase64(s:string){if(typeof s!=='string'||s.length>14*1024*1024||!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(s))fail('invalid source encoding');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
export function newProject(name:string):NamedProject{if(!clean(name.trim(),120))fail('enter a project name, 1–120 characters');return {schema:'CFDEI-named-project/1',id:'PROJ-'+crypto.randomUUID(),name:name.trim(),createdUtc:new Date().toISOString(),cases:[]};}
async function snapshotAsset(g:ImportedGeometry):Promise<AssetSnapshot>{
 const bytes=new Uint8Array(await g.original.arrayBuffer()),s=g.draft.source;if(await sha256(bytes)!==s.sha256||bytes.length!==s.sizeBytes)fail('original UXML bytes no longer match source');
 const a:AssetSnapshot={format:'UXML',fileName:s.fileName,sourceSha256:s.sha256,originalBase64:base64(bytes),id:g.draft.id,revision:g.draft.revision,graph:g.draft.graph,changes:g.draft.changes,exportLocks:g.draft.exportLocks};
 return a;
}
export async function restoreAsset(a:AssetSnapshot):Promise<ImportedGeometry>{
 if(!a||a.format!=='UXML'||!clean(a.fileName,512)||!/^uxml-[A-Za-z0-9-]+$/.test(a.id)||!Number.isSafeInteger(a.revision)||a.revision<0||!Array.isArray(a.changes)||!Array.isArray(a.exportLocks)||[...a.changes,...a.exportLocks].some(x=>typeof x!=='string'||x.length>10000))fail('invalid UXML asset metadata');
 const bytes=unbase64(a.originalBase64);if(await sha256(bytes)!==a.sourceSha256)fail('original source checksum mismatch');
 const parsed=await importUxml(new File([bytes],a.fileName,{type:'application/xml'}));inspectJson(a.graph);
 if(!a.graph||sections.some(k=>!Array.isArray(a.graph[k]))||a.revision===0&&JSON.stringify(a.graph)!==JSON.stringify(parsed.draft.graph))fail('invalid or changed revision-zero graph');
 return {original:parsed.original,draft:normalizeGraph(a.graph,parsed.draft.source,a.id,a.revision,a.exportLocks,a.changes)};
}
export async function appendRevision(doc:NamedProject,p:LocalProject,name:string,geometry?:ImportedGeometry|null){
 if(!p.case_context||!clean(name.trim(),120))fail('case identity and name required');
 const named={...p,case_context:{...p.case_context!,name:name.trim()}};
 const complete=await withDigest(named);if(!complete.input_sha256)fail('canonical digest unavailable');
 const caseJson=JSON.stringify(complete);bounded(caseJson);readProject(caseJson);
 const existing=doc.cases.find(c=>c.id===named.case_context.id);
 if(existing&&existing.revisions.length>=100)fail('100-revision limit per case; duplicate into a new case');
 if(!existing&&doc.cases.length>=100)fail('100-case limit per project');
 const asset=geometry?await snapshotAsset(geometry):undefined;
 if(p.geometry_binding&&!p.geometry_binding.stale&&(!asset||asset.id!==p.geometry_binding.span.geometryId||asset.revision!==p.geometry_binding.span.geometryRevision||asset.sourceSha256!==p.geometry_binding.span.sourceSha256))fail('active geometry binding needs its exact source and revision');
 const rev:Revision={number:(existing?.revisions.length??0)+1,savedUtc:new Date().toISOString(),caseJson,caseSha256:await sha256(caseJson),...(asset?{asset,assetSha256:await sha256(JSON.stringify(asset))}:{})};
 const updated:NamedCase={id:named.case_context.id,name:name.trim(),revisions:[...(existing?.revisions??[]),rev]};
 const next:NamedProject={...doc,cases:existing?doc.cases.map(c=>c.id===updated.id?updated:c):[...doc.cases,updated]};bounded(JSON.stringify(next));return next;
}
export async function portableProject(doc:NamedProject){const payload=JSON.stringify(doc);bounded(payload);const result=JSON.stringify({schema:'CFDEI-project-portable/1',payload,sha256:await sha256(payload)});bounded(result);return result;}
export async function validateProject(raw:string):Promise<NamedProject>{
 bounded(raw);const e=JSON.parse(raw);if(e.schema!=='CFDEI-project-portable/1'||typeof e.payload!=='string'||await sha256(e.payload)!==e.sha256)fail('portable digest mismatch or unsupported schema');const p=JSON.parse(e.payload) as NamedProject;inspectJson(p);
 if(p.schema!=='CFDEI-named-project/1'||!/^PROJ-[a-f0-9-]{36}$/.test(p.id)||!clean(p.name,120)||!validDate(p.createdUtc)||!Array.isArray(p.cases)||p.cases.length>100)fail('unsupported project metadata');
 const ids=new Set<string>();for(const c of p.cases){if(!/^CASE-[A-Z0-9]{8,32}$/.test(c.id)||ids.has(c.id)||!clean(c.name,120)||!Array.isArray(c.revisions)||!c.revisions.length||c.revisions.length>100)fail('invalid case history');ids.add(c.id);
  for(let i=0;i<c.revisions.length;i++){const r=c.revisions[i];if(r.number!==i+1||!validDate(r.savedUtc))fail('revision order');await readRevision(r,c.id,false);}
 }
 await validateDrafts(p.drafts);
 return p;
}
export async function readRevision(r:Revision,expectedId:string,duplicate=false):Promise<{draft:LocalDraft;geometry:ImportedGeometry|null;historical:LocalProject}>{
 if(typeof r.caseJson!=='string'||await sha256(r.caseJson)!==r.caseSha256)fail('case snapshot checksum mismatch');const p=JSON.parse(r.caseJson);inspectJson(p);
 const d=readProject(r.caseJson);if(d.caseContext?.id!==expectedId)fail('case identity mismatch');
 const recalc=await withDigest(p);if(!recalc.input_sha256||recalc.input_sha256!==p.input_sha256||recalc.canonical_input!==p.canonical_input)fail('case canonical input mismatch');
 let geometry:ImportedGeometry|null=null;if(r.asset){if(await sha256(JSON.stringify(r.asset))!==r.assetSha256)fail('asset snapshot checksum mismatch');geometry=await restoreAsset(r.asset);}
 if(d.geometryBinding){const b=d.geometryBinding.span;if(!d.geometryBinding.stale&&(!geometry||geometry.draft.id!==b.geometryId||geometry.draft.revision!==b.geometryRevision||geometry.draft.source.sha256!==b.sourceSha256))fail('source binding mismatch');d.geometryBinding={...d.geometryBinding,stale:true};}
 // Reopening history never resurrects current results, a modal or fluid adoption.
 if(duplicate)d.caseContext={...newCaseContext((d.caseContext?.name??'Case')+' copy'),...(d.caseContext?.geometry?{geometry:d.caseContext.geometry}:{})};
 d.inputOrigin='Named project history · inputs only; recalculate and reapply source if needed';
 return {draft:d,geometry,historical:p as LocalProject};
}
