"""Follows ``identity.grant.revoked.v1`` on the GRANTS stream into the revoked-grant cache (PV11).

Every instance has its own ordered (ephemeral) consumer that starts ``revoked_replay_seconds``
back, so a restart does not forget a revocation whose delegated token may still be in use. Never
logs a payload.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime, timedelta
from typing import Any

from docscan.clients.bus import Bus
from docscan.config import Settings
from docscan.repositories.revoked_grants import RevokedGrantCache

log = logging.getLogger("docscan.revoked")


def _utc_now() -> datetime:
    return datetime.now(UTC)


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
