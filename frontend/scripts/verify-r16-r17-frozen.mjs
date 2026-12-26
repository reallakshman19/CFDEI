import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {join,resolve} from 'node:path';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';
const p=resolve('tests/fixtures/r16-r17-independent');for(const line of readFileSync(join(p,'SHA256SUMS'),'utf8').trim().split('\n')){const [sha,n]=line.split(/\s+/);assert.equal(createHash('sha256').update(readFileSync(join(p,n))).digest('hex'),sha,n)}
for(const n of ['test_reference.py','test_slug_reference.py'])execFileSync(process.env.PYTHON??'python3',[join(p,n)],{stdio:'inherit'});
