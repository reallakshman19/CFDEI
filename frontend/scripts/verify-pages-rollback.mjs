// Recreate the exact pre-release artifact and verify the retirement package.
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,rm,symlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {packagePagesRollback} from "./package-pages-rollback.mjs";

const root=fileURLToPath(new URL("../",import.meta.url));
const baseline=process.argv[2],artifact=process.argv[3];
const repeat=Number(process.argv.find(a=>a.startsWith("--repeat="))?.split("=")[1]??"1");
if(!Number.isInteger(repeat)||repeat<1||repeat>10)throw new Error("repeat must be 1–10");
if(!/^[a-f0-9]{40}$/.test(baseline??""))throw new Error("Pass the full pre-H4 Pages baseline SHA");
const temp=await mkdtemp(path.join(process.platform==="win32"?path.dirname(root):tmpdir(),"cfdei-pages-rollback-")),checkout=path.join(temp,"baseline");
const prior=path.join(checkout,"frontend"),originalDist=path.join(temp,"original-pages"),packaged=artifact?path.resolve(artifact):path.join(temp,"rollback-pages");
const git=(args)=>execFileSync("git",args,{cwd:root,stdio:"inherit"});
try{
  git(["worktree","add","--detach",checkout,baseline]);
  // Reuse dependencies only for an identical lock; never drift the old build.
  if(!(await readFile(path.join(prior,"package-lock.json"))).equals(await readFile(path.join(root,"package-lock.json"))))
    throw new Error("Rollback baseline needs a separate locked dependency install");
  await symlink(path.join(root,"node_modules"),path.join(prior,"node_modules"),"junction");
  execFileSync(process.execPath,[path.join(root,"node_modules/vite/bin/vite.js"),"build","--base","/CFDEI/","--outDir",originalDist,"--emptyOutDir"],{cwd:prior,stdio:"inherit"});
  await packagePagesRollback(originalDist,packaged,baseline);
  for(let i=1;i<=repeat;i++){console.log("Pages rollback repeat "+i+"/"+repeat);execFileSync(process.execPath,[fileURLToPath(new URL("./test-pages-rollback-browser.mjs",import.meta.url)),path.join(root,"dist"),originalDist,packaged],{cwd:root,stdio:"inherit"});}
}finally{
  try{git(["worktree","remove","--force",checkout]);}catch{/* The test may have failed before creating a worktree. */}
  await rm(temp,{recursive:true,force:true});
}
