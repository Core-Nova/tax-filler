"""Decision records of document-service (PV08): every access decision becomes one
``audit.decision.v1`` event (docscan.authz.record), published straight to NATS.

document-service has no transactional outbox (its events are published directly, see bus.py), so
the record is published before the request goes on. Owners' own allows are sampled. When the
record cannot be published, a delegate's request is refused with 503 ``audit_unavailable`` (fail
closed); an owner's request goes on and the loss is counted. Logs carry the permission and result
only, never the record.
"""

from __future__ import annotations

import logging
import random
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from anyio import from_thread

from docscan.authz import (
    Decision,
    DecisionMeta,
    Resource,
    fails_closed,
    keeps_record,
    to_decision_record,
)
from docscan.clients.bus import Bus
from docscan.config import Settings
from docscan.errors import NotConnectedError
from docscan.logs import ctx, request_id_var
from docscan.models.principal import Principal
from docscan.schemas.problems import ProblemError

log = logging.getLogger("docscan.audit")


def _utc_now() -> datetime:
    return datetime.now(UTC)


class DecisionAuditor:
    """Builds, samples and publishes decision records; counts recorded, sampled_out and lost."""

    def __init__(
        self,
        settings: Settings,
        bus: Bus | None,
        draw: Callable[[], float] = random.random,
        now: Callable[[], datetime] = _utc_now,
    ):
        self.s, self.bus, self._draw, self._now = settings, bus, draw, now
        self.counts = {"recorded": 0, "sampled_out": 0, "lost": 0}

    def record(
        self, principal: Principal, permission: str, resource: Resource, decision: Decision
    ) -> None:
        """Call from a worker thread (sync endpoints, ``to_thread``); raises 503 when it must."""
        subject = principal.person()
        meta = DecisionMeta(
            str(uuid.uuid4()), self._now(), self.s.service_name, request_id_var.get()
        )
        record = to_decision_record(subject, permission, resource, decision, meta)
        if not keeps_record(record, self._draw(), self.s.decision_sampling):
            self.counts["sampled_out"] += 1
            return
        try:
            from_thread.run(self._publish, record)
        except Exception:
            self.counts["lost"] += 1
            log.warning(
                "decision record lost",
                extra=ctx(permission=permission, result=record["result"], lost=self.counts["lost"]),
            )
            if fails_closed(subject, decision):
                raise ProblemError(503, "audit_unavailable", "Try again shortly") from None
            return
        self.counts["recorded"] += 1

    async def _publish(self, record: dict[str, Any]) -> None:
        if self.bus is None or not self.bus.connected:
            raise NotConnectedError
        await self.bus.publish(self.s.decision_subject, record, msg_id=record["decisionId"])
