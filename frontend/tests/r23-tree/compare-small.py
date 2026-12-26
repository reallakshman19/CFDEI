#!/usr/bin/env python3
"""Compare actual tree forced results to the existing frozen independent R11 oracle."""
import json,sys
from pathlib import Path
root=Path(__file__).resolve().parents[1]/'r11'
sys.path.insert(0,str(root))
from compare_candidate import forced_compare
inp=json.loads((root/'inputs.json').read_bytes())
exp=json.loads((root/'expected.json').read_bytes())
r=json.loads(Path(sys.argv[1]).read_bytes())
got={c['id']:c for c in r['forced']}
assert set(got)=={c['id'] for c in inp['forced_cases']}
rows=[]
for raw,e in zip(inp['forced_cases'],exp['forced_cases']):
    try: rows.append({'id':raw['id'],'status':'PASS','comparison':forced_compare(raw,e,got[raw['id']],inp['candidate_gates'])})
    except Exception as x: rows.append({'id':raw['id'],'status':'FAIL','reason':str(x)})
print(json.dumps({'passed':sum(x['status']=='PASS' for x in rows),'total':len(rows),'rows':rows},indent=2))
assert all(x['status']=='PASS' for x in rows)
