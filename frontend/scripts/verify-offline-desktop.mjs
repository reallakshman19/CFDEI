// Build two real Pages revisions without modifying the project checkout.
import {execFileSync} from "node:child_process";
import {cp,mkdtemp,mkdir,readFile,rm,symlink,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=fileURLToPath(new URL("../",import.meta.url));
const repeat=Number(process.argv.find(a=>a.startsWith("--repeat="))?.split("=")[1]??"1");
if(!Number.isInteger(repeat)||repeat<1||repeat>10)throw new Error("repeat must be 1–10");
const work=await mkdtemp(path.join(process.platform==="win32"?path.dirname(root):tmpdir(),"cfdei-offline-replay-"));
const first=path.join(work,"build-a"),next=path.join(work,"build-b"),copy=path.join(work,"candidate-b");
const vite=path.join(root,"node_modules/vite/bin/vite.js");
const build=(cwd,outDir)=>execFileSync(process.execPath,[vite,"build","--base","/CFDEI/","--outDir",outDir,"--emptyOutDir"],{cwd,stdio:"inherit"});
try{
 build(root,first);
 await mkdir(copy);
 for(const entry of ["src","tests","offline","qualification","public/assets/cfdei-fluid-r6","public/assets/cfdei-native-kit","index.html","vite.config.ts","vite.offline.mjs","package.json"]){
   await mkdir(path.dirname(path.join(copy,entry)),{recursive:true});
   await cp(path.join(root,entry),path.join(copy,entry),{recursive:true});
 }
 await symlink(path.join(root,"node_modules"),path.join(copy,"node_modules"),"junction");
 const index=path.join(copy,"index.html"),worker=path.join(copy,"src/engineering/worker.ts");
 const source=await readFile(worker,"utf8");
 if(!source.includes("String(cause);"))throw new Error("Could not mutate the update fixture Worker");
 await writeFile(worker,source.replace("String(cause);",'String(cause)+" (offline replay update)";'));
 await writeFile(index,(await readFile(index,"utf8")).replace("</title>"," (update fixture)</title>"));
 build(copy,next);
 for(let i=1;i<=repeat;i++){console.log("Offline desktop repeat "+i+"/"+repeat);execFileSync(process.execPath,[fileURLToPath(new URL("./test-offline-desktop.mjs",import.meta.url)),first,next],{cwd:root,stdio:"inherit"});}
}finally{await rm(work,{recursive:true,force:true});}
