"""Test the actual exported AMPLITUDE/CLOAD fragment in a real CCX dynamic step.

The small fixture checks native import and load application only, not spool
flexibility or a CAESAR II model.
"""
import csv
from pathlib import Path
import subprocess


def replay(export_dir:Path,case:Path):
    raw=(export_dir/"calculix_loads.inp").read_text()
    marker="** Place CLOAD cards in the intended dynamic STEP"
    amp,loading=raw.split(marker,1)
    load=loading.split("\n",1)[1]
    with (export_dir/"caesar_time_history.csv").open() as stream:
        rows=list(csv.DictReader(stream))
    end=float(rows[-1]["time_s"])
    dt=float(rows[1]["time_s"])
    nodes=["1,0,0,0","2,.02,0,0","3,.02,.02,0","4,0,.02,0",
           "1020,0,0,.1","1030,.02,0,.1","7,.02,.02,.1","8,0,.02,.1"]
    deck="*NODE\n"+"\n".join(nodes)+"\n*ELEMENT,TYPE=C3D8,ELSET=E\n1,1,2,3,4,1020,1030,7,8\n"
    deck+="*NSET,NSET=BASE\n1,2,3,4\n*NSET,NSET=TIP\n1020,1030\n*MATERIAL,NAME=STEEL\n*ELASTIC\n2e11,.3\n*DENSITY\n7850\n*SOLID SECTION,ELSET=E,MATERIAL=STEEL\n*BOUNDARY\nBASE,1,3\n"
    deck+=amp+f"\n*STEP,INC=100000\n*DYNAMIC\n{dt:.12g},{end:.12g},{dt/100:.12g},{dt:.12g}\n"+load+"\n*NODE PRINT,NSET=TIP,FREQUENCY=1\nU\n*END STEP\n"
    case.mkdir(exist_ok=True)
    (case/"actual_export_replay.inp").write_text(deck)
    with (case/"log.ccx-export").open("wb") as f:
        subprocess.run(["ccx","-i","actual_export_replay"],cwd=case,stdout=f,stderr=subprocess.STDOUT,check=True,timeout=120)
    output=(case/"actual_export_replay.dat").read_text()
    if "displacements" not in output.lower():
        raise RuntimeError("Native CalculiX did not provide displacement output")
    return dict(status="PASS",kind="NATIVE_CALCULIX_IMPORT",sample_rows=len(rows),
                dynamic_duration_s=end,source_fragment="calculix_loads.inp")
