"""Read native CalculiX *NODE PRINT tip-displacement records, no invented samples."""
import csv
from pathlib import Path
import re
import numpy as np

_TIME=re.compile(r"(?im)^\s*displacements\s*\([^)]*\)\s*for set\s+NTIP\s+and time\s+([+\-\d.EeDd]+)")


def extract_tip_displacement(dat:Path, output:Path, tip_nodes:list[int]):
    text=dat.read_text(errors="strict")
    matches=list(_TIME.finditer(text))
    histories=[]
    previous=None
    expected=set(tip_nodes)
    if not expected or len(expected)!=len(tip_nodes):
        raise ValueError("Expected unique actual tip node IDs")
    for i,match in enumerate(matches):
        time=float(match[1].replace("D","E").replace("d","e"))
        end=matches[i+1].start() if i+1<len(matches) else len(text)
        values={}
        for line in text[match.end():end].splitlines():
            parts=line.split()
            if len(parts)==4 and parts[0].isdigit():
                nid=int(parts[0])
                if nid not in expected:continue
                if nid in values:raise ValueError("Duplicate tip node in CalculiX time record")
                values[nid]=[float(x.replace("D","E").replace("d","e")) for x in parts[1:]]
        if set(values)!=expected:
            raise ValueError("Incomplete native CalculiX tip-node record")
        if not np.isfinite(time) or not all(np.isfinite(x).all() for x in values.values()):
            raise ValueError("Nonfinite native CalculiX displacement record")
        if previous is not None and time==previous[0]:
            if previous[1]!=values:
                raise ValueError("Conflicting CalculiX snapshots at the same physical time")
            continue  # identical repeated output, not a new sample
        if previous is not None and time<previous[0]:
            raise ValueError("Nonmonotonic CalculiX physical time")
        histories.append([time,*np.mean(list(values.values()),axis=0)])
        previous=(time,values)
    data=np.asarray(histories)
    if len(data)<2 or not np.isfinite(data).all() or np.any(np.diff(data[:,0])<=0):
        raise ValueError("Missing, nonfinite or nonmonotonic native CalculiX displacement history")
    with output.open("w",newline="") as f:
        writer=csv.writer(f);writer.writerow(["time_s","ux_m","uy_m","uz_m"]);writer.writerows(data)
    return output
