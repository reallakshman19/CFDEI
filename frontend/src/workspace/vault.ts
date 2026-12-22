// IndexedDB is strictly local; one transaction per immutable generation. No networking.
const dbName='CFDEI-R14-local-vault',stores=['projects','catalogs'] as const;
type Store=typeof stores[number];
function open():Promise<IDBDatabase>{return new Promise((resolve,reject)=>{try{
 const r=indexedDB.open(dbName,1);r.onupgradeneeded=()=>{for(const n of stores)if(!r.result.objectStoreNames.contains(n))r.result.createObjectStore(n,{keyPath:'key'});};
 r.onsuccess=()=>{const db=r.result;db.onversionchange=()=>db.close();resolve(db);};r.onerror=()=>reject(r.error??Error('Local database unavailable'));r.onblocked=()=>reject(Error('Close other CFDEI tabs before upgrading local storage'));
 }catch(e){reject(e);}});}
export type VaultRecord<T>={key:string;generation:number;value:T};
export async function listVault<T>(store:Store):Promise<VaultRecord<T>[]>{const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(store,'readonly'),req=tx.objectStore(store).getAll();req.onsuccess=()=>resolve(req.result as VaultRecord<T>[]);req.onerror=()=>reject(req.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}
export async function getVault<T>(store:Store,key:string):Promise<VaultRecord<T>|undefined>{const db=await open();try{return await new Promise((resolve,reject)=>{const tx=db.transaction(store,'readonly'),req=tx.objectStore(store).get(key);req.onsuccess=()=>resolve(req.result as VaultRecord<T>|undefined);req.onerror=()=>reject(req.error);tx.onabort=()=>reject(tx.error);});}finally{db.close();}}
// expected=undefined permits creation only; stale readers never overwrite another tab.
export async function putVault<T>(store:Store,key:string,value:T,expected?:number):Promise<VaultRecord<T>>{
 const db=await open();try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction(store,'readwrite'),s=tx.objectStore(store),req=s.get(key);let failure:unknown;
  const record={key,generation:(expected??0)+1,value};req.onsuccess=()=>{try{
   const previous=req.result as VaultRecord<T>|undefined;
   if(expected===undefined?previous!==undefined:previous?.generation!==expected){failure=Error('Storage revision conflict; reload or export your unsaved copy. Nothing overwritten.');tx.abort();return;}
   s.put(record);
  }catch(e){failure=e;tx.abort();}};
  tx.oncomplete=()=>resolve(record);tx.onabort=()=>reject(failure??tx.error??Error('Local transaction aborted'));tx.onerror=()=>{failure??=tx.error;};
 });}finally{db.close();}
}
