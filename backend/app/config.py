from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "sqlite:///./eipipe_local.db"
    redis_url: str = "redis://redis:6379/0"
    celery_broker_url: str = "redis://redis:6379/1"
    celery_result_backend: str = "redis://redis:6379/2"
    cases_root: Path = Path("/data/cases")
    openfoam_mpi_procs: int = 4
    ei_lof_escalation_threshold: float = 0.5
    auth_enabled: bool = True
    jwt_secret_key: str = ""
    jwt_expire_minutes: int = Field(default=480, gt=0)
    admin_username: str = ""
    admin_password: str = ""
    cors_origins: list[str] = []
    max_upload_bytes: int = Field(default=20 * 1024**2, gt=0)
    max_request_bytes: int = Field(default=25 * 1024**2, gt=0)
    max_screening_rows: int = Field(default=2000, gt=0)
    max_stl_triangles: int = Field(default=200000, gt=0)
    max_history_samples: int = Field(default=2_000_000, gt=0)
    compute_backend: str = "local"
    slurm_partition: str = "cfd"
    slurm_walltime: str = "04:00:00"
    s3_enabled: bool = False
    s3_endpoint_url: str = "http://minio:9000"
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_bucket: str = "ei-cfd-artifacts"

    def validate_api_security(self):
        if self.auth_enabled and (
            len(self.jwt_secret_key.encode()) < 32
            or self.jwt_secret_key.startswith(("dev-secret", "replace-with"))
            or not self.admin_username or len(self.admin_password) < 12
            or self.admin_password == "changeme_demo"
        ):
            raise RuntimeError("Configure a unique JWT secret (>=32 bytes) and administrator credentials, or explicitly opt into isolated demo mode")
        if "*" in self.cors_origins:
            raise RuntimeError("Configure explicit trusted CORS origins")


settings = Settings()
