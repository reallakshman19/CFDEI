import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {anyBrowserRun,onBrowserRunsChange} from "../engineering/browserRuns";

type Reply={ok:boolean;version?:string;complete?:boolean;reason?:string};
type InstallEvent=Event&{prompt:()=>Promise<void>;userChoice:Promise<{outcome:"accepted"|"dismissed"}>};
type NetworkMessage="CFDEI_STATUS"|"CFDEI_PREPARE"|"CFDEI_ACTIVATE";
const subscribeOnline=(change:()=>void)=>{
 window.addEventListener("online",change);window.addEventListener("offline",change);
 return ()=>{window.removeEventListener("online",change);window.removeEventListener("offline",change);};
};
const readOnline=()=>navigator.onLine;
export const useOnlineStatus=()=>useSyncExternalStore(subscribeOnline,readOnline,()=>true);
const appBuild=()=>document.querySelector<HTMLMetaElement>('meta[name="cfdei-offline-build"]')?.content;

function send(worker:ServiceWorker,type:NetworkMessage,expectedVersion?:string){
  return new Promise<Reply>((resolve,reject)=>{
    const channel=new MessageChannel();
    const finish=()=>{window.clearTimeout(timer);channel.port1.close();};
    const timer=window.setTimeout(()=>{finish();reject(new Error("Offline service worker did not respond"));},
      type==="CFDEI_PREPARE"?120000:5000);
    channel.port1.onmessage=e=>{finish();resolve(e.data);};
    channel.port1.onmessageerror=()=>{finish();reject(new Error("Unable to read offline worker state"));};
    try{worker.postMessage({type,...(expectedVersion?{expectedVersion}:{})},[channel.port2]);}catch(error){finish();reject(error);}
  });
}

export function OfflineDelivery({reloadBlocked=false}:{reloadBlocked?:boolean}){
  const build=appBuild();
  const supported=window.isSecureContext&&"serviceWorker" in navigator&&"caches" in window;
  const online=useOnlineStatus(),busy=useSyncExternalStore(onBrowserRunsChange,anyBrowserRun,()=>false);
  const registration=useRef<ServiceWorkerRegistration|null>(null);
  const blockedNow=useRef(reloadBlocked);blockedNow.current=reloadBlocked;
  const inspect=useRef<()=>void>(()=>{});
  const observe=useRef<(r:ServiceWorkerRegistration)=>void>(()=>{});
  const [current,setCurrent]=useState<Reply|null>(null);
  const [waiting,setWaiting]=useState(false);
  const [install,setInstall]=useState<InstallEvent|null>(null);
  const [working,setWorking]=useState(false);
  const [note,setNote]=useState("");
  const [originCheck,setOriginCheck]=useState<{state:"unchecked"|"checking"|"responded"|"unreachable";version?:string;at?:string}>({state:"unchecked"});
  useEffect(()=>{
    if(!build||!supported)return;
    const sw=navigator.serviceWorker;
    let alive=true,serial=0,observed:ServiceWorkerRegistration|null=null;
    const watched=new Set<ServiceWorker>();
    async function sync(){
      const seq=++serial,controller=sw.controller;
      if(!alive)return;
      setWaiting(Boolean(observed?.waiting));
      if(!controller){setCurrent(null);return;}
      try{
        const answer=await send(controller,"CFDEI_STATUS");
        if(alive&&seq===serial&&sw.controller===controller)setCurrent(answer);
      }catch{
        if(alive&&seq===serial)setCurrent({ok:false});
      }
    }
    const onWorkerState=()=>{
      if(!alive)return;
      if([...watched].some(w=>w.state==="redundant")&&!observed?.active&&!observed?.waiting)
        setNote("Offline setup did not finish. Stay connected and retry.");
      void sync();
    };
    const watch=()=>{
      for(const worker of [observed?.installing,observed?.waiting,observed?.active])if(worker&&!watched.has(worker)){watched.add(worker);worker.addEventListener("statechange",onWorkerState);}
      void sync();
    };
    const onInstall=(e:Event)=>{e.preventDefault();if(alive)setInstall(e as InstallEvent);};
    const onInstalled=()=>{if(alive)setInstall(null);};
    const onVisible=()=>{if(document.visibilityState==="visible")void sync();};
    const onController=()=>{if(alive)setNote("");void sync();};
    sw.addEventListener("controllerchange",onController);
    document.addEventListener("visibilitychange",onVisible);
    window.addEventListener("beforeinstallprompt",onInstall);
    window.addEventListener("appinstalled",onInstalled);
    inspect.current=()=>void sync();
    const bind=(r:ServiceWorkerRegistration)=>{
      if(!alive)return;
      if(observed!==r){observed?.removeEventListener("updatefound",watch);r.addEventListener("updatefound",watch);}
      observed=r;registration.current=r;watch();
    };
    observe.current=bind;
    const base=import.meta.env.BASE_URL;
    void sw.register(base+"cfdei-sw.js",{scope:base,updateViaCache:"none"}).then(bind).catch(()=>{
      if(!alive)return;
      setNote("Offline setup could not start in this browser. Stay connected and retry.");
      void sync();
    });
    return ()=>{
      alive=false;++serial;registration.current=null;inspect.current=()=>{};observe.current=()=>{};
      sw.removeEventListener("controllerchange",onController);
      document.removeEventListener("visibilitychange",onVisible);
      window.removeEventListener("beforeinstallprompt",onInstall);
      window.removeEventListener("appinstalled",onInstalled);
      observed?.removeEventListener("updatefound",watch);
      for(const w of watched)w.removeEventListener("statechange",onWorkerState);
    };
  },[build,supported]);
  if(!build)return null;
  const otherBuild=Boolean(current?.version&&current.version!==build);
  const ready=Boolean(current?.ok&&current.complete&&current.version===build);
  const lock=busy||working||reloadBlocked;
  async function check(){
    if(!online||working)return;
    setWorking(true);setNote("");
    try {
      const base=import.meta.env.BASE_URL,sw=navigator.serviceWorker;
      const reg=registration.current??await sw.register(base+"cfdei-sw.js",{scope:base,updateViaCache:"none"});
      observe.current(reg);
      const controller=sw.controller;
      if(controller&&!otherBuild&&!ready){
        const answer=await send(controller,"CFDEI_PREPARE");
        if(!answer.ok||!answer.complete)setNote("Could not complete the offline cache. Keep this tab online and retry.");
      }
      await reg.update();
      setWaiting(Boolean(reg.waiting));inspect.current();
    }catch{setNote("Could not check the offline build. The current tab has not been reloaded.");}
    finally{setWorking(false);}
  }
  // Explicit same-origin probe, not a background request. The scoped service
  // worker deliberately bypasses URL queries, so this cannot be a cached shell.
  async function checkOrigin(){
    if(!online||originCheck.state==="checking")return;
    setOriginCheck({state:"checking"});const controller=new AbortController();
    const timer=window.setTimeout(()=>controller.abort(),5000);
    try{
      const url=new URL(import.meta.env.BASE_URL+"cfdei-offline-build.json",location.origin);
      url.searchParams.set("cfdei-origin-check",String(Date.now()));
      const response=await fetch(url,{cache:"no-store",credentials:"omit",redirect:"error",signal:controller.signal});
      const m=await response.json();
      if(!response.ok||m.base!==import.meta.env.BASE_URL||typeof m.version!=="string"||!/^([a-f0-9]{20})$/.test(m.version))throw Error("Expected Pages manifest not reachable");
      setOriginCheck({state:"responded",version:m.version,at:new Date().toLocaleTimeString()});
    }catch{setOriginCheck({state:"unreachable",at:new Date().toLocaleTimeString()});}
    finally{window.clearTimeout(timer);}
  }
  async function activate(){
    const worker=registration.current?.waiting;
    if(!worker||anyBrowserRun()||reloadBlocked||working)return;
    setWorking(true);setNote("");
    try{
      const target=await send(worker,"CFDEI_STATUS");
      if(!target.ok||!target.complete||!target.version||target.version===build||registration.current?.waiting!==worker||anyBrowserRun()||blockedNow.current){setNote("Update identity, verified cache or safe reload state changed; check again. This tab was not reloaded.");return;}
      const answer=await send(worker,"CFDEI_ACTIVATE",target.version);
      if(answer.ok&&answer.version!==undefined&&(answer.version!==target.version||!answer.complete)){setNote("Update acknowledgement does not match the reviewed cache; check again. This tab was not reloaded.");return;}
      if(!answer.ok)setNote(answer.reason==="other-tabs"
        ?"Close other CFDEI tabs or windows before applying the update. Their work was not interrupted."
        :"The update could not be applied. This tab was not reloaded.");
      else setNote("Activation requested. Wait for Reload updated app, or retry if it remains unavailable.");
    }catch{setNote("The update could not be confirmed. This tab was not reloaded.");}
    finally{setWorking(false);inspect.current();}
  }
  async function promptInstall(){
    if(!install)return;
    setInstall(null);
    try{await install.prompt();await install.userChoice;}catch{/* Installation is optional; the tab still works. */}
  }
  const status=!supported?"Offline installation needs a supported browser on HTTPS or localhost."
    :otherBuild?"Updated build is cached. Reload this tab when ready."
    :ready?online?"Ready to open offline.":"Offline: using the cached desktop build."
    :online?"Preparing offline access. Keep this tab online until ready.":"Offline readiness is not verified for this build.";
  return <section className="offline-delivery" aria-label="Desktop offline access">
    <div>
      <p data-offline-status data-offline-ready={ready?"yes":"no"} data-offline-build={current?.version??""} role="status">{status}</p>
      <details><summary>Offline access details</summary>      <p className="offline-origin-summary" data-origin-state={originCheck.state}>Pages origin: {originCheck.state==="responded"?"responded at "+originCheck.at:originCheck.state==="unreachable"?"no valid response at "+originCheck.at:originCheck.state==="checking"?"checking…":"not checked"} · Browser reports {online?"online":"offline"} (not an origin test).</p>
<p>Local calculators work offline after setup. Native jobs and authenticated exports still require a connection.</p>
      <p data-cache-readiness>Verified cache: {ready?"ready for the current build":otherBuild?"another build is cached":"not verified"}.{originCheck.version?" Origin response build: "+originCheck.version+".":""} An existing verified cache can still work if the origin is unreachable. A past check is not a continuing connection guarantee.</p>
      <button disabled={!online||originCheck.state==="checking"} onClick={()=>void checkOrigin()}>Check origin reachability</button>
      </details>
      {note&&!otherBuild&&<p data-offline-note>{note}</p>}
      {waiting&&!otherBuild&&<p data-offline-update>Update downloaded. Your current calculation and case stay open.</p>}
      {otherBuild&&<p>Export any cases you want to keep outside this browser before reloading.</p>}
      {(waiting||otherBuild)&&reloadBlocked&&<p>Export a native draft or screening batch if needed, then return to the local workbench to update.</p>}
      {(waiting||otherBuild)&&busy&&<p>Finish or cancel the current browser calculation before updating.</p>}
    </div>
    {supported&&<div className="local-actions">
      {install&&<button onClick={()=>void promptInstall()}>Install desktop app</button>}
      {!otherBuild&&<button disabled={!online||working} onClick={()=>void check()}>{ready?"Check for offline update":"Prepare offline access"}</button>}
      {waiting&&!otherBuild&&<button disabled={lock} onClick={()=>void activate()}>Apply downloaded update</button>}
      {otherBuild&&<button disabled={lock||!current?.complete} onClick={()=>{
        if(!anyBrowserRun()&&!reloadBlocked&&current?.complete)window.location.reload();
      }}>Reload updated app</button>}
    </div>}
  </section>;
}
