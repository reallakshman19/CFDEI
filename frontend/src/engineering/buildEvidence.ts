// Exact production bundle manifest and emitted worker bytes, not a guessed git SHA.
// Node/direct-kernel and offline-without-manifest runs are clearly unverified.
type BuildEvidence={status:"VERIFIED_WORKER_BYTES"|"NOT_AVAILABLE"|"MANIFEST_MISMATCH",buildVersion:string|null,workers:{asset:string;sha256:string}[]};
let cached:Promise<BuildEvidence>|undefined;
export async function buildEvidence():Promise<BuildEvidence>{
 if(typeof document==="undefined")return {status:"NOT_AVAILABLE",buildVersion:null,workers:[]};
 const version=document.querySelector<HTMLMetaElement>('meta[name="cfdei-offline-build"]')?.content??null;
 if(!version)return {status:"NOT_AVAILABLE",buildVersion:null,workers:[]};
 return cached??= (async()=>{
  const fallback:BuildEvidence={status:"NOT_AVAILABLE",buildVersion:version,workers:[]};
  try{
   const root=new URL(import.meta.env.BASE_URL,location.origin);
   // Build-time emitted hash list is embedded in the versioned offline shell,
   // avoiding a second manifest fetch and preserving true cached offline use.
   const encoded=document.querySelector<HTMLMetaElement>('meta[name="cfdei-worker-hashes"]')?.content;
   if(!encoded)return fallback;
   const entries=JSON.parse(decodeURIComponent(encoded)) as Record<string,string>;
   const workers=Object.entries(entries).filter(([k,v])=>/^assets\/worker-[A-Za-z0-9_-]+\.js$/.test(k)&&/^[a-f0-9]{64}$/.test(v));
   if(!workers.length)return fallback;
   const out:{asset:string;sha256:string}[]=[];
   for(const [asset,expected] of workers){const file=await fetch(new URL(asset,root));if(!file.ok)return fallback;const sha256=await shaTextBytes(await file.arrayBuffer());if(sha256!==expected)return {...fallback,status:"MANIFEST_MISMATCH"};out.push({asset,sha256});}
   return {status:"VERIFIED_WORKER_BYTES",buildVersion:version,workers:out};
  }catch{return fallback;}
 })();
}
async function shaTextBytes(bytes:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");}
export async function exactRequestDigest(text:string){try{return await shaTextBytes(new TextEncoder().encode(text).buffer as ArrayBuffer);}catch{return null;}}
