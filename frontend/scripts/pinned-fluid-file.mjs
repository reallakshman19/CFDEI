import {readFile,writeFile,rename,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash,randomUUID} from 'node:crypto';
import {join} from 'node:path';

const notices=new Set(['LICENSE','THIRD_PARTY_NOTICES.md']);
const noticeURL=name=>new URL('../qualification/fluid/pinned-notices/'+name,import.meta.url);
const verify=(file,bytes)=>{
 if((file.bytes!==undefined&&bytes.length!==file.bytes)||createHash('sha256').update(bytes).digest('hex')!==file.sha256)throw Error('Pinned fluid pack mismatch: '+file.name);
 return bytes;
};
export async function readPinnedFluidFile(file,cache){
 const path=join(cache,file.name);
 try{return verify(file,await readFile(path));}catch(e){if(e.code!=='ENOENT')throw e;}
 // Ship the exact verified upstream notices with the pin: no redundant raw-GitHub request.
 // Existing bad cache or bad bundled bytes is a hard failure, not a download fallback.
 const temp=path+'.download-'+randomUUID();
 try{
  let bytes;
  if(notices.has(file.name)){
   bytes=verify(file,await readFile(noticeURL(file.name)));
   await writeFile(temp,bytes,{flag:'wx'});
  }else{
   execFileSync('curl',['--fail','--location','--proto','=https','--proto-redir','=https','--retry','2','--max-time','180','-o',temp,file.url],{stdio:'inherit'});
   bytes=verify(file,await readFile(temp));
  }
  await rename(temp,path);
  return bytes;
 }finally{await rm(temp,{force:true});}
}
