/* Only generated Pages artifacts may enter this Service Worker's Cache Storage. */
const config = /*__CFDEI_OFFLINE_CONFIG__*/ {};
const scope = new URL(self.registration.scope);
if(scope.pathname!==config.base)throw new Error("Unexpected CFDEI offline scope");
const namespace="cfdei:precache:"+scope.pathname+":";
const cacheName=namespace+config.version;
const index=new URL("index.html",scope).href;
const files=new Map(config.entries.map(([file,digest])=>[new URL(file,scope).href,digest]));
const assetPath=scope.pathname+"assets/";
const isShell=url=>url.origin===scope.origin&&(url.pathname===scope.pathname||url.pathname===scope.pathname+"index.html")&&!url.search;
const scopedClient=url=>isShell(new URL(url.split("?")[0]));

async function verifiedFetch(url,digest){
  const response=await fetch(url,{cache:"reload",credentials:"omit",redirect:"error"});
  if(!response.ok||response.type==="opaque"||response.url!==url)throw new Error("Unavailable offline asset");
  const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",await response.clone().arrayBuffer()));
  if(Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("")!==digest)throw new Error("Offline asset differs from its build");
  return response;
}
async function hasBuild(){
  const storage=await caches.open(cacheName);
  const urls=new Set((await storage.keys()).map(r=>r.url));
  return [...files.keys()].every(url=>urls.has(url));
}
let preparing;
function prepare(){
  // Verify every response before writing any entry; a partial deployment must
  // not replace the active version or signal an offline-ready build.
  if(!preparing)preparing=(async()=>{
    const responses=await Promise.all([...files].map(async ([url,digest])=>[url,await verifiedFetch(url,digest)]));
    const cache=await caches.open(cacheName);
    for(const [url,response] of responses)await cache.put(url,response);
  })().finally(()=>{preparing=undefined;});
  return preparing;
}
self.addEventListener("install",event=>{
  event.waitUntil(prepare().catch(async error=>{await caches.delete(cacheName);throw error;}));
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    // Keep one previous verified asset generation for pages that have not
    // reloaded yet. Never use an older HTML document or an older manifest.
    const older=(await caches.keys()).filter(k=>k.startsWith(namespace)&&k!==cacheName);
    await Promise.all(older.slice(0,-1).map(k=>caches.delete(k)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch",event=>{
  const req=event.request,url=new URL(req.url);
  if(req.method!=="GET"||url.origin!==scope.origin||url.search||req.headers.has("range")||req.headers.has("authorization"))return;
  const known=req.mode==="navigate"&&isShell(url)?index:files.has(url.href)?url.href:null;
  if(known){
    event.respondWith((async()=>{
      const cache=await caches.open(cacheName);
      const hit=await cache.match(known);
      if(hit)return hit;
      // Repair a missing static entry only after confirming it belongs to this version.
      const response=await verifiedFetch(known,files.get(known));
      await cache.put(known,response.clone());
      return response;
    })());
  }else if(url.pathname.startsWith(assetPath)&&/-[A-Za-z0-9_-]{8,}\.(js|css)$/.test(url.pathname)){
    // Previous hashed assets are only a compatibility bridge for old tabs, not
    // a runtime cache. A miss goes directly to the network; no HTML fallback.
    event.respondWith((async()=>{
      const keys=(await caches.keys()).filter(k=>k.startsWith(namespace)&&k!==cacheName).reverse();
      for(const key of keys){
        const match=await (await caches.open(key)).match(url.href);
        if(match)return match;
      }
      return fetch(req);
    })());
  }
});
self.addEventListener("message",event=>{
  if(!event.source?.url||!scopedClient(event.source.url)||!event.ports[0])return;
  const reply=value=>event.ports[0].postMessage(value);
  const kind=event.data?.type;
  if(kind==="CFDEI_STATUS"||kind==="CFDEI_PREPARE"){
    event.waitUntil((async()=>{
      try{
        if(kind==="CFDEI_PREPARE"&&!await hasBuild())await prepare();
        const complete=await hasBuild();reply({ok:true,version:config.version,complete});
      }catch{reply({ok:false,reason:"cache-unavailable"});}
    })());
  }else if(kind==="CFDEI_ACTIVATE"){
    event.waitUntil((async()=>{
      try{
        if(!await hasBuild()){reply({ok:false,reason:"cache-unavailable"});return;}
        const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});
        if(clients.some(c=>c.id!==event.source.id&&scopedClient(c.url))){reply({ok:false,reason:"other-tabs"});return;}
        if(event.data?.expectedVersion!==undefined&&event.data.expectedVersion!==config.version){reply({ok:false,reason:"version-mismatch"});return;}
        // IR04: acknowledge only after skipWaiting resolves. Early reply
        // before the activation request caused an observed Chromium stall.
        // This is not an automatic reload, nor proof of controllerchange.
        await self.skipWaiting();
        reply({ok:true,version:config.version,complete:true});
      }catch(error){reply({ok:false,reason:"activation-failed"});}
    })());
  }
});
