// Connects the separate network editors to the project library without coupling them.
// An editor is replaced only through its own preview-and-confirm step. Local storage only.
import {useEffect,useRef} from 'react';
export const DRAFT_KINDS={
 NETWORK:{title:'Network / section draft',storage:'cfdei-network-foundation-v1',family:null},
 FLARE:{title:'AIV flare network',storage:'cfdei-flare-network-v1',family:'AIV'},
 AIV_POINT:{title:'AIV point candidate plan',storage:'cfdei-aiv-point-candidate-plan-v1',family:'AIV'},
 AIV_FATIGUE:{title:'AIV fatigue connections',storage:'cfdei-aiv-fatigue-plan-v1',family:'AIV'},
 FIP:{title:'FIP acoustic network',storage:'cfdei-fip-network-v1',family:'FIP'},
 SBC:{title:'SBC topology',storage:'cfdei-sbc-topology-v1',family:'SBC'},
 TRANSIENT:{title:'Transient reach',storage:'cfdei-transient-reach-v1',family:'TRANS'},
 CAVITATION:{title:'Cavitation / flashing network',storage:'cfdei-cavitation-network-v1',family:'CAV_FLASH'},
 // These two share a mechanism tab with another editor, so they carry their own route.
 SLUG:{title:'Slug momentum route',storage:'cfdei-slug-candidate-v1',family:'SLUG'},
 FIT_NETWORK:{title:'FIT modal network',storage:'cfdei-fit-network-modal-v1',family:'FIT_NETWORK'},
} as const;
export type DraftKind=keyof typeof DRAFT_KINDS;
export const draftKindIds=Object.keys(DRAFT_KINDS) as DraftKind[];
export const isDraftKind=(x:unknown):x is DraftKind=>draftKindIds.includes(x as DraftKind);
/** current: applied document JSON, or null when there is none. blocked: reason a replacement cannot be offered now. */
export type DraftEditor={current:()=>string|null;propose:(json:string,label:string)=>void;blocked:()=>string|null};
const editors=new Map<DraftKind,DraftEditor>(),pending=new Map<DraftKind,{json:string;label:string}>(),listeners=new Set<()=>void>();
let version=0;
const changed=()=>{version++;listeners.forEach(f=>f());};
export const registryVersion=()=>version;
export const subscribeRegistry=(f:()=>void)=>{listeners.add(f);return ()=>{listeners.delete(f);};};
export function registerEditor(kind:DraftKind,editor:DraftEditor):()=>void{
 editors.set(kind,editor);changed();
 const waiting=pending.get(kind);if(waiting){pending.delete(kind);editor.propose(waiting.json,waiting.label);}
 return ()=>{if(editors.get(kind)===editor){editors.delete(kind);changed();}};
}
export const editorFor=(kind:DraftKind)=>editors.get(kind);
/** Offers a draft to its editor; an editor that is not loaded yet receives it when it mounts. */
export function offerDraft(kind:DraftKind,json:string,label:string):void{
 const editor=editors.get(kind);
 if(editor){const reason=editor.blocked();if(reason)throw Error(reason);editor.propose(json,label);return;}
 if(kind==='AIV_POINT')throw Error('Open its flare network, run the source case, then open the point candidate workspace first. The plan is bound to that exact source receipt.');
 if(kind==='AIV_FATIGUE')throw Error('Open its flare network, then the point candidate workspace first. The connections belong to that network.');
 pending.set(kind,{json,label});
}
export function useDraftEditor(kind:DraftKind|null,editor:DraftEditor):void{
 const latest=useRef(editor);latest.current=editor;
 useEffect(()=>kind?registerEditor(kind,{current:()=>latest.current.current(),propose:(j,l)=>latest.current.propose(j,l),blocked:()=>latest.current.blocked()}):undefined,[kind]);
}

// Browser quick-save: one active slot per editor. Saving a different document used to
// destroy the earlier one; the displaced draft is now kept until it is removed explicitly.
export const KEPT_LIMIT=20;
export type KeptDraft={documentId:string;displacedUtc:string;json:string};
const keptKey=(kind:DraftKind)=>DRAFT_KINDS[kind].storage+'/kept';
export function draftDocumentId(json:string):string|null{
 try{const d=JSON.parse(json),id=d?.graph?.documentId??d?.documentId;return typeof id==='string'?id:null;}catch{return null;}
}
export const slotDraft=(kind:DraftKind)=>localStorage.getItem(DRAFT_KINDS[kind].storage);
export function keptDrafts(kind:DraftKind):KeptDraft[]{
 const raw=localStorage.getItem(keptKey(kind));if(!raw)return [];
 const list=JSON.parse(raw);
 if(!Array.isArray(list)||list.some(x=>typeof x?.documentId!=='string'||typeof x?.displacedUtc!=='string'||typeof x?.json!=='string'))throw Error('Kept browser drafts are unreadable; nothing was changed.');
 return list;
}
/** Returns the identity of a displaced draft that was kept, or null. Throws before touching the slot. */
export function saveSlot(kind:DraftKind,json:string):string|null{
 const key=DRAFT_KINDS[kind].storage,old=localStorage.getItem(key),id=draftDocumentId(json),oldId=old===null?null:draftDocumentId(old)??'UNREADABLE';
 let moved:string|null=null;
 if(old!==null&&oldId!==id){
  const kept=keptDrafts(kind).filter(x=>x.json!==old);
  if(kept.length>=KEPT_LIMIT)throw Error(KEPT_LIMIT+' earlier '+DRAFT_KINDS[kind].title+' drafts are already kept in this browser. Save them to a named project and remove the browser copies first. Nothing was overwritten.');
  localStorage.setItem(keptKey(kind),JSON.stringify([...kept,{documentId:oldId!,displacedUtc:new Date().toISOString(),json:old}]));moved=oldId;
 }
 localStorage.setItem(key,json);changed();return moved;
}
export const keptNote=(id:string|null)=>id?' Earlier draft '+id+' was kept; find it under Offline projects.':'';
export function removeKept(kind:DraftKind,entry:KeptDraft):void{
 const next=keptDrafts(kind).filter(x=>x.json!==entry.json||x.displacedUtc!==entry.displacedUtc);
 if(next.length)localStorage.setItem(keptKey(kind),JSON.stringify(next));else localStorage.removeItem(keptKey(kind));changed();
}
