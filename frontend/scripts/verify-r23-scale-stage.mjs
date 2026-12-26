import {resolve} from 'node:path';import {execFileSync} from 'node:child_process';
execFileSync(process.env.PYTHON??'python3',['scripts/verify-r23-authored-geometry.py',resolve(process.env.CFDEI_BROWSER_EVIDENCE??'browser-evidence','r23-scale','industrial-1000.uxml')],{stdio:'inherit'});
