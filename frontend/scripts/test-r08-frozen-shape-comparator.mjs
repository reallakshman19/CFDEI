import assert from 'node:assert/strict';
import {readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const out=resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r08-spatial');
const frozen='tests/fixtures/r08';const sums=(await readFile(join(frozen,'SHA256SUMS'),'utf8')).trim().split('\n');assert.equal(sums.length,9);for(const entry of sums){const [expected,name]=entry.split(/\s+/);assert.match(expected,/^[a-f0-9]{64}$/);assert.equal(createHash('sha256').update(await readFile(join(frozen,name))).digest('hex'),expected,name);}
const files=(await readdir(out)).filter(x=>x.endsWith('-modes.json')).sort();
assert.deepEqual(files,['B-FIT-01-cantilever-dry-modes.json','B-FIT-01-cantilever-wet-modes.json','B-FIT-01-fixed_fixed-dry-modes.json','B-FIT-01-fixed_fixed-wet-modes.json','B-FIT-01-simply_supported-dry-modes.json','B-FIT-01-simply_supported-wet-modes.json','R08-nonplanar-modes.json'].sort());
const results=[];
for(const file of files){const r=spawnSync(process.env.PYTHON??'python3',['tests/fixtures/r08/r08-compare.py',join(out,file)],{encoding:'utf8',env:{...process.env,OPENBLAS_NUM_THREADS:'1'},timeout:60000});assert.equal(r.status,0,r.stdout+'\n'+r.stderr);results.push({file,comparison:JSON.parse(r.stdout)});}
const report={passed:results.length,engineeringQualified:false,results};await writeFile(join(out,'independent-shape-comparator.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
