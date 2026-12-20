"""Actual v2512 solver campaign. No generated signal or solver fallback."""
import argparse
import json
import os
from pathlib import Path
import subprocess
import time
import traceback

from app.services.openfoam_builder import build_openfoam_case
from app.services.deadleg_builder import build_deadleg_fip_case
from app.services.openfoam_runtime import decompose, mesh_receipt, run_precursor, solver_command, solver_diagnostics
from app.services.post_processor import export_fea_packages
from app.services.fip_post import analyze_deadleg_fip
from app.services.signal_history import read_restarts, read_force, read_probe

VARIANTS = {
    "elbow-r1": ("elbow",1.0), "elbow-r15":("elbow",1.5),"elbow-r25":("elbow",2.5),
    "tee-short":("tee",.22,.055,"sharp",0.), "tee-long":("tee",.35,.045,"sharp",0.),
    "tee-chamfer":("tee",.35,.045,"chamfered",.007),
}
ELBOW = [
    dict(n_core=4,n_ring=3,n_up=8,n_bend=10,n_down=12),
    dict(n_core=6,n_ring=5,n_up=12,n_bend=15,n_down=18),
    dict(n_core=8,n_ring=7,n_up=16,n_bend=20,n_down=24),
]
TEE = [(8,4,12,6,12),(12,6,18,9,18),(16,8,24,12,24)]


def execute(variant, output):
    version = os.environ.get("WM_PROJECT_VERSION","")
    if "2512" not in version:
        raise RuntimeError(f"Expected actual v2512, got {version}")
    variant_spec = VARIANTS[variant]
    elbow = variant_spec[0]=="elbow"
    receipts=[]
    for level_idx,level in enumerate(("coarse","medium","fine")):
        case=(output/level).resolve()
        case.mkdir(parents=True,exist_ok=False)
        ranks=2 if level=="medium" else 1
        rec={"variant":variant,"mesh":level,"foam_version":version,"ranks":ranks,
             "engineering_qualified":False,"fixture_kind":"ACTUAL_SOLVER" if level_idx<2 else "ACTUAL_MESH"}
        started=time.monotonic()
        def run(args,name):
            with (case/name).open("wb") as log:
                subprocess.run(args,stdout=log,stderr=subprocess.STDOUT,check=True,timeout=420)
            return (case/name).read_text(errors="replace")
        try:
            spec={"line_id":variant,"case_type":"elbow_fit_des" if elbow else "deadleg_fip_les",
                  "pipe_id_m":.12,"density_kg_m3":998. if elbow else 1.1766,
                  "viscosity_pa_s":.001 if elbow else 1.85e-5,
                  "inlet_velocity_m_s":5. if elbow else 10.,
                  "sim_duration_s":.12 if elbow else .055,"burn_in_s":.015 if elbow else .005,
                  "target_fs_hz":500. if elbow else 2000.,
                  "lowpass_cutoff_hz":200. if elbow else 800.,
                  "dry_run":False,"run_precursor_rans":True,
                  "bends":[{"bend_id":"ELB_01","patch_name":"elbow_01_wall","node_id":1050,"cof_r":[0,0,0]}]}
            if elbow:
                spec["bend_radius_d"]=variant_spec[1]
                meta=build_openfoam_case(case,spec,ranks,mesh_counts=ELBOW[level_idx],precursor_iterations=40)
                solver="pimpleFoam"
            else:
                _,length,diam,edge,chamfer=variant_spec
                spec["dead_leg_spec"]={"branch_length_m":length,"branch_id_m":diam,"junction_edge":edge,
                                      "chamfer_radius_m":chamfer,"sound_speed_m_s":347.2,
                                      "operating_pressure_pa":101325.,"operating_temp_k":300.,
                                      "molar_mass_kg_kmol":28.97,"enable_libacoustics":False}
                meta=build_deadleg_fip_case(case,spec,ranks,mesh_counts=TEE[level_idx])
                solver="rhoPimpleFoam"
            (case/"fixture.json").write_text(json.dumps({"spec":spec,"meta":meta,"ranks":ranks},indent=2))
            run(["blockMesh","-case",str(case)],"log.blockMesh")
            rec["mesh_qa"]=mesh_receipt(run(["checkMesh","-case",str(case)],"log.checkMesh"))
            if level_idx<2:
                if elbow:
                    rec["precursor"]=run_precursor(case,ranks,run)
                else:
                    run(["setFields","-case",str(case)],"log.setFields")
                    decompose(case,ranks,run)
                log=run(solver_command(solver,case,ranks),f"log.{solver}")
                rec["solver_diagnostics"]=solver_diagnostics(log)
                if "\nEnd" not in log:
                    raise RuntimeError("No normal solver completion marker")
                if elbow:
                    force=read_restarts(case/"postProcessing"/"forces_ELB_01","force.dat",read_force)
                    moment=read_restarts(case/"postProcessing"/"forces_ELB_01","moment.dat",read_force)
                    report=export_fea_packages(case,spec)["summary"]
                    rec.update(history_rows=len(force),moment_rows=len(moment),
                               final_time_s=float(force[-1,0]),axes={k:{m:v[m] for m in ("static_mean_n","rms_n","peak_freq_hz","resolution_hz","integrated_psd_n2")} for k,v in report["bends"]["ELB_01"]["axes"].items()})
                else:
                    p=read_restarts(case/"postProcessing"/"deadlegProbes","p",read_probe)
                    force=read_restarts(case/"postProcessing"/"teeForces","force.dat",read_force)
                    report=analyze_deadleg_fip(case,spec)["summary"]
                    rec.update(history_rows=len(p),force_rows=len(force),final_time_s=float(p[-1,0]),
                               **{k:report[k] for k in ("expected_quarter_wave_hz","measured_peak_freq_hz","spectral_resolution_hz","p_rms_pa","spl_db","quarter_wave_resolved")})
                if rec["final_time_s"] < spec["sim_duration_s"]-meta["delta_t"]*2:
                    raise RuntimeError("Native history did not reach solver end time")
            rec["status"]="PASS"
        except Exception as exc:
            rec.update(status="FAIL",error=str(exc))
            traceback.print_exc()
            for path in case.glob("log.*"):
                print(f"===== {path.name} tail =====\n"+"\n".join(path.read_text(errors="replace").splitlines()[-60:]),flush=True)
        rec["elapsed_s"]=round(time.monotonic()-started,3)
        receipts.append(rec)
        (case/"receipt.json").write_text(json.dumps(rec,indent=2))
        print("P3_RECEIPT "+json.dumps(rec,sort_keys=True),flush=True)
    (output/"receipts.json").write_text(json.dumps(receipts,indent=2))
    if any(r["status"]!="PASS" for r in receipts):
        raise SystemExit(1)


if __name__=="__main__":
    ap=argparse.ArgumentParser()
    ap.add_argument("--variant",choices=VARIANTS,required=True)
    ap.add_argument("--output",type=Path,required=True)
    args=ap.parse_args()
    args.output.mkdir(parents=True,exist_ok=True)
    execute(args.variant,args.output)
