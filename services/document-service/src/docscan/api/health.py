"""``GET /health/live`` and ``/health/ready`` (unauthenticated)."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from typing import Any

from anyio import to_thread
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

router = APIRouter()


async def _probe_sync(checks: dict[str, str], name: str, fn: Callable[[], Any]) -> None:
    try:
        await to_thread.run_sync(fn)
        checks[name] = "up"
    except Exception:
        checks[name] = "down"


async def _probe_async(checks: dict[str, str], name: str, fn: Callable[[], Awaitable[Any]]) -> None:
    try:
        await fn()
        checks[name] = "up"
    except Exception:
        checks[name] = "down"


@router.get("/health/live")
async def live() -> dict[str, str]:
    return {"status": "up"}


@router.get("/health/ready")
async def ready(request: Request) -> JSONResponse:
    c = request.app.state.c
    checks: dict[str, str] = {}
    await _probe_sync(checks, "database", c.db.ping)
    await _probe_sync(checks, "storage", c.storage.ping)
    await _probe_async(checks, "nats", c.bus.ping)
    ok = all(v == "up" for v in checks.values())
    return JSONResponse(
        {"status": "up" if ok else "down", "checks": checks}, status_code=200 if ok else 503
    )
