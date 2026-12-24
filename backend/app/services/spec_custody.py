"""One canonical receipt contract at API admission and worker execution."""
import hashlib
import json

def canonical_solver_spec(spec: dict) -> str:
    return json.dumps(spec, sort_keys=True, separators=(",", ":"), ensure_ascii=False, allow_nan=False)

def solver_spec_sha256(spec: dict) -> str:
    return hashlib.sha256(canonical_solver_spec(spec).encode("utf-8")).hexdigest()
