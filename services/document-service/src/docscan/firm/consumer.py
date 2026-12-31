"""Durable consumers that keep the firm access projection (run by the worker): identity's member
events on MEMBERS and practice-service's client and portal access events on PRACTICE. A payload
that cannot be applied is acknowledged and skipped (logged by subject only); a database failure
naks, so the event comes again."""

from __future__ import annotations

import logging
from typing import Any

from anyio import to_thread
from nats.errors import TimeoutError as NatsTimeout

from docscan.clients.bus import Bus
from docscan.config import Settings
from docscan.logs import ctx

from .access import AccessFollower
from .scope_erasure_repository import refused

log = logging.getLogger("docscan.firm.consumer")
MONTH = 30 * 24 * 3600


class AccessConsumer:
    def __init__(self, settings: Settings, bus: Bus, follower: AccessFollower):
        self.s, self.bus, self.follower = settings, bus, follower
        self._subs: list[Any] = []

    async def setup(self) -> None:
        members, practice = self.s.members_subject_prefix, self.s.practice_subject_prefix
        await self.bus.ensure_stream(
            self.s.members_stream, [f"{members}.firm.>", f"{members}.member.>"], max_age=MONTH
        )
        await self.bus.ensure_stream(self.s.practice_stream, [f"{practice}.>"], max_age=MONTH)
        self._subs = [
            await self.bus.pull_consumer(
                self.s.members_stream,
                f"{members}.member.>",
                f"{self.s.consumer_prefix}-firm-members",
            ),
            await self.bus.pull_consumer(
                self.s.practice_stream,
                f"{practice}.>",
                f"{self.s.consumer_prefix}-firm-practice",
            ),
        ]

    async def poll(self, timeout: float = 1.0, batch: int = 20) -> int:
        n = 0
        for sub in self._subs:
            n += await self._poll_one(sub, timeout, batch)
        return n

    async def _poll_one(self, sub: Any, timeout: float, batch: int) -> int:
        try:
            msgs = await sub.fetch(batch, timeout=timeout)
        except (NatsTimeout, TimeoutError):
            return 0
        for msg in msgs:
            await self._apply(msg)
        return len(msgs)

    async def _apply(self, msg: Any) -> None:
        try:
            await to_thread.run_sync(self.follower.handle, msg.subject, msg.data)
        except Exception as exc:
            if refused(exc):  # V48: about a deleted firm or client group
                await msg.ack()
                return
            log.error("access event failed", extra=ctx(error=type(exc).__name__))
            await msg.nak(delay=5)
            return
        await msg.ack()
