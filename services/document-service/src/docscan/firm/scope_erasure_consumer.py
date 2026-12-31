"""The three messages of identity-service about the deletion of a firm or a client group (V48), run
by the worker with the job that deletes: ``identity.firm.erasure_requested.v1`` is answered,
``identity.firm.deleted.v1`` and ``identity.firm.client_deleted.v1`` are recorded, later confirmed.
A payload that cannot be read is terminated (identity announces it again); any other failure naks
with a growing delay until it works."""

from __future__ import annotations

import logging
import uuid
from typing import Any

from anyio import to_thread
from nats.errors import TimeoutError as NatsTimeout

from docscan.clients.bus import Bus
from docscan.config import Settings
from docscan.errortracking import ErrorContext, report_error
from docscan.logs import ctx
from docscan.schemas.events import decode

from .scope_erasure import ScopeErasureService
from .scope_erasure_repository import Scope

log = logging.getLogger("docscan.firm.scope_erasure_consumer")
MONTH = 30 * 24 * 3600
FIRST_RETRY, LAST_RETRY = 5, 3600  # seconds; doubled with every delivery


def _read(msg: Any) -> tuple[Scope, int]:
    body = decode(getattr(msg, "subject", ""), msg.data)
    client = body.get("clientId")
    if client is None and msg.subject.endswith(".client_deleted.v1"):
        raise ValueError  # never read as a whole firm
    scope = Scope(
        request_id=uuid.UUID(str(body["requestId"])),
        firm_id=str(uuid.UUID(str(body["firmId"]))),
        client_id=str(uuid.UUID(str(client))) if client is not None else None,
    )
    return scope, int(body["round"])


class ScopeErasureConsumer:
    def __init__(self, settings: Settings, bus: Bus, service: ScopeErasureService):
        self.s, self.bus, self.service = settings, bus, service
        self._subs: list[Any] = []

    def subject(self, name: str) -> str:
        return f"{self.s.members_subject_prefix}.firm.{name}.v1"

    async def setup(self) -> None:
        members, prefix = self.s.members_subject_prefix, self.s.consumer_prefix
        await self.bus.ensure_stream(
            self.s.members_stream, [f"{members}.firm.>", f"{members}.member.>"], max_age=MONTH
        )
        durables = {
            "erasure_requested": f"{prefix}-identity-firm-erasure-requested",
            "deleted": f"{prefix}-identity-firm-deleted",
            "client_deleted": f"{prefix}-identity-firm-client-deleted",
        }
        self._subs = [
            await self.bus.pull_consumer(self.s.members_stream, self.subject(name), durable)
            for name, durable in durables.items()
        ]

    async def poll(self, timeout: float = 1.0, batch: int = 10) -> int:
        done = 0
        for sub in self._subs:
            try:
                msgs = await sub.fetch(batch, timeout=timeout)
            except (NatsTimeout, TimeoutError):
                continue
            for msg in msgs:
                await self.handle(msg)
            done += len(msgs)
        return done

    async def handle(self, msg: Any) -> None:
        try:
            scope, round_no = _read(msg)
        except (ValueError, TypeError, AttributeError, KeyError):
            log.warning("malformed deletion event", extra=ctx(subject=msg.subject))
            await msg.term()
            return
        try:
            await self._apply(msg.subject, scope, round_no)
        except Exception as exc:
            log.warning("deletion event failed", extra=ctx(error=type(exc).__name__))
            report_error(exc, ErrorContext(kind="job", job="firm_erasure_event", extra={}))
            deliveries = int(msg.metadata.num_delivered or 1)
            await msg.nak(delay=min(FIRST_RETRY * 2 ** min(deliveries - 1, 10), LAST_RETRY))
            return
        await msg.ack()

    async def _apply(self, subject: str, scope: Scope, round_no: int) -> None:
        if subject == self.subject("erasure_requested"):
            reasons = await to_thread.run_sync(self.service.asked, scope)
            await self._send("erasure_answered", self.service.answer(scope, round_no, reasons))
            return
        refused = await to_thread.run_sync(self.service.announced, scope)
        if refused:
            await self._send("erasure_answered", self.service.answer(scope, round_no, refused))
        elif refused is None and (done := await to_thread.run_sync(self.service.again, scope)):
            await self._send("erasure_completed", done)

    async def _send(self, name: str, payload: dict[str, Any]) -> None:
        await self.bus.publish(self.subject(name), payload, msg_id=payload["eventId"])

    async def run_due(self) -> int:
        """One pass of the job: deletions that are due, each confirmed once it is complete. A
        confirmation that could not be sent is made again when the lease of the run ends."""
        worked = 0
        while True:
            found, confirmation = await to_thread.run_sync(self.service.run_due)
            if not found:
                return worked
            worked += 1
            if confirmation is not None:
                await self._send("erasure_completed", confirmation)
                await to_thread.run_sync(self.service.confirmed, confirmation)
