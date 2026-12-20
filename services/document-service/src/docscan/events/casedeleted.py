"""V33: the durable consumer of ``case.deleted`` (filing-service, stream FILING; durable
``<prefix>-case-deleted``). A deleted draft case takes its documents with it: originals and page
images in S3, the document rows with their extractions and versions, and the rows of unfinished
uploads, all by the same deletion steps as a deleted user's (``docscan.services.retention``).

Only taxpayer documents carry a case id; firm files live in their own tables and prefix with no
case column, so no case id can match one. The payload holds ids only: a personal case has just
``caseId`` and ``taxYear``, a workspace case also ``taxpayerId``, which then narrows the deletion
to that owner. No flag: a deletion that follows another service's deletion is not switchable
(the draft purge that publishes the event is behind its own flag). Redelivery finds nothing and
acknowledges; a database or storage failure naks and the whole step repeats. A payload that
cannot be read is terminated (no redelivery can fix it).
"""

from __future__ import annotations

import logging
import uuid
from collections.abc import Awaitable, Callable
from typing import Any

from anyio import to_thread
from nats.aio.msg import Msg
from nats.errors import TimeoutError as NatsTimeout

from docscan.clients.bus import Bus
from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.errortracking import ErrorContext, report_error
from docscan.events.metrics import record_case_documents
from docscan.logs import ctx
from docscan.repositories.db import Database
from docscan.schemas.events import decode
from docscan.services.retention import delete_case_documents

log = logging.getLogger("docscan.events.casedeleted")
WEEK = 7 * 24 * 3600


def _read(msg: Any) -> tuple[str, str | None]:
    body = decode(getattr(msg, "subject", ""), msg.data)
    if not isinstance(body, dict):
        raise TypeError
    case_id = str(uuid.UUID(str(body.get("caseId"))))
    taxpayer = body.get("taxpayerId")
    owner = str(uuid.UUID(taxpayer)) if isinstance(taxpayer, str) else None
    return case_id, owner


def _case_of(msg: Any) -> tuple[str, str | None] | None:
    """``(caseId, taxpayerId or None)`` of a ``case.deleted`` message; None when unusable."""
    try:
        return _read(msg)
    except (ValueError, TypeError, AttributeError):
        return None


class CaseDeletedConsumer:
    def __init__(self, settings: Settings, bus: Bus, db: Database, storage: Storage):
        self.s, self.bus, self.db, self.storage = settings, bus, db, storage
        self._sub: Any = None

    async def setup(self) -> None:
        # the stream belongs to filing-service; whoever starts first creates it (P06a)
        await self.bus.ensure_stream(
            self.s.filing_stream, self.s.filing_stream_subjects.split(","), max_age=WEEK
        )
        self._sub = await self.bus.pull_consumer(
            self.s.filing_stream,
            self.s.case_deleted_subject,
            f"{self.s.consumer_prefix}-case-deleted",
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
        case = _case_of(msg)
        if case is None:
            log.error("malformed case.deleted event")
            await msg.term()
            return
        case_id, owner = case
        try:
            n = await to_thread.run_sync(
                delete_case_documents, self.db, self.storage, case_id, owner
            )
        except Exception as exc:
            # the message names the error class only: no payload, no traceback text
            log.warning("case deletion failed", extra=ctx(caseId=case_id, error=type(exc).__name__))
            report_error(exc, ErrorContext(kind="job", job="case_deleted", extra={}))
            await msg.nak(delay=5)
            return
        record_case_documents(n)
        log.info("documents of deleted case removed", extra=ctx(caseId=case_id, count=n))
        await msg.ack()
