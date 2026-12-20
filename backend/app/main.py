import hmac
from contextlib import asynccontextmanager

import redis
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.api import jobs, screening, telemetry
from app.auth import create_access_token
from app.config import settings
from app.db import db_session, init_db
from app.resource_security import RequestByteLimit, audit
from app.schemas import LoginRequest


@asynccontextmanager
async def lifespan(_app):
    settings.validate_api_security()
    init_db()
    yield


app = FastAPI(title="EI Piping Vibration & OpenFOAM CFD/FSI Platform", version="1.4.0", lifespan=lifespan)
app.add_middleware(RequestByteLimit)
app.add_middleware(CORSMiddleware, allow_origins=settings.cors_origins, allow_methods=["GET", "POST"], allow_headers=["Authorization", "Content-Type"], expose_headers=["Content-Disposition"])
app.include_router(screening.router)
app.include_router(jobs.router)
app.include_router(telemetry.router)


@app.get("/health")
@app.get("/api/v1/health")
def health():
    with db_session() as db:
        db.execute(text("SELECT 1"))
    try:
        with redis.Redis.from_url(settings.redis_url, socket_connect_timeout=1, socket_timeout=1) as client:
            client.ping()
        broker = "reachable"
    except redis.RedisError:
        broker = "unavailable"
    return {"status": "ok" if broker == "reachable" else "degraded", "auth_enabled": settings.auth_enabled,
            "redis": broker, "demo_mode": not settings.auth_enabled}


@app.post("/api/v1/auth/token")
def login(req: LoginRequest):
    if not settings.auth_enabled:
        raise HTTPException(400, "Isolated demo mode does not issue JWTs")
    valid_user = hmac.compare_digest(req.username.encode(), settings.admin_username.encode())
    valid_password = hmac.compare_digest(req.password.encode(), settings.admin_password.encode())
    if not (valid_user and valid_password):
        raise HTTPException(401, "Invalid credentials")
    token = create_access_token(req.username)
    with db_session() as db:
        audit(db, req.username, "LOGIN", "auth")
    return {"access_token": token, "token_type": "bearer", "username": req.username}
