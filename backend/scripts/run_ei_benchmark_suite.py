#!/usr/bin/env python3
"""P1 analytical screening regression, deliberately separate from live solver V&V."""
from __future__ import annotations
import json
import math
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent.parent))
from app.services.fit_screening import compute_ei_fv, compute_ei_fvf, classify_ei_support_span
from app.services.aiv_screening import compute_ei_aiv, sum_sound_power_db
from app.services.tw_screening import screen_thermowell_ptc193, frequency_limit, strouhal_number
from app.services.ei_screening import screen_line
from app.services.importers import parse_line_list_file
from app.schemas import LineScreeningInput
REF=Path(__file__).resolve().parents[1]/"tests/fixtures/p1_reference.json"


def run_all_benchmarks():
    ref=json.loads(REF.read_text())
    checks=[]
    def check(id, actual, expected, tolerance=0., category="regression"):
        ok=(abs(actual-expected)<=tolerance if isinstance(expected,(int,float)) and not isinstance(expected,bool) else actual==expected)
        checks.append(dict(id=id,category=category,actual=actual,expected=expected,tolerance=tolerance,passed=ok))
    def rejects(id, fun):
        try: fun()
        except ValueError: check(id,True,True)
        else: check(id,False,True)
    source_delta=json.loads((REF.parent/"ir_fit_source_delta.json").read_text())["rows"]
    for n,row in enumerate(ref["fit"],1):
        expected=source_delta.get(str(n),{}).get("source_corrected_fv_pa",row["expected_fv_pa"])
        check(f"FIT-{n:03}",compute_ei_fv(row["d_over_t"],row["support_class"],row["od_mm"]),expected,expected*1e-11,"FIT")
    for n,row in enumerate(ref["aiv"],1):
        actual,node,lof,_=compute_ei_aiv(row["w"],row["p1"],row["p2"],row["temp_c"],row["mw"],40,sonic_at_branch=row["sonic"])
        check(f"AIV-{n:02}",actual,row["expected_source_db"],1e-9,"AIV")
        check(f"AIV-node-{n:02}",[node,lof],[actual,None])
    for row in ref["tw_examples"]:
        result=screen_thermowell_ptc193(*row["args"])
        for k,refkey in (("fn_hz","reference_fn_hz"),("fs_hz","reference_fs_hz"),("scruton_number","reference_nsc")):
            expected=row[refkey]
            check("TW-example-"+row["id"]+"-"+k,result[k],expected,abs(expected)*.01,"TW")
    for n,(nsc,re,lim) in enumerate([(2.5,99999,.4),(2.500001,99999,.8),(3,1e5,.4),(3,100001,.4),(2.49999,1e4,.4),(0,22,.4)],1):
        check(f"TW-gate-{n}",frequency_limit(nsc,re),lim,0.,"TW")
    for n,(re,expected) in enumerate([(22,0),(100,.1716),(1300,.213),(13000,.1977),(369000,.2040),(500000,.22)],1):
        check(f"TW-St-{n}",strouhal_number(re),expected,5e-5,"TW")
    false_clear=screen_thermowell_ptc193(.24,.06,.01,.009,20,20,.001)
    check("TW-Scruton-falsifier",false_clear["scruton_number"],.3750449672413959,1e-12,"TW")
    check("TW-clearance-falsifier",false_clear["limit_ratio"],.4,0.,"TW")
    check("TW-no-PTC-claim",false_clear["full_ptc_compliance"],False,category="TW")
    check("TW-frequency-risk",false_clear["at_risk"],True,category="TW")
    check("FIT-FVF",compute_ei_fvf("gas",1.5e-5),.1224744871391589,1e-12)
    for cls,span in zip(("stiff","medium_stiff","medium","flexible"),(6.5,9,12,15)):
        check("SPAN-"+cls,classify_ei_support_span(323.85,span),cls)
    # Literal independently pre-evaluated span limits for 323.85 mm.
    for name,limit,next_cls in (("stiff",7.2384660574150,"medium_stiff"),
             ("medium_stiff",10.2946090157650,"medium"),("medium",13.6301495123200,"flexible")):
        # Test both sides by a physical 1 mm offset; avoid floating equality ambiguity.
        check("SPAN-boundary-"+name+"-below",classify_ei_support_span(323.85,limit-.001),name)
        check("SPAN-boundary-"+name+"-above",classify_ei_support_span(323.85,limit+.001),next_cls)
    check("FVF-low",compute_ei_fvf("gas",1e-10),.000316227766016838,1e-14)
    check("FVF-high",compute_ei_fvf("gas",.004),2.,1e-14)
    rejects("FIT-domain-gap",lambda:compute_ei_fv(40,"medium",250))
    rejects("FVF-invalid",lambda:compute_ei_fvf("gas",0))
    rejects("TW-invalid-bore",lambda:screen_thermowell_ptc193(.2,.025,.01,.015,20,2))
    rejects("AIV-pressure",lambda:compute_ei_aiv(10,1,2,20,18,40))
    check("AIV-two-sources",sum_sound_power_db([155,155]),158.01029995664,1e-10)
    w=10**((155-126.1-36*math.log10(.5)-12*math.log10(300/20))/20)
    check("AIV-inclusive-floor","At/above" in compute_ei_aiv(w,2,1,26.85,20,40,sonic_at_branch=False)[3],True)
    low=compute_ei_aiv(55,95,18,30,18.2,40,sonic_at_branch=False)[0]
    high=compute_ei_aiv(55,95,18,30,18.2,40,sonic_at_branch=None)[0]
    check("AIV-unknown-sonic-upper",high-low,6.,1e-10)
    _,node,_,_=compute_ei_aiv(55,95,18,30,18.2,40,branch_angle_deg=45,sonic_at_branch=False,attenuation_db=3)
    check("AIV-explicit-loss",low-node,3.,1e-10)
    data=b"Line_ID,Fluid_Type,Pipe_ID_mm,Wall_Thickness_mm,Support_Class\nT,gas,100,5,medium_stiff\n"
    item=parse_line_list_file("test.csv",data)[0]
    check("IMPORT-support",item.support_class,"medium_stiff")
    check("IMPORT-missing",[item.mass_flow_kg_s,item.press_bara,item.temp_c,item.composition],[None]*4)
    res=screen_line(item)
    check("IMPORT-unassessed",[res.fit_lof,res.assessment_status,res.escalate_to_cfd],[None,"INCOMPLETE",False])
    props={"density_kg_m3":800,"viscosity_pa_s":.001,"sound_speed_m_s":1200,"molar_mass_kg_kmol":80,"source":"Analytical input test, not measured plant data"}
    mp=screen_line(LineScreeningInput(line_id="M",fluid_type="multiphase",fluid_properties=props,mass_flow_kg_s=10,pipe_id_m=.1,wall_thickness_m=.005,support_class="medium_stiff",gvf=.9))
    expected=10**2/(800*(math.pi*.1**2/4)**2)/compute_ei_fv(22,"medium_stiff",110)
    check("MP-no-uncalibrated-amplifier",mp.fit_lof,expected,1e-10)
    check("MP-warning",any("slug/churn" in w for w in mp.warnings),True)
    basis={"phases":[{"phase":"gas","actual_volume_flow_m3_s":.02,"density_kg_m3":25},
                      {"phase":"oil","actual_volume_flow_m3_s":.01,"density_kg_m3":800}],
           "effective_viscosity_pa_s":.001,"effective_sound_speed_m_s":125,
           "molar_mass_kg_kmol":40,"source":"Analytical mass-volume balance fixture"}
    multiphase=LineScreeningInput(line_id="PHASE",fluid_type="multiphase",multiphase_flow_basis=basis,
        pipe_id_m=.1,wall_thickness_m=.005,support_class="medium_stiff",gvf=2/3)
    phase_result=screen_line(multiphase)
    check("MP-mass-volume-density",phase_result.density_kg_m3,8.5/.03,1e-10)
    check("MP-flow-velocity",phase_result.velocity_m_s,.03/(math.pi*.1**2/4),1e-10)
    rejects("MP-inconsistent-flow",lambda:LineScreeningInput(line_id="bad",fluid_type="multiphase",
        multiphase_flow_basis=basis,mass_flow_kg_s=1,pipe_id_m=.1,wall_thickness_m=.005))
    sample_path=Path(__file__).resolve().parents[2]/"samples/sample_line_list.csv"
    sample=parse_line_list_file(sample_path.name,sample_path.read_bytes())
    check("IMPORT-original-five-lines",len(sample),5)
    check("IMPORT-original-gvf",sample[3].gvf,.68,1e-12)
    check("IMPORT-original-TW-tip",sample[4].tw_tip_od_m,.016,1e-12)
    check("IMPORT-original-missing-composition",all(x.composition is None for x in sample),True)
    check("INPUT-hash-stable",screen_line(item).input_sha256,res.input_sha256)
    rejects("INPUT-nonfinite",lambda:LineScreeningInput(line_id="bad",pipe_id_m=float("nan"),wall_thickness_m=.005))
    counts={k:sum(x["category"]==k for x in checks) for k in ("FIT","AIV","TW","regression")}
    return dict(suite="P1 analytical and source-transcription regression; no plant or solver qualification",
                total=len(checks),passed=sum(x["passed"] for x in checks),all_passed=all(x["passed"] for x in checks),
                coverage=counts,checks=checks,reference_provenance=ref["provenance"], source_corrected_legacy_rows=source_delta)


if __name__=="__main__":
    report=run_all_benchmarks()
    print(json.dumps(report,indent=2))
    sys.exit(0 if report["all_passed"] else 1)
