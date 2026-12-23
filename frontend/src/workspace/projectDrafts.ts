// Immutable network-editor drafts inside a named project. Inputs only: no receipt, result
// or adoption is stored here, and reopening a draft always clears its review ticks.
import {parseFatiguePlan} from './aivFatigue.ts';
import {parsePointPlan} from './aivPointCandidate.ts';
import {readCav} from './cavitationNetwork.ts';
import {sha256} from './catalog.ts';
import {isDraftKind,type DraftKind} from './draftRegistry.ts';
import {readFip} from './fipNetwork.ts';
import {readFitNetwork} from './fitNetworkCandidate.ts';
import {parseFlare,readFlare} from './flareNetwork.ts';
import {parseNetworkJson} from './networkDocument.ts';
import {readSbc} from './sbcTopology.ts';
import {readSlug} from './slugCandidate.ts';
import {readTransient} from './transientReach.ts';
export type DraftRevision={number:number;savedUtc:string;draftJson:string;draftSha256:string};
export type NamedDraft={id:string;kind:DraftKind;name:string;documentId:string;revisions:DraftRevision[]};
export const DRAFT_BYTES=5*1024*1024,DRAFTS_PER_PROJECT=100,REVISIONS_PER_DRAFT=100;
const fail=(m:string):never=>{throw Error('Project draft: '+m);};
const cleanName=(v:unknown):v is string=>typeof v==='string'&&v.trim().length>0&&v.length<=120&&!/[\u0000-\u001f\u007f]/.test(v);
/** Validates with the editor's own reader and returns the reopenable form, reviews cleared. */
export function readDraft(kind:DraftKind,json:string):{documentId:string;reopened:string}{
 if(typeof json!=='string'||new TextEncoder().encode(json).length>DRAFT_BYTES)fail('draft exceeds 5 MiB');
 const graph=<T extends {graph:{documentId:string}}>(x:T)=>({documentId:x.graph.documentId,reopened:JSON.stringify(x)});
 switch(kind){
  case 'NETWORK':{const d=parseNetworkJson(json);return {documentId:d.documentId,reopened:JSON.stringify(d)};}
  case 'FLARE':{const d=parseFlare(json);return graph(readFlare({...d,cases:d.cases.map(c=>({...c,reviewed:false}))}));}
  case 'AIV_POINT':{const p=parsePointPlan(json),clear=<T extends {reviewed:boolean}>(x:T)=>({...x,reviewed:false});
   return {documentId:p.documentId,reopened:JSON.stringify({...p,acknowledged:false,modifiers:p.modifiers.map(clear),assessments:p.assessments.map(clear),paths:p.paths.map(clear)})};}
  case 'AIV_FATIGUE':{const p=parseFatiguePlan(json,true);return {documentId:p.documentId,reopened:JSON.stringify(p)};}
  case 'FIP':return graph(readFip(JSON.parse(json),true));
  case 'SBC':return graph(readSbc(JSON.parse(json),true));
  case 'TRANSIENT':return graph(readTransient(JSON.parse(json),true));
  case 'CAVITATION':return graph(readCav(JSON.parse(json),true));
  case 'SLUG':return graph({...readSlug(JSON.parse(json)),reviewed:false,historyReviewed:false});
  case 'FIT_NETWORK':return graph({...readFitNetwork(JSON.parse(json)),reviewed:false});
 }
 return fail('unsupported editor');
}
export async function readDraftRevision(draft:NamedDraft,r:DraftRevision){
 if(await sha256(r.draftJson)!==r.draftSha256)fail('checksum mismatch in '+draft.name);
 const read=readDraft(draft.kind,r.draftJson);if(read.documentId!==draft.documentId)fail('document identity mismatch in '+draft.name);return read;
}
export async function appendDraft<P extends {drafts?:NamedDraft[]}>(doc:P,kind:DraftKind,json:string,name:string,targetId?:string):Promise<{project:P;draft:NamedDraft}>{
 name=name.trim();if(!cleanName(name))fail('enter a draft name, 1–120 characters');
 const {documentId}=readDraft(kind,json),drafts=doc.drafts??[],existing=targetId?drafts.find(d=>d.id===targetId):undefined;
 if(targetId&&!existing)fail('selected draft is no longer in this project');
 if(existing&&(existing.kind!==kind||existing.documentId!==documentId))fail('that saved draft is a different network; save this one as a new draft');
 if(existing&&existing.revisions.length>=REVISIONS_PER_DRAFT)fail('100-revision limit; save as a new draft');
 if(!existing&&drafts.length>=DRAFTS_PER_PROJECT)fail('100-draft limit per project');
 const revision:DraftRevision={number:(existing?.revisions.length??0)+1,savedUtc:new Date().toISOString(),draftJson:json,draftSha256:await sha256(json)};
 const draft:NamedDraft={id:existing?.id??'DRAFT-'+crypto.randomUUID(),kind,name,documentId,revisions:[...(existing?.revisions??[]),revision]};
 return {project:{...doc,drafts:existing?drafts.map(d=>d.id===draft.id?draft:d):[...drafts,draft]},draft};
}
/** Projects saved before drafts existed have no field at all; that stays valid. */
export async function validateDrafts(raw:unknown):Promise<void>{
 if(raw===undefined)return;
 if(!Array.isArray(raw)||raw.length>DRAFTS_PER_PROJECT)fail('invalid draft list');
 const ids=new Set<string>();
 for(const d of raw as NamedDraft[]){
  if(!d||typeof d!=='object'||!/^DRAFT-[a-f0-9-]{36}$/.test(d.id)||ids.has(d.id)||!isDraftKind(d.kind)||!cleanName(d.name)||typeof d.documentId!=='string'||!Array.isArray(d.revisions)||!d.revisions.length||d.revisions.length>REVISIONS_PER_DRAFT)fail('invalid draft record');
  ids.add(d.id);
  for(let i=0;i<d.revisions.length;i++){const r=d.revisions[i];
   if(!r||r.number!==i+1||typeof r.savedUtc!=='string'||!Number.isFinite(Date.parse(r.savedUtc))||typeof r.draftJson!=='string')fail('draft revision order');
   await readDraftRevision(d,r);}
 }
}
