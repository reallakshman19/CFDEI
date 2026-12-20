"""Server-owned paths, request quotas and transactional ownership checks."""
from hashlib import sha256
from pathlib import Path
import re

from fastapi import HTTPException, UploadFile
from starlette.responses import JSONResponse

from app.config import settings
from app.models import AuditLog

IDENTIFIER = r"^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$"
PATCH = r"^[A-Za-z_][A-Za-z0-9_]{0,95}$"
STL_ID = r"^[0-9a-f]{32}\.stl$"


def contained(root: Path, *parts: str) -> Path:
    root = root.resolve()
    original = root.joinpath(*parts)
    if any(p.is_symlink() for p in [original, *original.parents] if p != root and p.is_relative_to(root)):
        raise ValueError("Symlink in resource path")
    target = original.resolve()
    if not target.is_relative_to(root) or target == root:
        raise ValueError("Path is outside resource root")
    return target


def job_dir(job_id: str) -> Path:
    if not re.fullmatch(IDENTIFIER, job_id):
        raise ValueError("Invalid job identifier")
    return contained(settings.cases_root, job_id)


def stl_path(owner: str, filename: str) -> Path:
    if not re.fullmatch(STL_ID, filename):
        raise ValueError("Invalid uploaded STL identifier")
    directory = contained(settings.cases_root, "_uploaded_stls", sha256(owner.encode()).hexdigest())
    return contained(directory, filename)


def owned(db, model, key, actor):
    record = db.get(model, key)
    if record is None or record.owner != actor:
        raise HTTPException(404, "Resource not found")
    return record


def audit(db, actor, action, resource, details=None):
    db.add(AuditLog(actor=actor, action=action, resource_id=resource, details_json=details))


async def read_upload(file: UploadFile, extensions: set[str]) -> tuple[str, bytes]:
    name = file.filename or ""
    try:
        if (len(name) > 255 or not name or name in {".", ".."} or "/" in name or "\\" in name
                or any(ord(c) < 32 for c in name) or Path(name).suffix.lower() not in extensions):
            raise HTTPException(400, "Invalid upload filename or extension")
        content = await file.read(settings.max_upload_bytes + 1)
        if len(content) > settings.max_upload_bytes:
            raise HTTPException(413, "Upload exceeds configured byte limit")
        if not content:
            raise HTTPException(400, "Empty upload")
        return name, content
    finally:
        await file.close()


class RequestByteLimit:
    """Bound total request size, including chunked/multipart bodies before parsing."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in {"POST", "PUT", "PATCH"}:
            return await self.app(scope, receive, send)
        headers = dict(scope.get("headers", []))
        declared = headers.get(b"content-length")
        if declared is not None:
            try:
                if int(declared) > settings.max_request_bytes:
                    return await JSONResponse({"detail": "Request exceeds configured byte limit"}, 413)(scope, receive, send)
            except ValueError:
                return await JSONResponse({"detail": "Invalid Content-Length"}, 400)(scope, receive, send)
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > settings.max_request_bytes:
                return await JSONResponse({"detail": "Request exceeds configured byte limit"}, 413)(scope, receive, send)
            body.extend(chunk)
            if not message.get("more_body", False):
                break
        sent = False

        async def bounded_receive():
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": bytes(body), "more_body": False}
            return await receive()

        await self.app(scope, bounded_receive, send)
