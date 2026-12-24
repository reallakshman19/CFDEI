import {createHash} from "node:crypto";
import {mkdir,readFile,readdir,writeFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";

const sources=fileURLToPath(new URL("./offline/",import.meta.url));
const sha256=data=>createHash("sha256").update(data).digest("hex");
const icons=[192,512].map(size=>({src:`pwa/icon-${size}.png`,sizes:`${size}x${size}`,type:"image/png",purpose:"any"}));
async function assets(dir){
  const walk=async prefix=>{
    const entries=await readdir(path.join(dir,prefix),{withFileTypes:true});
    return (await Promise.all(entries.map(e=>{
      const p=[prefix,e.name].filter(Boolean).join("/");
      return e.isDirectory()?walk(p):e.isFile()&&!p.endsWith(".map")?[p]:[];
    }))).flat();
  };
  return (await walk("assets")).sort();
}
export function offlinePages(){
  let config;
  return {
    name:"cfdei-offline-pages",
    apply:"build",
    enforce:"post",
    configResolved(value){config=value;},
    async closeBundle(){
      // Do not install a broad origin worker on the connected development/API shell.
      if(config.base!=="/CFDEI/"||config.build.ssr)return;
      const out=path.resolve(config.root,config.build.outDir);
      const shellFile=path.join(out,"index.html");
      const shell=await readFile(shellFile,"utf8");
      const workerTemplate=await readFile(path.join(sources,"sw-template.js"),"utf8");
      if(!shell.includes("</head>")||!workerTemplate.includes("/*__CFDEI_OFFLINE_CONFIG__*/"))throw Error("Offline build placeholders not found");
      await mkdir(path.join(out,"pwa"),{recursive:true});
      for(const icon of icons){
        const data=await readFile(path.join(sources,path.basename(icon.src)));
        await writeFile(path.join(out,icon.src),data);
      }
      const manifest={id:"./",name:"CFDEI Engineering Workbench",short_name:"CFDEI",scope:"./",start_url:"./",
        display:"standalone",background_color:"#0f172a",theme_color:"#0f172a",icons};
      await writeFile(path.join(out,"cfdei.webmanifest"),JSON.stringify(manifest,null,2)+"\n");
      const entries=await Promise.all([...(await assets(out)),"cfdei.webmanifest",...icons.map(x=>x.src)].map(async file=>{
        return [file,sha256(await readFile(path.join(out,file)))];
      }));
      if(!entries.some(([file])=>/^assets\/worker-.*\.js$/.test(file)))throw Error("Offline package is missing the compiled calculation Worker");
      // The optional execution pack is part of verified offline readiness.
      const pin=JSON.parse(await readFile(new URL("./qualification/fluid/vendor-pin.json",import.meta.url),"utf8"));
      const packPrefix="assets/cfdei-fluid-r6/";
      for(const file of pin.files){
        const filename=file.name.startsWith("coolprop.")?"coolprop-"+file.sha256+"."+file.name.split(".").pop():file.name;
        if(!entries.some(([name,digest])=>name===packPrefix+filename&&digest===file.sha256))throw Error("Missing or invalid pinned R6 asset "+filename+"; run npm run build:pages.");
      }
      const kitSource=await readFile(path.join(config.root,"src/engineering/nativeKit.generated.ts"),"utf8");
      const kitHash=/nativeKitSha256="([a-f0-9]{64})"/.exec(kitSource)?.[1];
      if(!kitHash||!entries.some(([name,digest])=>name==="assets/cfdei-native-kit/kit.json"&&digest===kitHash))throw Error("Missing or invalid pinned R7 native kit; run npm run build:pages.");
      const version=sha256(JSON.stringify({entries,shell,workerTemplate})).slice(0,20);
      const workerHashes=encodeURIComponent(JSON.stringify(Object.fromEntries(entries.filter(([file])=>/^assets\/worker-.*\.js$/.test(file)))));
      const index=shell.replace("</head>",`  <meta name="cfdei-offline-build" content="${version}" />\n    <meta name="cfdei-worker-hashes" content="${workerHashes}" />\n    <meta name="theme-color" content="#0f172a" />\n    <link rel="manifest" href="${config.base}cfdei.webmanifest" />\n  </head>`);
      await writeFile(shellFile,index);
      entries.unshift(["index.html",sha256(index)]);
      const worker=workerTemplate.replace("/*__CFDEI_OFFLINE_CONFIG__*/ {}",JSON.stringify({version,base:config.base,entries}));
      await writeFile(path.join(out,"cfdei-sw.js"),worker);
      await writeFile(path.join(out,"cfdei-offline-build.json"),JSON.stringify({version,base:config.base,entries:Object.fromEntries(entries)},null,2)+"\n");
    }
  };
}
