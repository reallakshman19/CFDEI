"""Physical native preCICE CSV observations on accepted coupling windows.

Force is total nodal/face load (N); no second multiplication by area.
Solid-side work is the trapezoidal sum F_i dot du_i, not a fluid/solid
energy residual. Fluid face loads and boundary-node displacements are
not co-located; full work balance requires the solver face-motion mapping.
"""
from pathlib import Path
import re
import numpy as np
from .coupling_face_work import geometric_face_work
from .coupling_response import accepted_tip_response
from .direct_face_work import direct_face_work

_WINDOW=re.compile(r"\.(init|dt(\d+))\.csv$")


def _frames(directory:Path, prefix:str, columns:tuple[str,...]):
    frames={}
    for path in directory.glob(prefix+".*.csv"):
        match=_WINDOW.search(path.name)
        if not match:continue
        index=int(match[2] or 0)
        if index in frames:raise ValueError("Duplicate native coupling window")
        data=np.genfromtxt(path,delimiter=";",names=True,dtype=float)
        data=np.atleast_1d(data)
        names=data.dtype.names or ()
        pos=np.column_stack([data[x] for x in ("PosX","PosY","PosZ")])
        order=np.lexsort((pos[:,2],pos[:,1],pos[:,0]))
        values=np.column_stack([data[x] for x in columns])
        if not len(data) or not np.isfinite(pos).all() or not np.isfinite(values).all():
            raise ValueError("Missing or nonfinite coupling export")
        if len(np.unique(pos,axis=0))!=len(pos):
            raise ValueError("Nonunique native export coordinates")
        frames[index]=(pos[order],values[order])
    return frames


def observe_coupling(fluid:Path,solid:Path):
    """Measure mapped loads and solid work only on native accepted windows."""
    force_columns=tuple("Force"+a for a in "XYZ")
    displacement_columns=tuple("Displacement"+a for a in "XYZ")
    try:
        ff=_frames(fluid/"precice-exports","Fluid-Force-Fluid",force_columns)
        ss=_frames(solid/"precice-exports","Solid-Mesh-Solid",force_columns+displacement_columns)
        common=sorted(set(ff)&set(ss))
        if len(common)<2 or common!=list(range(common[-1]+1)) or set(ff)!=set(ss):
            raise ValueError("Missing or unequal accepted-window exports")
        rf=[];work=0.;previous=None
        for index in common:
            pos,solid_data=ss[index]
            fsolid=solid_data[:,:3];disp=solid_data[:,3:]
            ffluid=ff[index][1]
            fs=fsolid.sum(axis=0);ffsum=ffluid.sum(axis=0)
            absolute=float(np.linalg.norm(fs-ffsum))
            scale=float(np.linalg.norm(ffluid,axis=1).sum())
            if previous is not None:
                last_pos,last_force,last_disp=previous
                if not np.array_equal(last_pos,pos):
                    raise ValueError("Solid reference coordinates changed between exports")
                work+=float(np.sum(.5*(last_force+fsolid)*(disp-last_disp)))
            previous=pos,fsolid,disp
            rf.append(dict(window=index,fluid_force_n=ffsum.tolist(),solid_force_n=fs.tolist(),
                residual_n=absolute,relative_to_sum_face_load_magnitudes=absolute/scale if scale else None,
                cumulative_solid_work_j=work))
        try:
            fluid_displacements=_frames(fluid/"precice-exports","Fluid-Displacement-Fluid",displacement_columns)
            estimate=geometric_face_work(ff,fluid_displacements)
            fw=estimate["fluid_face_work_j"]
            estimate["relative_solid_fluid_work_difference"]=abs(work-fw)/max(abs(work),abs(fw),1e-30)
        except (ValueError,OSError,KeyError) as exc:
            estimate=dict(status="UNRESOLVED",reason=str(exc))
        # Optional explicit producer-exported FV centroids, with stable reference
        # PosXYZ identity and actual CurrentXYZ positions. Never use displacement
        # node CSV to fill missing direct positions.
        try:
            positions=_frames(fluid/"native-face-centres","Fluid-FaceCentres",tuple("Current"+a for a in "XYZ"))
            direct=direct_face_work(ff,positions)
            direct["relative_solid_fluid_work_difference"]=abs(work-direct["fluid_face_work_j"])/max(abs(work),abs(direct["fluid_face_work_j"]),1e-30)
        except (ValueError,OSError,KeyError) as exc:
            direct=dict(status="UNRESOLVED",reason=str(exc))
        return dict(status="OBSERVED",windows=len(common)-1,
            direct_fluid_face_work=direct,
            fluid_face_work_estimate=estimate,
            max_force_residual_n=max(r["residual_n"] for r in rf),
            solid_work_j=work,fluid_work_j=direct.get("fluid_face_work_j"),work_balance_verified=False,
            force_basis="Sum of native mapped nodal/face total loads; no area weighting",
            work_basis="Solid trapezoidal nodal load dot displacement increment; fluid-side reconstructed face-motion estimate separate from native directly measured work",
            observations=rf)
    except (ValueError,OSError,KeyError) as exc:
        return dict(status="UNRESOLVED",reason=str(exc),work_balance_verified=False)


def accepted_force_history(fluid:Path,solid:Path):
    """Read accepted preCICE time windows rather than implicit iterate writes.

    The Fluid watch-integral has a physical time and single row per accepted
    window plus its initial state. Convergence of *each* corresponding Solid
    iteration window is independently required. Ordinary force.dat remains
    strict: do not deduplicate implicit iterations for uncoupled consumers.
    """
    force_path=fluid/"precice-Fluid-watchintegral-NetForce.log"
    iteration_path=solid/"precice-Solid-iterations.log"
    with force_path.open() as f:
        if f.readline().split()!=["Time","Force0","Force1","Force2"]:
            raise ValueError("Unexpected preCICE Force watch-integral header")
        forces=np.loadtxt(f,ndmin=2)
    with iteration_path.open() as f:
        if f.readline().split()!=["TimeWindow","TotalIterations","Iterations","Convergence",
                                   "QNColumns","DeletedQNColumns","DroppedQNColumns"]:
            raise ValueError("Unexpected preCICE convergence history header")
        windows=np.loadtxt(f,ndmin=2)
    if (forces.shape[1]!=4 or windows.shape[1]!=7 or len(forces)<2
        or not np.isfinite(forces).all() or not np.isfinite(windows).all()
        or forces[0,0]!=0 or np.any(np.diff(forces[:,0])<=0)
        or len(windows)!=len(forces)-1
        or not np.array_equal(windows[:,0],np.arange(1,len(forces)))
        or not np.all(windows[:,3]==1)):
        raise ValueError("Missing, nonmonotonic, or unconverged accepted coupling window")
    return forces


def summarize_accepted_coupling(case:Path, expected_windows:int, duration_s:float, capture_nodes:bool):
    """Validate both native participants' accepted-window force histories."""
    fluid,solid=case/"Fluid",case/"Solid"
    load=accepted_force_history(fluid,solid)
    path=solid/"precice-Solid-watchintegral-NetForce.log"
    with path.open() as f:
        if f.readline().split()!=["Time","Force0","Force1","Force2","Displacement0","Displacement1","Displacement2"]:
            raise ValueError("Unexpected Solid watch-integral header")
        mapped=np.loadtxt(f,ndmin=2)
    if (mapped.shape!=(len(load),7) or not np.isfinite(mapped).all()
        or not np.array_equal(mapped[:,0],load[:,0]) or len(load)!=expected_windows+1
        or not np.isclose(load[-1,0],duration_s,rtol=1e-8,atol=1e-12)):
        raise ValueError("Incomplete or mismatched accepted native coupling history")
    result=dict(status="OBSERVED",windows=len(load)-1,last_time_s=float(load[-1,0]),
        fluid_peak_force_n=float(np.linalg.norm(load[:,1:],axis=1).max()),
        net_force_residual_n=float(np.linalg.norm(load[:,1:]-mapped[:,1:4],axis=1).max()),
        force_basis="Native preCICE accepted window total loads, N; printed watch-integral precision",
        work_balance_verified=False,fluid_work_j=None,solid_work_j=None)
    try:
        result["tip_response"]=accepted_tip_response(solid/"tip_displacement.csv",load)
    except (OSError,ValueError) as exc:
        result["tip_response"]=dict(status="UNRESOLVED",reason=str(exc),wet_modal_frequency_hz=None)
    if capture_nodes:
        observed=observe_coupling(fluid,solid)
        result["nodal_observations"]=observed
        if observed.get("windows")==expected_windows:
            result["solid_work_j"]=observed["solid_work_j"]
            result["fluid_work_j"]=observed.get("fluid_work_j")
    return result
