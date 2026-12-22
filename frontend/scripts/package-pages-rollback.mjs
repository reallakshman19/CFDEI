// Make an explicit rollback artifact; never place this worker in a normal build.
import {createHash} from "node:crypto";
import {mkdir,readFile,readdir,stat,writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const digest=bytes=>createHash("sha256").update(bytes).digest("hex");
const exists=async value=>{try{await stat(value);return true;}catch(error){if(error.code==="ENOENT")return false;throw error;}};
async function readTree(root,prefix=""){
  const entries=await readdir(path.join(root,prefix),{withFileTypes:true});
  const files=[];
  for(const e of entries.sort((a,b)=>a.name.localeCompare(b.name))){
    const file=prefix+e.name;
    if(e.isSymbolicLink())throw new Error("Unexpected symbolic link in rollback input: "+file);
    if(e.isDirectory())files.push(...await readTree(root,file+"/"));
    else if(e.isFile())files.push([file,await readFile(path.join(root,file))]);
    else throw new Error("Unexpected non-file in rollback input: "+file);
  }
  return files;
}
export async function packagePagesRollback(input,destination,baseline){
  if(!/^[a-f0-9]{40}$/.test(baseline))throw new Error("Pin the full pre-H4 Git commit SHA");
  const from=path.resolve(input),to=path.resolve(destination);
  if(to===from||to.startsWith(from+path.sep)||await exists(to))throw new Error("Rollback output must be a fresh directory outside the input");
  const files=await readTree(from),shell=files.find(([name])=>name==="index.html")?.[1].toString("utf8");
  if(!shell||!shell.includes('src="/CFDEI/assets/')||shell.includes("cfdei-offline-build")||
     files.some(([name])=>["cfdei-sw.js","cfdei-offline-build.json","cfdei-rollback-receipt.json"].includes(name)))
    throw new Error("Rollback input must be the verified pre-H4 /CFDEI/ Pages build");
  const worker=await readFile(new URL("../offline/cfdei-retire-sw.js",import.meta.url));
  const receipt={baseline,scope:"/CFDEI/",action:"retire-cfdei-offline-worker",entries:Object.fromEntries(
    [...files,["cfdei-sw.js",worker]].map(([name,bytes])=>[name,digest(bytes)]))};
  await mkdir(to);
  for(const [name,bytes] of [...files,["cfdei-sw.js",worker]]){
    const target=path.join(to,name);
    await mkdir(path.dirname(target),{recursive:true});
    await writeFile(target,bytes);
  }
  await writeFile(path.join(to,"cfdei-rollback-receipt.json"),JSON.stringify(receipt,null,2)+"\n");
  return receipt;
}
if(process.argv[1]&&pathToFileURL(path.resolve(process.argv[1])).href===pathToFileURL(fileURLToPath(import.meta.url)).href){
  const [input,output,baseline]=process.argv.slice(2);
  if(!input||!output||!baseline)throw new Error("Usage: node scripts/package-pages-rollback.mjs <pre-H4-dist> <new-output-dir> <baseline-sha>");
  console.log(JSON.stringify(await packagePagesRollback(input,output,baseline)));
}
