"""The durable consumer of ``case.health_data_erased`` (filing-service, stream FILING; durable
``<prefix>-case-health-data-erased``): the person withdrew the ``health_data`` consent, so the
papers of that return that prove a disability go, with their page images, recognised text and
extractions (``docscan.services.retention``).

Which papers: the ids filing-service names (types its rule pack marks as health data) and the
types the registry marks ``consent: health_data``. filing-service sends the event only for the
person's own return that was never filed; ``taxpayerId`` is required and narrows the deletion to
that owner. No flag, as for ``case.deleted``. Redelivery finds nothing and acknowledges; a
database or storage failure naks and the whole step repeats; a payload that cannot be read is
terminated. Logs carry the case id and a count, never a type: the type is itself health data.
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Awaitable, Callable
from datetime import datetime
from typing import Any

from anyio import to_thread
from nats.aio.msg import Msg
from nats.errors import TimeoutError as NatsTimeout

from docscan.clients.bus import Bus
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.doctypes import types_with_consent
from docscan.errortracking import ErrorContext, report_error
from docscan.firm.model import KINDS
from docscan.logs import ctx
from docscan.repositories.db import Database
from docscan.schemas.events import decode
from docscan.services.retention import ConsentWithdrawal, delete_consent_documents

log = logging.getLogger("docscan.events.healtherased")
WEEK = 7 * 24 * 3600
CONSENT = "health_data"


def _read(msg: Any) -> ConsentWithdrawal:
    body = decode(getattr(msg, "subject", ""), msg.data)
    if not isinstance(body, dict) or not isinstance(body.get("documentIds"), list):
        raise TypeError
    at = datetime.fromisoformat(str(body.get("occurredAt")))
    if at.tzinfo is None:
        raise ValueError
    return ConsentWithdrawal(
        case_id=str(uuid.UUID(str(body.get("caseId")))),
        owner_id=str(uuid.UUID(str(body.get("taxpayerId")))),
        at=at,
        document_ids=frozenset(str(uuid.UUID(str(i))) for i in body["documentIds"]),
    )


def _withdrawal_of(msg: Any) -> ConsentWithdrawal | None:
    """The withdrawal a message describes; None when unusable."""
    try:
        return _read(msg)
    except (ValueError, TypeError, AttributeError):
        return None


class HealthDataErasedConsumer:
    def __init__(self, settings: Settings, bus: Bus, db: Database, storage: Storage):
        self.s, self.bus, self.db, self.storage = settings, bus, db, storage
        self.types = types_with_consent(CONSENT, KINDS)  # checked at start
        self._sub: Any = None

    async def setup(self) -> None:
        # the stream belongs to filing-service; whoever starts first creates it (P06a)
        await self.bus.ensure_stream(
            self.s.filing_stream, self.s.filing_stream_subjects.split(","), max_age=WEEK
        )
        self._sub = await self.bus.pull_consumer(
            self.s.filing_stream,
            self.s.health_data_erased_subject,
            f"{self.s.consumer_prefix}-case-health-data-erased",
        )

    async def poll(self, timeout: float = 1.0, batch: int = 10) -> int:
        return await self._poll(self._sub, self.handle, timeout, batch)

    @staticmethod
    async def _poll(
        sub: Any, handler: Callable[[Msg], Awaitable[None]], timeout: float, batch: int
    ) -> int:
        try:
            msgs = await sub.fetch(batch, timeout=timeout)
        except (NatsTimeout, TimeoutError):
            return 0
        for m in msgs:
            await handler(m)
        return len(msgs)

    async def handle(self, msg: Any) -> None:
        withdrawal = _withdrawal_of(msg)
        if withdrawal is None:
            log.error("malformed case.health_data_erased event")
            await msg.term()
            return
        case_id = withdrawal.case_id
        try:
            n = await to_thread.run_sync(
                delete_consent_documents, self.db, self.storage, withdrawal, self.types
            )
        except Exception as exc:
            # the message names the error class only: no payload, no traceback text
            log.warning(
                "consent deletion failed", extra=ctx(caseId=case_id, error=type(exc).__name__)
            )
            report_error(exc, ErrorContext(kind="job", job="case_health_data_erased", extra={}))
            await msg.nak(delay=5)
            return
        log.info("papers without consent removed", extra=ctx(caseId=case_id, count=n))
        await msg.ack()
