"""Actual same-page A→B→A native submission/worker custody.
Only the explicitly declared synthetic screening-source rows are intercepted;
all authentication, job submissions, mesh, solver, report and artifact calls are live CI services.
Not a source screening validation, convergence or physical qualification.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import zipfile
from playwright.sync_api import sync_playwright
from run_prototype_browser import CASES

def digest(text): return hashlib.sha256(text.encode("utf-8")).hexdigest()
def canonical(spec): return json.dumps(spec, sort_keys=True, separators=(",",":"), ensure_ascii=False, allow_nan=False)
def row(kind, tag):
    b=tag=="B"; typ, fields, _=CASES[kind]; f=dict(fields)
    geom={"pipe_id_m":f["Pipe ID (m)"]+(0.02 if b else 0),"press_bara":1.01325,"temp_c":26.85}
    if kind=="fip":
        geom.update(dead_leg_id_m=.05 if b else .055,dead_leg_length_m=.20 if b else .22)
    if kind=="tw":
        geom.update(tw_insertion_length_m=.19 if b else .20,tw_root_od_m=.025 if b else .024,tw_tip_od_m=.025 if b else .024,tw_bore_id_m=.009 if b else .008,tw_fillet_radius_m=0,tw_youngs_modulus_pa=2e11 if b else 1.93e11,tw_solid_density_kg_m3=7850 if b else 8000,tw_damping_ratio=.0005,tw_sensor_density_kg_m3=2707.1,tw_step_length_m=None,tw_mounting="semi_infinite")
    return {"line_id":f"IR03-{kind}-{tag}","fluid_type":"gas" if kind=="fip" else "liquid","fluid_provenance":"Explicit synthetic custody fixture only; no EI authority","density_kg_m3":f["Density (kg/m³)"]*(1.01 if b else 1),"viscosity_pa_s":f["Viscosity (Pa·s)"]*(1.05 if b else 1),"velocity_m_s":f["Inlet Velocity (m/s)"]*(.9 if b else 1),"sound_speed_m_s":347.2 if kind=="fip" else 1480,"molar_mass_kg_kmol":28.97,"fit_lof":None,"fit_band":"UNASSESSED","aiv_pwl_db":None,"fip_lockin_risk":False,"fip_quarter_wave_hz":None,"tw_viv_risk":False,"tw_freq_ratio":None,"escalate_to_cfd":True,"recommended_module":typ,"recommendation":"Synthetic data custody only; actual submitted solver request separately reviewed","input_data":geom}
def run(kind,out):
    out.mkdir(parents=True,exist_ok=True)
    typ,f,report_label=CASES[kind]; sources=[row(kind,"A"),row(kind,"B")]; receipts=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=["--no-sandbox"])
        page=browser.new_page(viewport={"width":1440,"height":900},accept_downloads=True)
        errors=[];page.on("pageerror",lambda e:errors.append(str(e)))
        page.route("**/api/v1/screening/ei",lambda r:r.fulfill(status=200,json={"task_id":"ir03-custody"},headers={"access-control-allow-origin":"*"}))
        page.route("**/api/v1/screening/ei/ir03-custody",lambda r:r.fulfill(status=200,json={"status":"SUCCESS","results":sources},headers={"access-control-allow-origin":"*"}))
        def button(label):return page.get_by_role("button",name=label,exact=True)
        def fill(label,value):page.get_by_label(label,exact=True).fill(str(value))
        def download(label,dest):
            with page.expect_download() as event:button(label).click()
            event.value.save_as(str(dest))
            return dest
        try:
            page.goto("http://127.0.0.1:8766/CFDEI/",wait_until="domcontentloaded")
            button("Enable Native 3D Mode").click();fill("Backend API","http://127.0.0.1:8001/api/v1");button("Connect").click()
            fill("Username","engineer");fill("Password",os.environ["ADMIN_PASSWORD"]);button("Sign In").click();page.get_by_role("status").filter(has_text="Authenticated API").wait_for()
            for i,tag in enumerate(["A","B","A"],1):
                label=f"{i}-{tag}";entry={"label":label,"status":"FAIL","source_fixture":"SYNTHETIC_SCREENING_ROWS_ONLY_NATIVE_API_AND_SOLVERS_LIVE"};receipts.append(entry)
                button("Screening Register").click()
                if i==1:button("Run server sample batch").click()
                page.get_by_role("row").filter(has_text=f"IR03-{kind}-{tag}").get_by_role("button",name="Open native case builder",exact=True).click(timeout=30000)
                assert button("Launch Solver Job").is_disabled()
                draft=json.loads(download("Export native transfer evidence JSON",out/f"{label}-draft.json").read_text());assert draft["reviewed"] is False
                assert draft["request_sha256"]==digest(draft["request_json"]);assert draft["request"]["dry_run"] is True
                assert draft["request"]["mesh_profile"] is None
                entry["draft"]=draft
                if tag=="A" and i==3:assert draft["request"]==receipts[0]["draft"]["request"],"A draft contaminated by B"
                # Set only explicitly unmapped solver controls; physical source inputs remain transferred.
                page.get_by_label("Mesh resolution",exact=True).select_option("medium" if tag=="B" else "coarse")
                for k in ("Duration (s)","Burn-in trim (s)","Output sampling (Hz)","Low-pass (Hz)"):fill(k,f[k])
                if kind=="fit":fill("Bend Radius (xD)",2 if tag=="B" else 1.5)
                if kind=="fip":page.get_by_label("Tee fluid geometry",exact=True).select_option("square_surrogate" if tag=="B" else "circular_saddle")
                if kind=="tw":page.get_by_label("Capture every accepted interface window",exact=False).check()
                page.get_by_text("Synthetic regression mode",exact=False).locator("xpath=..").locator("input").uncheck()
                page.get_by_label("I reviewed the exact current native request, including unmapped assumptions.",exact=True).check()
                reviewed=json.loads(download("Export native transfer evidence JSON",out/f"{label}-reviewed.json").read_text());assert reviewed["reviewed"] is True
                expected=reviewed["request"]
                assert expected["case_type"]==typ and expected["line_id"]==f"IR03-{kind}-{tag}" and expected["dry_run"] is False
                assert expected["pipe_id_m"]==sources[1 if tag=="B" else 0]["input_data"]["pipe_id_m"]
                with page.expect_response(lambda r:r.url.endswith("/jobs/des") and r.request.method=="POST",timeout=45000) as event:button("Launch Solver Job").click()
                res=event.value;assert res.status==202,res.text()[:1000]
                incoming=res.request.post_data;accepted=res.json();job=accepted["job_id"]
                entry.update(job_id=job,request=json.loads(incoming),request_sha256=digest(incoming),accepted_spec_sha256=accepted["accepted_spec_sha256"])
                assert json.loads(incoming)==expected and entry["request_sha256"]==reviewed["request_sha256"]
                proof=json.loads(download("Export native submission receipt JSON",out/f"{label}-submitted.json").read_text())
                assert proof["job_id"]==job and proof["request_sha256"]==entry["request_sha256"] and proof["accepted_spec_sha256"]==entry["accepted_spec_sha256"]
                terminal=page.get_by_text("COMPLETED",exact=True).or_(page.get_by_text("FAILED",exact=True)).or_(page.get_by_text("CANCELLED",exact=True))
                terminal.first.wait_for(timeout=3600000 if kind=="fip" else 1200000);assert page.get_by_text("COMPLETED",exact=True).is_visible(),terminal.first.inner_text()
                page.get_by_role("button",name="Inspect Results & Download Packages").click();page.get_by_text("LIVE_SOLVER",exact=True).wait_for(timeout=30000)
                report=json.loads(download(report_label,out/f"{label}-report.json").read_text());assert report["run_kind"]=="LIVE_SOLVER"
                zpath=download("Download Full OpenFOAM/preCICE Case (.zip)",out/f"{label}-raw.zip")
                with zipfile.ZipFile(zpath) as z:
                    def read(s):return z.read(next(n for n in z.namelist() if n.endswith(s)))
                    prov=json.loads(read("/RUN_PROVENANCE.json"));assert prov["job_id"]==job and prov["run_kind"]=="LIVE_SOLVER" and prov["mesh_qa"]["passed"] is True
                    assert digest(canonical(prov["admitted_spec"]))==prov["admitted_spec_sha256"]==entry["accepted_spec_sha256"]
                    assert digest(canonical(prov["executed_spec"]))==prov["executed_spec_sha256"]==entry["accepted_spec_sha256"]
                    log={"fit":"/log.pimpleFoam","fip":"/log.rhoPimpleFoam","tw":"/log.fluid"}[kind];assert b"\nEnd" in read(log)
                    entry["native_provenance"]=prov
                # Retain actual report, provenance and solver log; do not duplicate
                # large full case archives in Actions on all nine native trials.
                zpath.unlink();page.screenshot(path=str(out/f"{label}-result.png"),full_page=True)
                entry["status"]="PASS";(out/"receipt.json").write_text(json.dumps(receipts,indent=2))
            assert len({r["job_id"] for r in receipts})==3
            assert receipts[0]["request"]==receipts[2]["request"] and receipts[0]["accepted_spec_sha256"]==receipts[2]["accepted_spec_sha256"]
            assert receipts[0]["accepted_spec_sha256"]!=receipts[1]["accepted_spec_sha256"]
            assert receipts[0]["request"]["mesh_profile"]!=receipts[1]["request"]["mesh_profile"]
            assert not errors,errors
        except Exception as e:
            if receipts:receipts[-1]["error"]=str(e);receipts[-1]["status"]="FAIL"
            page.screenshot(path=str(out/"failure.png"),full_page=True)
            raise
        finally:
            (out/"receipt.json").write_text(json.dumps(receipts,indent=2));browser.close()
if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--kind",choices=CASES,required=True);parser.add_argument("--output",type=Path,required=True);a=parser.parse_args();run(a.kind,a.output)
