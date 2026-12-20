import os
from pathlib import Path

try:
    from pydantic_settings import BaseSettings, SettingsConfigDict

    class Settings(BaseSettings):
        model_config = SettingsConfigDict(env_file=".env", extra="ignore")

        database_url: str = "postgresql+psycopg://eipipe:changeme_strong@postgres:5432/eipipe_db"
        redis_url: str = "redis://redis:6379/0"
        celery_broker_url: str = "redis://redis:6379/1"
        celery_result_backend: str = "redis://redis:6379/2"
        cases_root: Path = Path("/data/cases")
        openfoam_mpi_procs: int = 4
        ei_lof_escalation_threshold: float = 0.5
        auth_enabled: bool = False
        jwt_secret_key: str = "dev-secret-change-in-production"
        jwt_expire_minutes: int = 480
        admin_username: str = "engineer"
        admin_password: str = "changeme_demo"
        # v5 Enterprise Compute & Object Storage
        compute_backend: str = "local"  # "local" | "slurm"
        slurm_partition: str = "cfd"
        slurm_walltime: str = "04:00:00"
        s3_enabled: bool = False
        s3_endpoint_url: str = "http://minio:9000"
        s3_access_key: str = "minioadmin"
        s3_secret_key: str = "minioadmin_strong"
        s3_bucket: str = "ei-cfd-artifacts"

except ImportError:
    from pydantic import BaseModel

    class Settings(BaseModel):  # type: ignore[no-redef]
        database_url: str = os.getenv("DATABASE_URL", "sqlite:///./eipipe_local.db")
        redis_url: str = os.getenv("REDIS_URL", "redis://redis:6379/0")
        celery_broker_url: str = os.getenv("CELERY_BROKER_URL", "redis://redis:6379/1")
        celery_result_backend: str = os.getenv("CELERY_RESULT_BACKEND", "redis://redis:6379/2")
        cases_root: Path = Path(os.getenv("CASES_ROOT", "/data/cases"))
        openfoam_mpi_procs: int = int(os.getenv("OPENFOAM_MPI_PROCS", "4"))
        ei_lof_escalation_threshold: float = float(os.getenv("EI_LOF_ESCALATION_THRESHOLD", "0.5"))
        auth_enabled: bool = os.getenv("AUTH_ENABLED", "false").lower() == "true"
        jwt_secret_key: str = os.getenv("JWT_SECRET_KEY", "dev-secret-change-in-production")
        jwt_expire_minutes: int = int(os.getenv("JWT_EXPIRE_MINUTES", "480"))
        admin_username: str = os.getenv("ADMIN_USERNAME", "engineer")
        admin_password: str = os.getenv("ADMIN_PASSWORD", "changeme_demo")
        compute_backend: str = os.getenv("COMPUTE_BACKEND", "local")
        slurm_partition: str = os.getenv("SLURM_PARTITION", "cfd")
        slurm_walltime: str = os.getenv("SLURM_WALLTIME", "04:00:00")
        s3_enabled: bool = os.getenv("S3_ENABLED", "false").lower() == "true"
        s3_endpoint_url: str = os.getenv("S3_ENDPOINT_URL", "http://minio:9000")
        s3_access_key: str = os.getenv("S3_ACCESS_KEY", "minioadmin")
        s3_secret_key: str = os.getenv("S3_SECRET_KEY", "minioadmin_strong")
        s3_bucket: str = os.getenv("S3_BUCKET", "ei-cfd-artifacts")


settings = Settings()
