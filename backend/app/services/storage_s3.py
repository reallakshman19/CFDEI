"""MinIO / S3-compatible artifact uploader with automatic local-disk fallback."""
from __future__ import annotations

from pathlib import Path
from app.config import settings


def upload_artifact_to_s3(local_path: Path, object_key: str) -> str | None:
    """Upload an export artifact to MinIO/S3 when S3_ENABLED=true; returns s3:// URI or None."""
    if not settings.s3_enabled or not local_path.exists():
        return None
    try:
        import boto3
        from botocore.exceptions import ClientError
    except ImportError:
        return None

    client = boto3.client(
        "s3",
        endpoint_url=settings.s3_endpoint_url,
        aws_access_key_id=settings.s3_access_key,
        aws_secret_access_key=settings.s3_secret_key,
    )
    try:
        client.head_bucket(Bucket=settings.s3_bucket)
    except ClientError:
        client.create_bucket(Bucket=settings.s3_bucket)

    client.upload_file(str(local_path), settings.s3_bucket, object_key)
    return f"s3://{settings.s3_bucket}/{object_key}"
