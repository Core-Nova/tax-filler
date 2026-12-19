"""Builds the Sentry event field by field from an exception and its context; nothing else of the
error is read (no local variables, no source lines, no request data)."""

from __future__ import annotations

import traceback
import uuid
from dataclasses import dataclass, field
from typing import Any

from docscan.errortracking.sender import SDK_NAME, SDK_VERSION
from docscan.errortracking.settings import ErrorTrackingSettings

MAX_FRAMES = 30
MAX_CAUSES = 5


@dataclass(frozen=True)
class ErrorContext:
    """Where the error happened: ``kind`` is ``request`` or ``job``; never a body or a header."""

    kind: str
    route: str | None = None
    method: str | None = None
    request_id: str | None = None
    job: str | None = None
    extra: dict[str, Any] = field(default_factory=dict)


def relative_file(raw: str) -> str:
    """A source path cut to the part below ``site-packages/`` or ``src/``, else its base name."""
    path = raw.replace("\\", "/")
    for marker in ("site-packages/", "/src/"):
        at = path.rfind(marker)
        if at >= 0:
            return path[at + len(marker) :]
    return path.rsplit("/", 1)[-1]


def _frames(error: BaseException) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    for frame, lineno in traceback.walk_tb(error.__traceback__):
        name = relative_file(frame.f_code.co_filename)
        out.append(
            {
                "filename": name,
                "function": frame.f_code.co_name,
                "lineno": lineno,
                "in_app": not name.startswith(("site-packages", "asyncio/", "concurrent/")),
            }
        )
    return out[-MAX_FRAMES:]


def _chain(error: BaseException) -> list[BaseException]:
    chain: list[BaseException] = []
    seen: set[int] = set()
    current: BaseException | None = error
    while current is not None and id(current) not in seen and len(chain) < MAX_CAUSES:
        chain.append(current)
        seen.add(id(current))
        current = current.__cause__ or current.__context__
    return chain


def build_event(
    error: BaseException, context: ErrorContext, settings: ErrorTrackingSettings, now: float
) -> dict[str, Any]:
    tags = {"service": settings.service, "kind": context.kind}
    optional = {
        "route": context.route,
        "method": context.method,
        "request_id": context.request_id,
        "job": context.job,
    }
    tags.update({key: value for key, value in optional.items() if value})
    # Sentry lists the root cause first and the exception raised last
    values = [
        {
            "type": type(e).__name__,
            "value": str(e),
            "stacktrace": {"frames": _frames(e)},
        }
        for e in reversed(_chain(error))
    ]
    return {
        "event_id": uuid.uuid4().hex,
        "timestamp": now,
        "platform": "python",
        "level": "error",
        "logger": settings.service,
        "environment": settings.environment,
        "release": settings.release,
        "tags": tags,
        "exception": {"values": values},
        "extra": dict(context.extra),
        "sdk": {"name": SDK_NAME, "version": SDK_VERSION},
    }
