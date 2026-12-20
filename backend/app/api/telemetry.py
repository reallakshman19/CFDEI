"""Authorization by first WebSocket frame; no credential in query string."""
import asyncio
from urllib.parse import urlsplit

import redis.asyncio as aioredis
from redis.exceptions import RedisError
from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.auth import verify_access_token
from app.config import settings
from app.db import db_session
from app.job_state import snapshot, TERMINAL
from app.models import CfdJobRecord

router = APIRouter()


def authorized_snapshot(job_id, actor):
    with db_session() as db:
        rec = db.get(CfdJobRecord, job_id)
        if rec is None or rec.owner != actor:
            return None
        return snapshot(rec)


@router.websocket("/ws/jobs/{job_id}")
async def job_telemetry_ws(websocket: WebSocket, job_id: str):
    origin = websocket.headers.get("origin")
    same_host = origin and urlsplit(origin).netloc == websocket.headers.get("host")
    if (origin and origin not in settings.cors_origins and not same_host) or websocket.query_params:
        await websocket.close(code=1008)
        return
    await websocket.accept()
    try:
        frame = await asyncio.wait_for(websocket.receive_json(), timeout=5)
        if not isinstance(frame, dict) or frame.get("type") != "authenticate":
            raise ValueError("Authentication required")
        token = frame.get("token") or ""
        user = verify_access_token(token) if settings.auth_enabled else {"sub": "local-demo"}
        actor = user["sub"]
        state = await asyncio.to_thread(authorized_snapshot, job_id, actor)
        if state is None:
            raise ValueError("Not authorized")
    except (ValueError, TypeError, AttributeError, asyncio.TimeoutError, WebSocketDisconnect):
        await websocket.close(code=1008)
        return

    # Redis wakes clients quickly; persisted state is re-read even without Redis.
    # One subscriber and connection pool per socket, closed on every exit path.
    client = aioredis.from_url(settings.redis_url, decode_responses=True, socket_connect_timeout=1, socket_timeout=1)
    pubsub = client.pubsub()
    receiver = asyncio.create_task(websocket.receive())
    subscribed = False
    try:
        try:
            await pubsub.subscribe(f"job:{job_id}:events")
            subscribed = True
        except RedisError:
            pass
        last = None
        while True:
            if receiver.done():
                break
            if settings.auth_enabled:
                verify_access_token(token)
            state = await asyncio.to_thread(authorized_snapshot, job_id, actor)
            if state is None:
                await websocket.close(code=1008)
                return
            if state != last:
                await websocket.send_json(state)
                last = state
            if state["stage"] in TERMINAL:
                await websocket.close(code=1000)
                return
            if subscribed:
                try:
                    await pubsub.get_message(ignore_subscribe_messages=True, timeout=.5)
                except RedisError:
                    subscribed = False
            await asyncio.sleep(.25)
    except (WebSocketDisconnect, ValueError, RuntimeError):
        pass
    finally:
        receiver.cancel()
        await asyncio.gather(receiver, return_exceptions=True)
        try:
            await pubsub.aclose()
        finally:
            await client.aclose()
