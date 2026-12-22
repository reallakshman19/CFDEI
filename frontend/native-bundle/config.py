"""Standalone bounded configuration. No server environment, credentials or database."""
from types import SimpleNamespace
settings = SimpleNamespace(max_upload_bytes=20*1024**2, max_stl_triangles=200000,
                           max_history_samples=2000000, ei_lof_escalation_threshold=.5)
