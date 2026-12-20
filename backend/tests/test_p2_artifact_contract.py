from pathlib import Path

import pytest

from app.resource_security import contained
from app.schemas import DesJobCreateRequest
from app.services.post_processor import export_fea_packages


def test_missing_force_data_is_not_an_empty_success(tmp_path: Path):
    spec=DesJobCreateRequest(line_id="real-missing-file",pipe_id_m=.3048,density_kg_m3=48.5,
                            viscosity_pa_s=1.45e-5,inlet_velocity_m_s=22).model_dump()
    with pytest.raises(FileNotFoundError,match="Missing force history"):
        export_fea_packages(tmp_path,spec)
    assert not (tmp_path/"exports"/"psd_spectra.json").exists()


def test_path_containment_rejects_symlink_and_parent(tmp_path: Path):
    root=tmp_path/"root";root.mkdir()
    target=tmp_path/"outside.txt";target.write_bytes(b"unchanged")
    (root/"link").symlink_to(target)
    with pytest.raises(ValueError):
        contained(root,"link")
    with pytest.raises(ValueError):
        contained(root,"..","outside.txt")
    assert target.read_bytes()==b"unchanged"
