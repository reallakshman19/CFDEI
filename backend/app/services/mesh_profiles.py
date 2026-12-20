"""Explicit tested prototype mesh profiles; omitted preserves builder defaults."""
ELBOW = (
    dict(n_core=4,n_ring=3,n_up=8,n_bend=10,n_down=12),
    dict(n_core=6,n_ring=5,n_up=12,n_bend=15,n_down=18),
    dict(n_core=8,n_ring=7,n_up=16,n_bend=20,n_down=24),
)
TEE = ((8,4,12,6,12),(12,6,18,9,18),(16,8,24,12,24))

def resolve_profile(spec, family):
    profile=spec.get("mesh_profile")
    if profile is None:return None
    i=("coarse","medium","fine").index(profile)
    if family=="elbow":return ELBOW[i]
    if family=="tee":return TEE[i]
    if family=="circular":return (6,8,10)[i]
    if family=="tw-fluid":return dict(n_side=(4,6,8)[i],n_radial=(5,8,12)[i],n_axial=(8,12,16)[i],n_clear=(3,4,5)[i])
    if family=="tw-solid":return dict(n_axial=(8,12,16)[i],n_sector=(8,16,24)[i])
    raise ValueError(f"Unknown profile family {family}")
