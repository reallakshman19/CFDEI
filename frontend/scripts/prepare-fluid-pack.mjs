import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
const pin=JSON.parse(await readFile('qualification/fluid/vendor-pin.json','utf8'));
const cache=resolve(process.env.CFDEI_FLUID_VENDOR_DIR??'qualification-vendor-cache');
const out=resolve('public/assets/cfdei-fluid-r6');
await mkdir(cache,{recursive:true});await mkdir(out,{recursive:true});
for(const file of pin.files){
 const path=join(cache,file.name);
 try{await readFile(path);}catch{execFileSync('curl',['--fail','--location','--proto','=https','--proto-redir','=https','--retry','2','--max-time','180','-o',path,file.url],{stdio:'inherit'});}
 const bytes=await readFile(path);
 if((file.bytes!==undefined&&bytes.length!==file.bytes)||createHash('sha256').update(bytes).digest('hex')!==file.sha256)throw Error('Pinned fluid pack mismatch: '+file.name);
 const name=file.name.startsWith('coolprop.')?'coolprop-'+file.sha256+'.'+file.name.split('.').pop():file.name;
 await writeFile(join(out,name),bytes);
}
console.log('Verified pinned CoolProp optional execution pack (included in Pages offline cache).');
