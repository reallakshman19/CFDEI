import math
from pathlib import Path

import numpy as np
import pytest

from app.services.deadleg_builder import generate_deadleg_block_mesh_dict
from app.services.openfoam_builder import generate_elbow_block_mesh_dict
from app.services.openfoam_runtime import mesh_receipt, solver_command
from app.services.signal_history import read_force, read_probe, read_restarts, resample_histories, spectrum
from app.services.post_processor import rotation_matrix_xyz


@pytest.mark.parametrize("radius",[1.,1.5,2.5])
def test_elbow_hex_orientation(radius):
    _, qa=generate_elbow_block_mesh_dict(.12,radius)
    assert qa["hex_blocks"]==15 and qa["min_jacobian_det"]>0


@pytest.mark.parametrize("edge",["sharp","chamfered"])
def test_conformal_tee_area_and_faces(edge):
    _,qa=generate_deadleg_block_mesh_dict(.12,.045,.35,junction_edge=edge,chamfer_radius_m=.007)
    assert qa["branch_area_m2"]==pytest.approx(math.pi*.045**2/4)
    assert sum(qa["boundary_block_faces"].values())+2*qa["internal_block_faces"]==6*qa["hex_blocks"]
    assert qa["boundary_block_faces"]["deadleg_cap"]==1


def test_native_force_and_wrong_total(tmp_path):
    p=tmp_path/"force.dat"
    p.write_text("# Time total pressure viscous\n0 (3 2 -1) (2 3 -2) (1 -1 1)\n1 (4 3 -1) (3 4 -2) (1 -1 1)\n")
    assert read_force(p)[0,1:].tolist()==[3,2,-1]
    p.write_text(p.read_text().replace("(3 2 -1)","(5 2 -1)"))
    with pytest.raises(ValueError,match="does not equal"):
        read_force(p)


def test_restart_precedence(tmp_path):
    for name,rows in [("0","0 1\n1 2\n2 3\n3 4\n"),("2","2 30\n2.5 35\n3 40\n")]:
        path=tmp_path/name/"p"
        path.parent.mkdir()
        path.write_text(rows)
    assert read_restarts(tmp_path,"p",read_probe).tolist()==[[0,1],[1,2],[2,30],[2.5,35],[3,40]]


def test_rotation_and_inverse():
    r=rotation_matrix_xyz(0,0,90)
    assert r@np.array([1,0,0])==pytest.approx([0,1,0],abs=1e-12)
    assert r.T@r==pytest.approx(np.eye(3),abs=1e-12)


def test_filter_psd_and_overlap():
    t=np.arange(0,8,.0005)
    signal=12+3*np.sin(2*np.pi*20*t)+15*np.sin(2*np.pi*180*t)
    a=np.column_stack((t,signal))
    target,[(mean,fluct,_),_]=resample_histories([a,a[2000:-2000]],.5,100,35)
    assert target[0]>=1 and target[-1]<=7
    assert mean[0]==pytest.approx(12,abs=.02)
    assert abs(fluct.mean())<1e-10
    _,_,m=spectrum(fluct[:,0],100)
    assert m["peak_freq_hz"]==pytest.approx(20,abs=.2)
    assert m["rms"]==pytest.approx(3/math.sqrt(2),rel=.03)
    assert m["integrated_psd"]==pytest.approx(4.5,rel=.04)


def test_unresolvable_sampling_fails():
    t=np.arange(0,1,.01)
    with pytest.raises(ValueError,match="exceeds supported"):
        resample_histories([np.column_stack((t,t))],0,200,60)


def test_mesh_receipt_and_serial():
    log="cells: 12\nMin volume = 0.01. Max volume = 1\nMesh non-orthogonality Max: 30 average: 10\nMesh OK."
    # Floating-point token in actual OpenFOAM output is followed by a period.
    log=log.replace("0.01.","0.01")
    assert mesh_receipt(log)["cells"]==12
    with pytest.raises(RuntimeError):
        mesh_receipt(log.replace("0.01","-0.01"))
    assert solver_command("pimpleFoam",Path("/case"),1)==["pimpleFoam","-case","/case"]


def test_native_export_static_dynamic_mean_and_amplitudes(tmp_path):
    from app.services.post_processor import export_fea_packages
    t=np.arange(0,2,.001)
    p=tmp_path/"postProcessing"/"forces_E"/"0"/"force.dat"
    p.parent.mkdir(parents=True)
    p.write_text("# Time total pressure viscous\n"+"\n".join(
        f"{x:.6f} ({20+math.sin(2*math.pi*25*x):.12g} -10 0) ({20+math.sin(2*math.pi*25*x):.12g} -9 0) (0 -1 0)"
        for x in t))
    spec={"line_id":"reference-sine", "density_kg_m3":998, "pipe_id_m":.1,"inlet_velocity_m_s":2,
          "target_fs_hz":200, "lowpass_cutoff_hz":60,"burn_in_s":0,"dry_run":False,
          "plant_rotation_deg":{"rz_deg":90},"bends":[{"bend_id":"E","node_id":100}]}
    r=export_fea_packages(tmp_path,spec)
    axes=r["summary"]["bends"]["E"]["axes"]
    assert axes["fx"]["static_mean_n"]==pytest.approx(10,abs=1e-8)
    assert axes["fy"]["static_mean_n"]==pytest.approx(20,abs=.01)
    assert axes["fy"]["rms_n"]==pytest.approx(1/math.sqrt(2),rel=.02)
    assert axes["fz"]["peak_freq_hz"] is None
    data=np.loadtxt(r["caesar_csv"],delimiter=",",skiprows=1)
    assert np.all(np.diff(data[:,0])>0) and abs(data[:,2].mean())<1e-10
    inp=Path(r["calculix_inp"]).read_text()
    assert inp.rfind("*AMPLITUDE")<inp.find("*CLOAD")
    assert "100, 2, 1.0" in inp


def test_consistent_ideal_gas_sound_speed(tmp_path):
    from app.services.deadleg_builder import build_deadleg_fip_case
    spec={"pipe_id_m":.12,"density_kg_m3":1.2,"viscosity_pa_s":1.8e-5,"inlet_velocity_m_s":10,
          "target_fs_hz":1000,"sim_duration_s":.1,"dead_leg_spec":{"branch_id_m":.05,
          "branch_length_m":.3,"operating_pressure_pa":101325,"operating_temp_k":300,
          "molar_mass_kg_kmol":28.97,"sound_speed_m_s":347.2}}
    meta=build_deadleg_fip_case(tmp_path,spec)
    model=meta["ideal_gas_model"]
    R=8314.462618/28.97
    assert math.sqrt(model["gamma"]*R*300)==pytest.approx(347.2)
    assert model["cp_j_kg_k"]/(model["cp_j_kg_k"]-R)==pytest.approx(model["gamma"])
    assert model["density_kg_m3"]==pytest.approx(101325/(R*300))
    assert meta["delta_t"]*(347.2+10)/meta["mesh_orientation_qa"]["min_cell_spacing_estimate_m"]<=.4+1e-12
    assert set(p.name for p in (tmp_path/"0").iterdir())=={"U","p","T","nut","alphat"}


def test_single_elbow_patch_contract(tmp_path):
    from app.services.openfoam_builder import build_openfoam_case
    with pytest.raises(ValueError,match="exactly one bend"):
        build_openfoam_case(tmp_path,{"bends":[{},{}]})


@pytest.mark.parametrize("name,expected",[
    ("force.dat",[-122.5454473026,152.0221647749,.1087520052339]),
    ("moment.dat",[.01600301078642,-.01921046517535,21.55120492692]),
])
def test_actual_v2512_native_flat_columns(name,expected):
    path=Path(__file__).parent/"fixtures"/"openfoam-v2512"/name
    data=read_force(path)
    assert len(data)==6 and data[0,1:]==pytest.approx(expected,rel=1e-12)


def test_actual_v2512_flat_scalar_probe():
    path=Path(__file__).parent/"fixtures"/"openfoam-v2512"/"tee_probe_p"
    data=read_probe(path)
    assert data.shape==(8,2)
    assert data[0,0]==pytest.approx(1.36462882096e-05)
    assert data[0,1]==101325
