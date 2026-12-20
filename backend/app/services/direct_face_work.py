"""Integrate explicit co-located solver face positions, not reconstructed mesh motion.

Input contract: a native producer must export stable preCICE force-face reference
coordinates and its *actual current FV centroid*, with accepted-window identity.
The existing adapter export does not contain these positions; no substitution.
"""
import numpy as np


def direct_face_work(force_frames, position_frames):
    keys = sorted(force_frames)
    if len(keys) < 2 or keys != list(range(keys[-1]+1)) or set(keys) != set(position_frames):
        raise ValueError("Complete matching accepted force and native face-position windows required")
    ref, previous_f = force_frames[0]
    positions_ref, previous_x = position_frames[0]
    if not np.array_equal(ref, positions_ref):
        raise ValueError("Native face coordinates must identify the force faces")
    work = 0.0
    absolute = 0.0
    for key in keys:
        p, f = force_frames[key]
        q, x = position_frames[key]
        if (not np.array_equal(p, ref) or not np.array_equal(q, ref)
            or f.shape != ref.shape or x.shape != ref.shape
            or not np.isfinite(f).all() or not np.isfinite(x).all()):
            raise ValueError("Changed native face identity or invalid native values")
        if key:
            contribution = np.sum(.5*(previous_f+f)*(x-previous_x), axis=1)
            work += float(contribution.sum())
            absolute += float(np.abs(contribution).sum())
        previous_f, previous_x = f, x
    return dict(status="DIRECT_FACE_POSITIONS_OBSERVED", windows=len(keys)-1,
                fluid_face_work_j=work, absolute_increment_work_j=absolute,
                basis="Trapezoidal force dot actual native face centroid increment; mapped work observation, not proof of discrete energy conservation")
