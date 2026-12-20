"""Keep the explicit interior seed away from numerical background-cell faces."""
from itertools import product
import numpy as np
from app.services.stl_inspector import inspect_stl_bytes
from app.services.stl_topology import interior_winding


def resolve_mesh_seed(canonical, requested, bmin, bmax, counts):
    """Adjust only face-coincident coordinates; verify the same closed fluid volume.

    No geometry or user settings change. A bounded displacement is recorded in
    CASE_MODEL, and the original seed is retained when not on a grid face.
    """
    loc=np.asarray(requested,dtype=float)
    lower=np.asarray(bmin);width=(np.asarray(bmax)-lower)/np.asarray(counts)
    index=(loc-lower)/width
    face=np.abs(index-np.rint(index))<=1e-7
    if not face.any():
        return loc.tolist()
    triangles=[]
    inspect_stl_bytes(canonical,collect=lambda _,vertices:triangles.append(vertices))
    tri=np.asarray(triangles,dtype=float)
    scale=float(np.ptp(tri.reshape(-1,3),axis=0).max())
    for fraction in (1/64,1/1024,1/16384):
        for signs in product((-1,1),repeat=int(face.sum())):
            candidate=loc.copy()
            candidate[face]+=np.asarray(signs)*width[face]*fraction
            cell=(candidate-lower)/width
            if np.any(cell<=0) or np.any(cell>=counts):continue
            if np.min(np.abs(cell-np.rint(cell)))<=1e-7:continue
            try:
                if abs(interior_winding(tri,candidate,scale)-1)<=1e-5:
                    return candidate.tolist()
            except ValueError:
                continue
    raise ValueError("Interior seed coincides with a mesh face and no verified nearby interior seed exists")
