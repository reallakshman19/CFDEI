"""Real browser → authenticated API → Celery → native solves for the three prototypes."""
import argparse
import json
import os
from time import monotonic
from pathlib import Path
import zipfile
from playwright.sync_api import sync_playwright

CASES={
    "fit":("elbow_fit_des",{"Pipe ID (m)":.12,"Density (kg/m³)":998,"Viscosity (Pa·s)":.001,
                           "Inlet Velocity (m/s)":5,"Duration (s)":.10,"Burn-in trim (s)":.02,
                           "Output sampling (Hz)":500,"Low-pass (Hz)":200},"PSD JSON"),
    "fip":("deadleg_fip_les",{"Pipe ID (m)":.12,"Density (kg/m³)":1.1766,"Viscosity (Pa·s)":1.85e-5,
          "Inlet Velocity (m/s)":10,"Duration (s)":.152,"Burn-in trim (s)":.025,
          "Output sampling (Hz)":2000,"Low-pass (Hz)":800,"Stub Length (m)":.22,"Stub ID (m)":.055,
          "Sound Speed (m/s)":347.2,"Pressure (Pa absolute)":101325,"Temperature (K)":300,"Molar mass (kg/kmol)":28.97},
          "Download FIP SPL Report JSON"),
    "tw":("thermowell_viv_fsi",{"Pipe ID (m)":.3334,"Density (kg/m³)":998,"Viscosity (Pa·s)":.001,
          "Inlet Velocity (m/s)":3,"Duration (s)":.006,"Burn-in trim (s)":.001,
          "Output sampling (Hz)":2000,"Low-pass (Hz)":800,"Insertion Length (m)":.2,
          "Root OD (m)":.024,"Tip OD (m)":.024,"Bore ID (m)":.008,"Closed tip thickness (m)":.003},
          "Download Thermowell VIV Fatigue Report JSON"),
}


def run(kind,output):
    output.mkdir(parents=True,exist_ok=True)
    case_type,fields,download_label=CASES[kind]
    receipts=[]
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=["--no-sandbox"])
        for view,dims in (("desktop",{"width":1440,"height":900}),("mobile",{"width":390,"height":844})):
            page=browser.new_page(viewport=dims,accept_downloads=True)
            rec={"kind":kind,"view":view,"status":"FAIL","page_errors":[]}
            receipts.append(rec)
            page.on("pageerror",lambda e:rec["page_errors"].append(str(e)))
            def fill(label,value):page.get_by_label(label,exact=True).fill(str(value))
            def download(label,dest):
                with page.expect_download() as event:page.get_by_role("button",name=label,exact=True).click()
                event.value.save_as(str(dest))
            try:
                page.goto("http://127.0.0.1:8766/CFDEI/",wait_until="domcontentloaded")
                page.get_by_role("button",name="Enable Native 3D Mode",exact=True).click()
                fill("Backend API","http://127.0.0.1:8001/api/v1")
                page.get_by_role("button",name="Connect").click()
                fill("Username","engineer");fill("Password",os.environ["ADMIN_PASSWORD"])
                page.get_by_role("button",name="Sign In",exact=True).click()
                page.get_by_role("heading",name="CFDEI Piping Vibration Workbench").wait_for()
                page.get_by_role("status").filter(has_text="Authenticated API").wait_for()
                page.get_by_role("button",name="Native case builder",exact=True).click()
                page.locator("select").filter(has=page.locator('option[value="elbow_fit_des"]')).select_option(case_type)
                page.get_by_label("Mesh resolution",exact=True).select_option("coarse")
                if kind=="fip":page.get_by_label("Tee fluid geometry",exact=True).select_option("circular_saddle")
                if kind=="tw":page.get_by_label("Capture every accepted interface window",exact=False).check()
                for label,value in fields.items():fill(label,value)
                fill("Line ID",f"prototype-{kind}-{view}")
                page.get_by_text("Synthetic regression mode",exact=False).locator("xpath=..").locator("input").uncheck()
                page.screenshot(path=str(output/f"{view}-builder.png"),full_page=True)
                with page.expect_response(lambda r:r.url.endswith("/jobs/des") and r.request.method=="POST",timeout=30000) as event:
                    page.get_by_role("button",name="Launch Solver Job").click()
                response=event.value;rec.update(http_status=response.status,spec=response.request.post_data_json)
                assert response.status==202,response.text()[:1000]
                rec["job_id"]=response.json()["job_id"]
                terminal=page.get_by_text("COMPLETED",exact=True).or_(page.get_by_text("FAILED",exact=True)).or_(page.get_by_text("CANCELLED",exact=True))
                # FIP actual circular-saddle transient required 1309.5 s on CI.
                # This is an observation/watchdog budget only; physics and acceptance remain unchanged.
                budget_ms=1800000 if kind=="fip" else 900000
                rec["terminal_wait_budget_ms"]=budget_ms
                started=monotonic()
                try:
                    terminal.first.wait_for(timeout=budget_ms)
                finally:
                    rec["terminal_wait_elapsed_s"]=round(monotonic()-started,3)
                assert page.get_by_text("COMPLETED",exact=True).is_visible(),terminal.first.inner_text()
                page.get_by_role("button",name="Inspect Results & Download Packages").click()
                page.get_by_text("LIVE_SOLVER",exact=True).wait_for(timeout=30000)
                report=output/f"{view}-report.json";bundle=output/f"{view}-case.zip"
                download(download_label,report);download("Download Full OpenFOAM/preCICE Case (.zip)",bundle)
                r=json.loads(report.read_text());assert r["run_kind"]=="LIVE_SOLVER"
                assert not r.get("engineering_qualified")
                with zipfile.ZipFile(bundle) as z:
                    def read(s):return z.read(next(n for n in z.namelist() if n.endswith(s)))
                    provenance=json.loads(read("/RUN_PROVENANCE.json"))
                    assert provenance["mesh_qa"]["passed"] is True
                    if kind=="fit":assert r["bends"] and b"\nEnd" in read("/log.pimpleFoam")
                    elif kind=="fip":
                        assert r["geometry"]=="circular_intersecting_cylinders" and b"\nEnd" in read("/log.rhoPimpleFoam")
                        assert b"tee_junction_wall" in read("/constant/polyMesh/boundary")
                    else:
                        assert r["coupling_observations"]["windows"]>0 and r["spectrum_status"]=="UNRESOLVED"
                        assert r["coupling_observations"]["solid_work_j"] is not None
                        assert r["observed_peak_tip_resultant_mm"]>0 and b"\nEnd" in read("/log.fluid")
                rec["viewport"]=page.evaluate("({width:innerWidth,scroll:document.documentElement.scrollWidth})")
                assert rec["viewport"]["scroll"]<=rec["viewport"]["width"]+1
                assert not rec["page_errors"]
                page.screenshot(path=str(output/f"{view}-result.png"),full_page=True)
                rec["status"]="PASS"
            except Exception as exc:
                rec["error"]=str(exc)
                page.screenshot(path=str(output/f"{view}-failure.png"),full_page=True)
            finally:
                (output/"receipt.json").write_text(json.dumps(receipts,indent=2))
                page.close()
        browser.close()
    if any(r["status"]!="PASS" for r in receipts):raise RuntimeError("Prototype native browser journey failed")


if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--kind",choices=CASES,required=True)
    parser.add_argument("--output",type=Path,required=True);args=parser.parse_args()
    run(args.kind,args.output)
