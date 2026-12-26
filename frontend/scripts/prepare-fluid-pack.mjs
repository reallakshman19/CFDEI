import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {readPinnedFluidFile} from './pinned-fluid-file.mjs';
import {resolve,join} from 'node:path';
const pin=JSON.parse(await readFile('qualification/fluid/vendor-pin.json','utf8'));
const cache=resolve(process.env.CFDEI_FLUID_VENDOR_DIR??'qualification-vendor-cache');
const out=resolve('public/assets/cfdei-fluid-r6');
await mkdir(cache,{recursive:true});await mkdir(out,{recursive:true});
for(const file of pin.files){
 const bytes=await readPinnedFluidFile(file,cache);
 const name=file.name.startsWith('coolprop.')?'coolprop-'+file.sha256+'.'+file.name.split('.').pop():file.name;
 await writeFile(join(out,name),bytes);
}
console.log('Verified pinned CoolProp optional execution pack (included in Pages offline cache).');
