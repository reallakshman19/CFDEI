import assert from 'node:assert/strict';
import {readFile,writeFile,mkdtemp,stat,rm,rmdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {readPinnedFluidFile} from './pinned-fluid-file.mjs';
const pin=JSON.parse(await readFile(new URL('../qualification/fluid/vendor-pin.json',import.meta.url),'utf8'));
const dir=await mkdtemp(join(tmpdir(),'cfdei-pinned-notices-'));
const sha=b=>createHash('sha256').update(b).digest('hex');
let passed=0;
try{
 for(const f of pin.files.filter(f=>['LICENSE','THIRD_PARTY_NOTICES.md'].includes(f.name))){
  const original=await readPinnedFluidFile(f,dir);
  assert.equal(sha(original),f.sha256);
  assert.deepEqual(await readFile(join(dir,f.name)),original);passed++;
  await writeFile(join(dir,f.name),'tampered cache');
  await assert.rejects(readPinnedFluidFile(f,dir),/Pinned fluid pack mismatch/);
  assert.equal(await readFile(join(dir,f.name),'utf8'),'tampered cache');passed++;
  await rm(join(dir,f.name));
  await assert.rejects(readPinnedFluidFile({...f,sha256:'0'.repeat(64)},dir),/Pinned fluid pack mismatch/);
  await assert.rejects(stat(join(dir,f.name)),{code:'ENOENT'});passed++;
  await readPinnedFluidFile(f,dir);passed++;
 }
 assert.equal(passed,8);
 console.log(JSON.stringify({passed,pinnedNotices:2,checks:'fresh cache, rejected corrupted cache, rejected pin mismatch, rebuilt from verified bundle'}));
}finally{
 for(const name of ['LICENSE','THIRD_PARTY_NOTICES.md'])await rm(join(dir,name),{force:true});
 await rmdir(dir);
}
