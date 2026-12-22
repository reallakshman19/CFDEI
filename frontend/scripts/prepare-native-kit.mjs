import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
const sha=b=>createHash('sha256').update(b).digest('hex'),root=resolve('../backend/app');
const modules='openfoam_builder deadleg_builder thermowell_builder snappy_builder post_processor openfoam_runtime stl_inspector stl_topology calculix_history fip_post viv_post circular_tee_mesh thermowell_mesh thermowell_solid mesh_profiles signal_history coupling_observations coupling_response coupling_face_work direct_face_work acoustic_diagnostics snappy_seed ei_screening fit_screening fip_screening aiv_screening tw_screening fluid_properties'.split(' ');
const entries={};
async function add(path,src,source){const bytes=await readFile(src);entries[path]={sha256:sha(bytes),bytes:bytes.length,base64:bytes.toString('base64'),source};}
for(const m of modules)await add('app/services/'+m+'.py',join(root,'services',m+'.py'),'backend/app/services/'+m+'.py');
await add('app/schemas.py',join(root,'schemas.py'),'backend/app/schemas.py');
for(const file of ['__init__.py','services/__init__.py'])await add('app/'+file,join(root,file),'backend/app/'+file);
async function walk(dir,rel){for(const x of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){const r=rel+'/'+x.name,p=join(dir,x.name);if(x.isDirectory())await walk(p,r);else if(x.isFile())await add('app/'+r,p,'backend/app/'+r);}}
await walk(join(root,'templates'),'templates');
for(const f of ['config.py','resource_security.py'])await add('app/'+f,'native-bundle/'+f,'frontend/native-bundle/'+f);
for(const f of ['runner.py','requirements.txt','README.txt','run.sh','run.ps1','Dockerfile.openfoam'])await add(f,'native-bundle/'+f,'frontend/native-bundle/'+f);
const kit=Buffer.from(JSON.stringify({schema:'CFDEI-R7-kit/1',entries:Object.fromEntries(Object.entries(entries).sort(([a],[b])=>a.localeCompare(b)))}));
await mkdir('public/assets/cfdei-native-kit',{recursive:true});await writeFile('public/assets/cfdei-native-kit/kit.json',kit);
await writeFile('src/engineering/nativeKit.generated.ts','// Generated from exact existing source/templates; do not edit.\nexport const nativeKitSha256='+JSON.stringify(sha(kit))+';\n');
console.log(JSON.stringify({kitBytes:kit.length,files:Object.keys(entries).length,sha256:sha(kit)}));
