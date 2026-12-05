"""Lightweight real-time sync hub for web and Android Capacitor clients."""

from __future__ import annotations

import asyncio
import json
import logging
from collections import defaultdict
from datetime import datetime, timezone
from threading import Lock
from typing import Any, Optional

from fastapi import APIRouter, WebSocket, WebSocketDisconnect, status
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.security import decode_access_token
from app.models.user import ManagerApprovalStatus, User

logger = logging.getLogger(__name__)

router = APIRouter(tags=["Real-Time Sync"])


class RealtimeSyncManager:
    """Tracks active WebSocket connections by user and company for instant cross-device sync."""

    def __init__(self) -> None:
        self._lock = Lock()
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._by_user: dict[int, set[WebSocket]] = defaultdict(set)
        self._by_company: dict[int, set[WebSocket]] = defaultdict(set)

    def set_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def register(self, ws: WebSocket, user_id: int, company_id: Optional[int]) -> None:
        with self._lock:
            self._by_user[user_id].add(ws)
            if company_id is not None:
                self._by_company[company_id].add(ws)

    def unregister(self, ws: WebSocket, user_id: int, company_id: Optional[int]) -> None:
        with self._lock:
            user_sockets = self._by_user.get(user_id)
            if user_sockets:
                user_sockets.discard(ws)
                if not user_sockets:
                    self._by_user.pop(user_id, None)
            if company_id is not None:
                company_sockets = self._by_company.get(company_id)
                if company_sockets:
                    company_sockets.discard(ws)
                    if not company_sockets:
                        self._by_company.pop(company_id, None)

    async def _send_to_sockets(self, sockets: list[WebSocket], payload: str) -> None:
        for ws in sockets:
            try:
                await ws.send_text(payload)
            except Exception:
                # Stale connection cleanup happens in websocket receive loop.
                logger.debug("Failed sending realtime payload to websocket", exc_info=True)

    def _schedule_send(self, sockets: list[WebSocket], event_type: str, data: dict[str, Any]) -> None:
        if not sockets:
            return
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        message = json.dumps({
            "event": event_type,
            "data": data,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        })
        try:
            running = asyncio.get_running_loop()
            if running is loop:
                loop.create_task(self._send_to_sockets(sockets, message))
                return
        except RuntimeError:
            pass
        loop.call_soon_threadsafe(lambda: loop.create_task(self._send_to_sockets(sockets, message)))

    def publish_to_user(self, user_id: int, event_type: str, data: Optional[dict[str, Any]] = None) -> None:
        with self._lock:
            sockets = list(self._by_user.get(user_id, ()))
        self._schedule_send(sockets, event_type, data or {})

    def publish_to_company(self, company_id: int, event_type: str, data: Optional[dict[str, Any]] = None) -> None:
        with self._lock:
            sockets = list(self._by_company.get(company_id, ()))
        self._schedule_send(sockets, event_type, data or {})


realtime_manager = RealtimeSyncManager()


def _authenticate_ws(token: Optional[str], db: Session) -> Optional[User]:
    if not token:
        return None
    payload = decode_access_token(token)
    if not payload or not payload.get("sub"):
        return None
    try:
        user_id = int(payload["sub"])
    except (TypeError, ValueError):
        return None
    user = db.query(User).filter(User.id == user_id).first()
    if user is None or user.approval_status != ManagerApprovalStatus.APPROVED.value:
        return None
    return user


@router.websocket("/ws/sync")
async def realtime_sync_socket(websocket: WebSocket):
    """Authenticated WebSocket channel for real-time updates between web & Android."""
    realtime_manager.set_loop(asyncio.get_running_loop())
    token = websocket.query_params.get("token")
    if not token:
        auth_header = websocket.headers.get("authorization", "")
        if auth_header.lower().startswith("bearer "):
            token = auth_header[7:].strip()

    db = SessionLocal()
    try:
        user = _authenticate_ws(token, db)
        if user is None:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
        user_id = user.id
        company_id = user.company_id
    finally:
        db.close()

    await websocket.accept()
    realtime_manager.register(websocket, user_id, company_id)
    try:
        await websocket.send_text(json.dumps({
            "event": "CONNECTED",
            "data": {"user_id": user_id, "company_id": company_id},
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }))
        while True:
            msg = await websocket.receive_text()
            if msg == "ping":
                await websocket.send_text(json.dumps({
                    "event": "PONG",
                    "data": {},
                    "timestamp": datetime.now(timezone.utc).isoformat(),
                }))
    except WebSocketDisconnect:
        pass
    finally:
        realtime_manager.unregister(websocket, user_id, company_id)
