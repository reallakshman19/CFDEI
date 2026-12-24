"""Thermowell fluid/solid candidate; actual coupling requires compatible adapters."""
from __future__ import annotations
import json
import math
from pathlib import Path
from jinja2 import Environment,FileSystemLoader
from app.services.ei_screening import screen_thermowell_ptc193
from app.services.openfoam_builder import compute_turbulence_ic
from app.services.thermowell_mesh import fluid_block_mesh
from app.services.thermowell_solid import build_solid
from app.services.mesh_profiles import resolve_profile

TEMPLATES=Path(__file__).resolve().parent.parent/"templates"


def build_thermowell_viv_case(case_dir:Path,spec:dict,mpi_procs:int=4,*,mesh_counts=None,solid_counts=None,explicit_window_refinement=1):
    fluid,solid=case_dir/"Fluid",case_dir/"Solid"
    for sub in (fluid/"0",fluid/"constant",fluid/"system",solid):sub.mkdir(parents=True,exist_ok=True)
    tw=spec.get("thermowell_spec") or {}
    length=float(tw.get("insertion_length_m",.24))
    root=float(tw.get("root_od_m",.026))
    tip=float(tw.get("tip_od_m",.016))
    bore=float(tw.get("bore_id_m",.0066))
    thickness=float(tw["tip_thickness_m"])
    e=float(tw.get("youngs_modulus_pa",1.93e11))
    poisson=float(tw.get("poisson_ratio",.3))
    solid_density=float(tw.get("solid_density_kg_m3",8000.))
    damping=float(tw.get("structural_damping_ratio",.0005))
    rho,mu,u,d=(float(spec[k]) for k in ("density_kg_m3","viscosity_pa_s","inlet_velocity_m_s","pipe_id_m"))
    ptc=screen_thermowell_ptc193(length_m=length,root_od_m=root,tip_od_m=tip,bore_id_m=bore,
       fluid_density_kg_m3=rho,velocity_m_s=u,fluid_viscosity_pa_s=mu,
       fillet_radius_m=float(tw.get("fillet_radius_m",0.)),sensor_density_kg_m3=float(tw.get("sensor_density_kg_m3",2707.1)),
       youngs_modulus_pa=e,solid_density_kg_m3=solid_density,damping_ratio=damping)
    ic=compute_turbulence_ic(u,d,rho,mu)
    fref=max(ptc["fs_hz"],ptc["fn_hz"])
    # Fixed coupled time window also resolves requested output sampling and wake dynamics.
    max_dt=min(1/(45*fref),.4/float(spec["target_fs_hz"]),ic["delta_t"],.3*tip/(8*u))
    sim_t=float(spec["sim_duration_s"])
    # Exact integer number of time windows, shared by both participants.
    if explicit_window_refinement not in (1,2,4):raise ValueError("Experimental window refinement must be 1, 2 or 4")
    windows=math.ceil(sim_t/max_dt)*explicit_window_refinement
    delta_t=sim_t/windows
    mesh_counts=mesh_counts or resolve_profile(spec,"tw-fluid")
    solid_counts=dict(solid_counts or resolve_profile(spec,"tw-solid") or {})
    if tw.get("solid_circumferential_sectors") is not None:
        solid_counts["n_sector"]=int(tw["solid_circumferential_sectors"])
    if tw.get("solid_axial_cells") is not None:
        solid_counts["n_axial"]=int(tw["solid_axial_cells"])
    bmd,mesh=fluid_block_mesh(d,length,root,tip,**(mesh_counts or {}))
    (fluid/"system/blockMeshDict").write_text(bmd)
    deck,modal,solid_meta=build_solid(length,root,tip,bore,thickness,e,poisson,solid_density,
                                     4*math.pi*damping*ptc["fn_hz"],delta_t,sim_t,**(solid_counts or {}))
    (solid/"thermowell.inp").write_text(deck)
    (solid/"thermowell_modal.inp").write_text(modal)
    env=Environment(loader=FileSystemLoader(str(TEMPLATES/"thermowell")),trim_blocks=True,lstrip_blocks=True)
    ctx=dict(spec=spec,tw=dict(nu_f=mu/rho),delta_t=delta_t,sim_t=sim_t,windows=windows,mpi_procs=mpi_procs,ic=ic)
    for tpl,dst in {"precice-config.xml":case_dir/"precice-config.xml","calculix_config.yml":solid/"config.yml",
      "preciceDict":fluid/"system/preciceDict","controlDict":fluid/"system/controlDict",
      "dynamicMeshDict":fluid/"constant/dynamicMeshDict","transportProperties":fluid/"constant/transportProperties",
      "decomposeParDict":fluid/"system/decomposeParDict","U":fluid/"0/U","p":fluid/"0/p",
      "pointDisplacement":fluid/"0/pointDisplacement"}.items():
        dst.write_text(env.get_template(tpl+".j2").render(**ctx))
    # Reuse v2512-verified transport numerics, not the previous incomplete FSI template.
    env=Environment(loader=FileSystemLoader(str(TEMPLATES/"openfoam")),trim_blocks=True,lstrip_blocks=True)
    for name in ("k","omega","nut","fvSchemes","fvSolution","turbulenceProperties"):
        target=fluid/("0" if name in ("k","omega","nut") else "constant" if name=="turbulenceProperties" else "system")/name
        text=env.get_template(name+".j2").render(**ctx,elbow_patch="thermowell_wall|channel_wall")
        text=text.replace("(upstream_wall|thermowell_wall|channel_wall|downstream_wall)","(thermowell_wall|channel_wall)")
        if name=="fvSolution":
            text=text.replace("solvers\n{","solvers\n{\n    cellDisplacement { solver PCG; preconditioner DIC; tolerance 1e-9; relTol 0; }\n    cellDisplacementFinal { $cellDisplacement; }\n    pcorr { solver PCG; preconditioner DIC; tolerance 1e-8; relTol 0; }\n    pcorrFinal { $pcorr; }")
        target.write_text(text)
    result=dict(delta_t=delta_t,planned_time_windows=windows,requested_duration_s=sim_t,mesh_profile=spec.get("mesh_profile"),ptc193_prescreen=ptc,coupling="preCICE v3 candidate; separate face Force / node Displacement",
                mesh=mesh,solid=solid_meta,engineering_qualified=False,
                limitations=["Area-equivalent square channel; no circular pipe confinement",
                 "No fillet or internal sensor contact model","Rayleigh mass damping calibrated to prescreen frequency",
                 "Wet mode, work balance and adapter runtime must be verified independently"])
    if explicit_window_refinement!=1:result["explicit_window_refinement"]=explicit_window_refinement
    (case_dir/"CASE_MODEL.json").write_text(json.dumps(result,indent=2))
    return result
