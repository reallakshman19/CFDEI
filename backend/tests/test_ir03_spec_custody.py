import hashlib
from app.services.spec_custody import canonical_solver_spec, solver_spec_sha256

def test_exact_same_spec_against_different_native_model():
    a={"case_type":"thermowell_viv_fsi","pipe_id_m":.3334,"mesh_profile":"coarse","thermowell_spec":{"youngs_modulus_pa":193e9,"insertion_length_m":.2},"dry_run":False}
    b={**a,"pipe_id_m":.36,"mesh_profile":"medium","thermowell_spec":{"youngs_modulus_pa":200e9,"insertion_length_m":.19}}
    expected=hashlib.sha256(canonical_solver_spec(a).encode()).hexdigest()
    assert solver_spec_sha256(a)==expected
    assert solver_spec_sha256(dict(reversed(list(a.items()))))==expected
    assert solver_spec_sha256(b)!=expected
    assert solver_spec_sha256(a)==expected
