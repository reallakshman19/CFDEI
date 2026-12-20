"""Independent retained controls/real parser replays. No OpenFOAM or CalculiX solve invoked."""
from pathlib import Path
import csv, json, math, sys, tempfile
import numpy as np
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app.services.fit_screening import compute_ei_advanced_fv,compute_ei_fv,classify_ei_support_span
from app.services.fip_screening import screen_fip
from app.services.signal_history import read_force,read_legacy_force_moment,transform_force_moment,read_probe,resample_histories
from app.services.acoustic_diagnostics import pressure_window_diagnostics
from app.services.tw_screening import frequency_limit,screen_thermowell_ptc193
from app.services.ei_screening import screen_line
from app.schemas import LineScreeningInput
from app.services.importers import parse_line_list_file
from app.services.calculix_history import extract_tip_displacement
from app.services.post_processor import rotation_matrix_xyz
from app.services.thermowell_solid import build_solid
root=Path(sys.argv[1])
fixtures=json.loads((Path(__file__).resolve().parents[2]/"frontend/tests/ir-reference-fixtures.json").read_text())["fixtures"]
rows=[]
def check(id,work):
    try:rows.append({"id":id,"status":"PASS","actual":work()})
    except Exception as e:rows.append({"id":id,"status":"FAIL","error":repr(e)})
def close(a,b,r=1e-6):assert math.isclose(a,b,rel_tol=r,abs_tol=1e-12),(a,b)
def fit_refs():
    out=[]
    for ref in fixtures:
        if ref["method"]!="FIT" or ref["input"].get("units")=="US":continue
        v,e=ref["input"],ref["expected"];d=v["od_m"]*1000;t=v["wall_m"]
        support=classify_ei_support_span(d,v["span_m"])
        if e["fv_pa"] is None:
            try:compute_ei_fv(v["od_m"]/t,support,d)
            except ValueError:out.append([ref["id"],"UNASSESSED"]);continue
            raise AssertionError("Unsupported OD computed")
        fv=compute_ei_fv(v["od_m"]/t,support,d);close(fv,e["fv_pa"])
        if "advanced_fv_pa" in e:close(compute_ei_advanced_fv(v["od_m"]/t,d,v["fn_hz"]),e["advanced_fv_pa"])
        out.append([ref["id"],fv,e["fv_pa"]])
    return out
check("native_FIT_source_refs",fit_refs)
def native_ei_fip():
    out=[]
    for f in fixtures:
        if f["method"]!="FIP_EI":continue
        v,e=f["input"],f["expected"]
        a=screen_fip(*(v[k] for k in ("density_kg_m3","velocity_m_s","viscosity_pa_s","sound_m_s","main_id_m","diameter_m","length_m")))
        for k,b in e.items():close(a[k],b)
        out.append({"id":f["id"],"actual":a,"expected":e})
    return out
check("native_EI_FIP_three_sources",native_ei_fip)
def native_available_inputs():
    case=LineScreeningInput(line_id="IR-check",fluid_type="liquid",pipe_id_m=.15408,wall_thickness_m=.00711,fit_velocity_m_s=1.6589405806551936,
       span_length_m=10,fit_natural_frequency_hz=2,fluid_properties={"density_kg_m3":1000})
    a=screen_line(case);close(a.fit_standard_lof,1.05);close(a.fit_advanced_lof,.5672315785176236)
    assert a.fluid_provenance=="provenance not supplied";assert a.sound_speed_m_s is None
    zero=screen_line(case.model_copy(update={"fit_velocity_m_s":0}));assert zero.fit_lof==0
    imported=parse_line_list_file("control.csv",b"Line_ID,Fluid_Type,Pipe_ID_m,Wall_Thickness_m,Span_m,Density_kg_m3,Velocity_m_s,Fn_rpm\nIR-L,liquid,0.15408,0.00711,10,1000,1.6589405806551936,120\n")[0]
    result=screen_line(imported);close(result.fit_advanced_lof,.5672315785176236)
    source_only=parse_line_list_file("incomplete.csv",b"Line_ID,Fluid_Type,Pipe_ID_m,Wall_Thickness_m,Fluid_Property_Source\nIR-M,liquid,0.15408,0.00711,not available\n")[0]
    assert screen_line(source_only).assessment_status=="INCOMPLETE"
    return {"normal":a.model_dump(mode="json"),"zero":zero.model_dump(mode="json"),"csv_rpm":result.model_dump(mode="json")}
check("native_partial_properties_and_zero_flow",native_available_inputs)
def forces():
    legacy=read_legacy_force_moment(root/"legacy_force.dat");flat=read_force(root/"v2512_force.dat")
    assert np.array_equal(legacy[:,:4],flat);assert np.array_equal(read_force(root/"legacy_force.dat"),flat)
    assert np.array_equal(legacy[0,4:],np.array([0,0,-20]))
    R=rotation_matrix_xyz(0,0,90)
    f,m=transform_force_moment(legacy[0,1:4],legacy[0,4:],R,np.array([2,0,0]))
    assert np.allclose(f,[-40,100,0]);assert np.allclose(m,[0,0,180])
    return {"flat":flat.tolist(),"legacy":legacy.tolist(),"rotated_force_n":f.tolist(),"translated_moment_nm":m.tolist()}
check("C1_G1_exact_retained_force_witnesses",forces)
def invalid_time_and_formats():
    with tempfile.TemporaryDirectory() as td:
        p=Path(td)/"force.dat";s=(root/"v2512_force.dat").read_text()
        for bad in (s.replace("\n1 ","\n0 "),s.replace("100 40 0 100","150 40 0 100"),s.replace("total_x","unknown_x")):
            p.write_text(bad)
            try:read_force(p)
            except ValueError:continue
            raise AssertionError("Malformed force accepted")
    return "Three mutated actual witness records rejected"
check("C1_force_mutations",invalid_time_and_formats)
def acoustic_witness():
    p=read_probe(root/"postProcessing/deadlegProbes/0/p")
    times=p[:,0]; fs=1/float(np.max(np.diff(times)));nominal=100
    a=pressure_window_diagnostics(p[:,1],fs,nominal,fs*.4)
    assert "unverified" in a["interpretation"]
    return {"rows":len(p),"fs":fs,"diagnostic":a}
check("C3_actual_retained_pressure_trace",acoustic_witness)
def tw_limits():
    out=[]
    for nsc in (2.49999,2.5,2.50001,3):
        for re in (99999,100000,100001):
            expected=.8 if nsc>2.5 and re<1e5 else .4
            actual=frequency_limit(nsc,re);assert actual==expected;out.append([nsc,re,actual,expected])
    zero=screen_thermowell_ptc193(.2,.02,.02,.006,20,0)
    assert zero["fs_hz"]==0 and zero["full_ptc_compliance"] is False
    return {"contract_only":out,"zero_flow":zero}
check("TW_threshold_contract_and_zero_flow",tw_limits)
def calc_parser_contract():
    # Explicit analytic parser-control records (NOT native CFD/FEA execution).
    with tempfile.TemporaryDirectory() as td:
        raw=Path(td)/"control.dat";result=Path(td)/"out.csv"
        a=" displacements (vx,vy,vz) for set NTIP and time 0.1\n  1  1.0D-04 0 0\n"
        b=a.replace("time 0.1","time 0.2")
        raw.write_text(a+a+b);extract_tip_displacement(raw,result,[1])
        data=list(csv.DictReader(result.open()));assert len(data)==2
        raw.write_text(a+a.replace("1.0D-04","2.0D-04")+b)
        try:extract_tip_displacement(raw,result,[1])
        except ValueError:return {"identical_repeated_record_rows":len(data),"conflicting_duplicate":"rejected"}
        raise AssertionError("Conflicting duplicate accepted")
check("CalculiX_parser_analytical_control_not_native",calc_parser_contract)
def native_mesh_geometry():
    out=[]
    for n in (8,16,24,32,48):
        deck,modal,m=build_solid(.24,.026,.016,.0066,.003,193e9,.30,8000,1,.0001,.01,n_sector=n)
        nodes=[list(map(float,line.split(",")[1:])) for line in deck.splitlines()[2:2+2*n]]
        # Actual emitted first-layer coordinates, not metadata alone.
        outer=np.asarray(nodes[:n]);inner=np.asarray(nodes[n:2*n])
        def area(poly):
            return abs(np.dot(poly[:,0],np.roll(poly[:,1],-1))-np.dot(poly[:,1],np.roll(poly[:,0],-1)))/2
        a=abs(area(outer)-area(inner));expected=math.pi*(.026**2-.0066**2)/4
        close(a,m["root_annulus_area_polygon_m2"],1e-8)
        out.append({"sectors":n,"actual_area_m2":a,"exact_area_m2":expected,"relative_error":abs(a/expected-1),"elements":m["elements"]})
    assert out[3]["relative_error"]<.01
    return out
check("C4_actual_solid_generator_annulus_resolution",native_mesh_geometry)
print(json.dumps({"total":len(rows),"passed":sum(x["status"]=="PASS" for x in rows),"results":rows},indent=2))
sys.exit(0 if all(x["status"]=="PASS" for x in rows) else 1)
