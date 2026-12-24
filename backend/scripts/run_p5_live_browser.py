"""Actual Pages UI -> authenticated HTTP -> real Celery CFD -> native export.
No synthetic jobs; each journey requires native raw logs and force/moment data.
"""
import argparse
import json
import os
from pathlib import Path
import zipfile
from playwright.sync_api import sync_playwright
from stl_benchmark_fixtures import fixture
from app.services.snappy_builder import layer_receipt


def execute(kind,view,out):
    out.mkdir(parents=True,exist_ok=True)
    raw,cfg=fixture(kind);stl=out/(kind+".stl");stl.write_bytes(raw)
    dims={"desktop":dict(width=1440,height=900),"mobile":dict(width=390,height=844)}[view]
    receipts=[];errors=[]
    def save():
        (out/"receipt.json").write_text(json.dumps(receipts,indent=2))
        (out/"errors.json").write_text(json.dumps(errors,indent=2))
    with sync_playwright() as pw:
        browser=pw.chromium.launch(args=["--no-sandbox","--enable-precise-memory-info"])
        try:
            for cells in (8,12):
                rec=dict(kind=kind,view=view,cells_per_diameter=cells,status="FAIL")
                receipts.append(rec)
                page=browser.new_page(viewport=dims,accept_downloads=True)
                page.on("pageerror",lambda e:errors.append(str(e)))
                requests=[]
                def track(r):
                    if r.method=="POST" and r.url.endswith("/jobs/des"):requests.append(r.post_data_json)
                page.on("request",track)
                def fill(label,value):page.get_by_label(label,exact=True).fill(str(value))
                def tab(name):page.get_by_role("button",name=name,exact=True).click()
                def download(name,dest):
                    with page.expect_download() as event:page.get_by_role("button",name=name,exact=True).click()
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
                    tab("Native case builder")
                    page.locator("select").filter(has=page.locator('option[value="stl_spool_des"]')).select_option("stl_spool_des")
                    page.locator('input[type=file][accept=".stl"]').set_input_files(str(stl))
                    page.locator('canvas[aria-label="Uploaded STL wireframe"]').wait_for()
                    page.wait_for_function(r'() => Array.from(document.querySelectorAll("p")).some(p => /[1-9]\d* displayed \/ /.test(p.textContent))')
                    for label,val in [("Line ID",f"live-{kind}-{view}-{cells}"),("Pipe ID (m)",.08),("Density (kg/m³)",998),
                        ("Viscosity (Pa·s)",.001),("Inlet Velocity (m/s)",2),("Duration (s)",.10),
                        ("Burn-in trim (s)",.02),("Output sampling (Hz)",500),("Low-pass (Hz)",200),
                        ("Interior fluid point XYZ (m)",",".join(map(str,cfg["location_in_mesh"]))),
                        ("Cells per diameter",cells),("Prism layers",3),("First layer thickness (m)",.0005)]:
                        fill(label,val)
                    if kind=="binary":
                        for label,val in [("Inlet plane point XYZ (m)","0,0,0"),("Inlet outward normal XYZ","-1,0,0"),
                            ("Outlet plane point XYZ (m)",".36,0,0"),("Outlet outward normal XYZ","1,0,0")]:fill(label,val)
                    if kind=="multi":
                        page.get_by_label("Force integration wall").select_option("wall_1")
                        page.get_by_label("Include ",exact=False).check()
                        fill("wall_0 FEA node ID",1030)
                        fill("wall_0 force centre XYZ (m)","0,0,0")
                    page.get_by_text("Synthetic regression mode",exact=False).locator("xpath=..").locator("input").uncheck()
                    rec["viewport"]=page.evaluate("({scroll:document.documentElement.scrollWidth, viewport:innerWidth})")
                    assert rec["viewport"]["scroll"]<=rec["viewport"]["viewport"]+1
                    page.screenshot(path=str(out/f"{cells}-builder.png"),full_page=True)
                    with page.expect_response(lambda r:r.url.endswith("/jobs/des") and r.request.method=="POST",timeout=30000) as submitted:
                        page.get_by_role("button",name="Launch Solver Job").click()
                    response=submitted.value
                    rec["submission_http_status"]=response.status
                    if response.status!=202:
                        raise RuntimeError("Job submission rejected: "+response.text()[:1000])
                    rec["job_id"]=response.json()["job_id"]
                    terminal=page.get_by_text("COMPLETED",exact=True).or_(page.get_by_text("FAILED",exact=True)).or_(page.get_by_text("CANCELLED",exact=True))
                    terminal.first.wait_for(timeout=900000)
                    if not page.get_by_text("COMPLETED",exact=True).is_visible():
                        raise RuntimeError("Native worker reached non-completed terminal status: "+terminal.first.inner_text())
                    assert requests[-1]["dry_run"] is False and requests[-1]["stl_spool_spec"]["n_prism_layers"]==3
                    rec["spec"]=requests[-1]
                    page.get_by_role("button",name="Inspect Results & Download Packages").click()
                    page.get_by_text("LIVE_SOLVER",exact=True).wait_for(timeout=30000)
                    page.get_by_role("button",name="FY",exact=True).click()
                    page.screenshot(path=str(out/f"{cells}-result.png"),full_page=True)
                    reportfile=out/f"{cells}-psd.json";bundle=out/f"{cells}-case.zip"
                    download("PSD JSON",reportfile);download("Download Full OpenFOAM/preCICE Case (.zip)",bundle)
                    report=json.loads(reportfile.read_text())
                    assert report["run_kind"]=="LIVE_SOLVER" and report["case_type"]=="stl_spool_des"
                    assert report["fs_hz"]==500 and report["burn_in_s"]==.02
                    if kind=="multi":
                        assert len(report["bends"])==2
                        assert len(report["selected_region_resultant"]["regions"])==2
                        page.get_by_text("Selected region resultant",exact=False).wait_for()
                    with zipfile.ZipFile(bundle) as z:
                        names=z.namelist()
                        def member(s):return next(n for n in names if n.endswith(s))
                        provenance=json.loads(z.read(member("/RUN_PROVENANCE.json")))
                        assert provenance["run_kind"]=="LIVE_SOLVER" and provenance["mesh_qa"]["passed"] is True
                        solver=z.read(member("/log.pimpleFoam")).decode(errors="replace")
                        assert "\nEnd" in solver
                        histories=[n for n in names if n.endswith(("/force.dat","/moment.dat"))]
                        assert len(histories)>=2
                        rec["native_history_members"]=histories
                        rec["qa"]=provenance["mesh_qa"]
                        rec["layer_observation"]=layer_receipt(z.read(member("/log.snappyHexMesh")).decode(errors="replace"),3)
                    # Reprocess the same actual stored force history, never a second solver or stand-in result.
                    if min(b["native_supported_fs_hz"] for b in report["bends"].values())>=1000:
                        fill("Output sampling (Hz)",1000);fill("Low-Pass Cutoff (Hz)",400)
                        with page.expect_response(lambda r:r.url.endswith("/reprocess") and r.request.method=="POST") as revised:
                            page.get_by_role("button",name="Re-Process Loads").click()
                        assert revised.value.status==200,revised.value.text()
                        native=revised.value.json()
                        assert native["fs_hz"]==1000 and native["lowpass_cutoff_hz"]==400
                        assert native["burn_in_s"]==.02 and native["run_kind"]=="LIVE_SOLVER"
                        download("PSD JSON",out/f"{cells}-reprocessed-psd.json")
                        assert json.loads((out/f"{cells}-reprocessed-psd.json").read_text())["export_revision"]==native["export_revision"]
                        rec["reprocess_revision"]=native["export_revision"]
                    else:rec["reprocess_note"]="1000 Hz unavailable within recorded native sample rate"
                    counts=[];heaps=[]
                    for _ in range(6):
                        tab("Native case builder");tab("Results & exports")
                        page.wait_for_timeout(150)
                        counts.append(page.locator(".js-plotly-plot").count())
                        heaps.append(page.evaluate("performance.memory?.usedJSHeapSize ?? null"))
                    assert max(counts)<=1
                    rec.update(status="PASS",plot_counts=counts,heap_samples=heaps)
                except BaseException as e:
                    rec["error"]=str(e)
                    page.screenshot(path=str(out/f"{cells}-failure.png"),full_page=True)
                finally:
                    page.close();save()
        finally:browser.close();save()
    if errors or any(r["status"]!="PASS" for r in receipts):raise RuntimeError("Native UI journey failed; inspect receipts")


if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--kind",choices=("binary","bend","multi"),required=True)
    p.add_argument("--view",choices=("desktop","mobile"),required=True);p.add_argument("--output",type=Path,required=True)
    a=p.parse_args();execute(a.kind,a.view,a.output)
