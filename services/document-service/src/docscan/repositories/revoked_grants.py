"""Revoked-grant cache (PV11): the delegation grants revoked since their tokens were issued.

identity-service publishes ``identity.grant.revoked.v1`` on the GRANTS stream. Every instance
follows it with its own ordered (ephemeral) consumer that starts ``revoked_replay_seconds`` back,
so a restart does not forget a revocation whose delegated token (5 minutes) may still be in use.
An entry is kept until the grant's planned end and never longer than 24 hours after the
revocation. Same rules as libs/messaging ``RevokedGrantCache``. Never logs a payload.
"""

from __future__ import annotations

import logging
import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from decimal import Decimal, InvalidOperation
from typing import Any

from ..events import decode
from .bus import Bus
from .config import Settings

log = logging.getLogger("docscan.revoked")

MAX_KEEP = timedelta(hours=24)


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _instant(raw: Any) -> datetime | None:
    """ISO-8601 text, or seconds since the epoch (Jackson's numeric form of an Instant)."""
    if isinstance(raw, str):
        try:
            parsed = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except ValueError:
            return None
        return parsed if parsed.tzinfo else parsed.replace(tzinfo=UTC)
    if isinstance(raw, int | float) and not isinstance(raw, bool):
        try:
            return datetime.fromtimestamp(float(Decimal(str(raw))), UTC)
        except (InvalidOperation, OverflowError, ValueError):
            return None
    return None


class RevokedGrantCache:
    """Thread-safe: requests read it from worker threads while the NATS callback writes it."""

    def __init__(self, now: Callable[[], datetime] = _utc_now, max_keep: timedelta = MAX_KEEP):
        self._now, self._max_keep = now, max_keep
        self._until: dict[str, datetime] = {}
        self._lock = threading.Lock()

    def record(self, grant_id: str, occurred_at: datetime, expires_at: datetime | None) -> None:
        """Remembers ``grant_id`` as revoked; an entry that no longer matters is not kept."""
        cap = occurred_at + self._max_keep
        keep = expires_at if expires_at is not None and expires_at < cap else cap
        if keep <= self._now():
            return
        with self._lock:
            current = self._until.get(grant_id)
            self._until[grant_id] = keep if current is None else max(current, keep)

    def record_event(self, data: bytes) -> bool:
        """Records the payload of ``identity.grant.revoked.v1``; False when it is not one."""
        try:
            payload = decode("identity.grant.revoked.v1", data)
        except (ValueError, UnicodeDecodeError):
            return False
        if not isinstance(payload, dict):
            return False
        grant_id = payload.get("grantId")
        occurred_at = _instant(payload.get("occurredAt"))
        if not isinstance(grant_id, str) or not grant_id.strip() or occurred_at is None:
            return False
        self.record(grant_id, occurred_at, _instant(payload.get("expiresAt")))
        return True

    def ids(self) -> frozenset[str]:
        """The ids still revoked now; ended entries are dropped on the way."""
        now = self._now()
        with self._lock:
            for grant_id in [g for g, until in self._until.items() if until <= now]:
                del self._until[grant_id]
            return frozenset(self._until)


class RevokedGrantFollower:
    """Feeds a :class:`RevokedGrantCache` from the GRANTS stream (ordered consumer, replay)."""

    def __init__(self, settings: Settings, bus: Bus, cache: RevokedGrantCache):
        self.s, self.bus, self.cache = settings, bus, cache

    async def start(self) -> None:
        start = _utc_now() - timedelta(seconds=self.s.revoked_replay_seconds)
        await self.bus.follow_from(
            self.s.grants_stream,
            self.s.grants_stream_subjects,
            self.s.grant_revoked_subject,
            start,
            self.on_message,
        )

    async def on_message(self, msg: Any) -> None:
        if not self.cache.record_event(msg.data):
            log.warning("dropped a malformed grant revocation")
