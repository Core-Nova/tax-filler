"""Payload schema versions of bus messages (PV15).

The table mirrors ``contracts/events/versions.yaml`` (a test compares them). Publishing
stamps ``schemaVersion`` into every payload that has none; consumers read a payload through
:func:`decode`, which applies the registered upcasters, so a handler sees the version it was
written for (or a newer one, read tolerantly).
"""

from __future__ import annotations

import json
from collections.abc import Callable
from typing import Any

FIELD = "schemaVersion"

EVENT_VERSIONS: dict[str, int] = {
    "document.scan": 1,
    "document.uploaded": 1,
    "document.extracted": 1,
    "document.failed": 1,
    "document.deleted": 1,
    "user.registered": 1,
    "user.verified": 1,
    "user.login_failed": 1,
    "user.deleted": 1,
    "user.erasure_completed": 1,
    "identity.grant.created.v1": 1,
    "identity.grant.revoked.v1": 1,
    "case.created": 1,
    "case.status_changed": 1,
    "case.awaiting_approval": 1,
    "case.approved": 1,
    "case.data_accessed": 1,
    "case.answered": 1,
    "case.documents_started": 1,
    "case.proposal_confirmed": 1,
    "case.review_opened": 1,
    "case.prepared": 1,
    "notify.email.requested": 1,
    "notify.email.sent": 1,
    "notify.email.failed": 1,
    "audit.decision.v1": 1,
    "flags.changed": 1,
}

Upcaster = Callable[[dict[str, Any]], dict[str, Any]]

# (subject, from version) -> the step to the next version; empty while every payload is at 1.
UPCASTERS: dict[tuple[str, int], Upcaster] = {}


def current(subject: str) -> int:
    """The current version of ``subject``; 1 for one the table does not list."""
    return EVENT_VERSIONS.get(subject, 1)


def stamp(subject: str, payload: dict[str, Any]) -> dict[str, Any]:
    """``payload`` with ``schemaVersion`` set to the current version, unless it declares one."""
    if FIELD in payload:
        return payload
    return {FIELD: current(subject), **payload}


def version_of(payload: dict[str, Any]) -> int:
    value = payload.get(FIELD)
    return value if isinstance(value, int) and not isinstance(value, bool) else 1


def upcast(
    subject: str, payload: dict[str, Any], steps: dict[tuple[str, int], Upcaster] | None = None
) -> dict[str, Any]:
    """Applies the upcasters of ``subject`` from the payload's version until none is left."""
    table = UPCASTERS if steps is None else steps
    version = version_of(payload)
    while (step := table.get((subject, version))) is not None:
        payload = step(dict(payload))
        version += 1
        payload[FIELD] = version
    return payload


def decode(subject: str, data: bytes) -> Any:
    """``json.loads`` plus upcasting for a JSON object; anything else is returned as parsed."""
    parsed = json.loads(data)
    return upcast(subject, parsed) if isinstance(parsed, dict) else parsed
