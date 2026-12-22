import {normalizeGraph,type GeometryDraft} from "./model.ts";
import type {ImportedGeometry} from "./parse.ts";
type Saved={key:string;draft:GeometryDraft;original:Blob};
const dbName="CFDEI-geometry-v1",storeName="drafts";
function db():Promise<IDBDatabase>{
 return new Promise((resolve,reject)=>{
  const req=indexedDB.open(dbName,1);
  req.onupgradeneeded=()=>{req.result.createObjectStore(storeName,{keyPath:"key"});};
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
export async function saveGeometry(draft:GeometryDraft,original:Blob){
 const database=await db();try{await new Promise<void>((resolve,reject)=>{
  const tx=database.transaction(storeName,"readwrite");
  // Save snapshots by identity/revision so deliberate saves never overwrite a
  // distinct case. The recent pointer is only updated by Save geometry draft.
  const store=tx.objectStore(storeName),key=draft.id+":"+draft.revision;
  store.put({key,draft,original} satisfies Saved);store.put({key:"recent",snapshotKey:key});
  tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
 });}finally{database.close();}
}
export async function restoreGeometry():Promise<ImportedGeometry|null>{
 const database=await db();try{const saved=await new Promise<ImportedGeometry|null>((resolve,reject)=>{
  const tx=database.transaction(storeName,"readonly"),store=tx.objectStore(storeName);
  const recent=store.get("recent");recent.onerror=()=>reject(recent.error);
  recent.onsuccess=()=>{const key=recent.result?.snapshotKey;if(!key){resolve(null);return;}const req=store.get(key);req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{const s=req.result as Saved|undefined;resolve(s?{draft:s.draft,original:s.original}:null);};};
 });
 if(!saved)return null;
 const bytes=await saved.original.arrayBuffer(),digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
 if(digest!==saved.draft.source.sha256||bytes.byteLength!==saved.draft.source.sizeBytes)throw Error("Saved original UXML digest mismatch");
 const d=saved.draft;
 return {draft:normalizeGraph(d.graph,d.source,d.id,d.revision,d.exportLocks,d.changes),original:saved.original};
 }finally{database.close();}
}
