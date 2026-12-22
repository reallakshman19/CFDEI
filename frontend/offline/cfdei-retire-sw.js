// Use only in a separately approved rollback to the pre-H4 Pages artifact.
const scope=new URL(self.registration.scope);
if(scope.pathname!=="/CFDEI/")throw new Error("Unexpected CFDEI rollback scope");
const namespace="cfdei:precache:"+scope.pathname+":";
self.addEventListener("install",event=>event.waitUntil(self.skipWaiting()));
self.addEventListener("activate",event=>event.waitUntil((async()=>{
  const names=await caches.keys();
  await Promise.all(names.filter(name=>name.startsWith(namespace)).map(name=>caches.delete(name)));
  await self.registration.unregister();
})()));
// Intentionally no fetch handler, forced reload, storage wipe, or network write.
