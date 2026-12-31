"""The two durable consumers of compliance-service's evidence events, run by the worker.

``EvidenceCheckedConsumer`` (``compliance.aml.evidence_checked.v1``, durable
``<prefix>-aml-evidence-checked``): the answers about provisional marks. A failure naks; a payload
that cannot be read is terminated, and the files it was about stay held and are asked about again.

``EvidenceReleasedConsumer``: ``compliance.aml.evidence_released.v1`` (compliance-service, stream
COMPLIANCE; durable ``<prefix>-aml-evidence``), run by the worker: ``docscan.firm.evidence``.

A redelivery finds nothing left to do and acknowledges. A database failure or an object that could
not be deleted naks with a growing delay until it works. A file that is not marked yet (its mark may
still be on its way) is looked at again ``UNMARKED_TRIES`` times, then left alone. A payload that
cannot be read, or a reason this build does not know, is terminated and deletes nothing.
"""

from __future__ import annotations

import logging
import uuid
from datetime import datetime
from typing import Any

from anyio import to_thread
from nats.errors import TimeoutError as NatsTimeout

from docscan.clients.bus import Bus
from docscan.config import Settings
from docscan.errortracking import ErrorContext, report_error
from docscan.logs import ctx
from docscan.schemas.events import decode

from .evidence import REASONS, RETENTION_ENDED, Checked, EvidenceService, Outcome, Release

log = logging.getLogger("docscan.firm.evidence_consumer")
MONTH = 30 * 24 * 3600
FIRST_RETRY, LAST_RETRY = 5, 3600  # seconds; doubled with every delivery
UNMARKED_TRIES = 6


def _read(msg: Any) -> Release:
    body = decode(getattr(msg, "subject", ""), msg.data)
    if not isinstance(body, dict) or not isinstance(body.get("documentIds"), list):
        raise TypeError
    at = datetime.fromisoformat(str(body.get("occurredAt")))
    if at.tzinfo is None or body.get("reason") not in REASONS:
        raise ValueError
    return Release(
        firm_id=str(uuid.UUID(str(body.get("firmId")))),
        file_ids=tuple(uuid.UUID(str(i)) for i in body["documentIds"]),
        reason=body["reason"],
        at=at,
    )


def _release_of(msg: Any) -> Release | None:
    """The release a message describes; None when unusable."""
    try:
        return _read(msg)
    except (ValueError, TypeError, AttributeError):
        return None


def _deliveries(msg: Any) -> int:
    return int(msg.metadata.num_delivered or 1)


def _delay(deliveries: int) -> int:
    return min(FIRST_RETRY * 2 ** min(deliveries - 1, 10), LAST_RETRY)


def _moment(value: object) -> datetime:
    at = datetime.fromisoformat(str(value))
    if at.tzinfo is None:
        raise ValueError
    return at


def _answers_of(msg: Any) -> tuple[str, tuple[Checked, ...]] | None:
    """The firm and the answers of a message; None when unusable."""
    try:
        body = decode(getattr(msg, "subject", ""), msg.data)
        firm = str(uuid.UUID(str(body["firmId"])))
        return firm, tuple(_checked(item) for item in body["items"])
    except (ValueError, TypeError, AttributeError, KeyError):
        return None


def _checked(item: dict[str, Any]) -> Checked:
    if not isinstance(item["referenced"], bool):
        raise TypeError
    return Checked(uuid.UUID(str(item["documentId"])), _moment(item["markedAt"]),
                   item["referenced"])  # fmt: skip


class _ComplianceConsumer:
    """What both share: the stream, one durable, the poll."""

    def __init__(self, settings: Settings, bus: Bus, service: EvidenceService):
        self.s, self.bus, self.service = settings, bus, service
        self._sub: Any = None

    async def setup(self) -> None:
        # the stream belongs to compliance-service; whoever starts first creates it (P06a)
        await self.bus.ensure_stream(
            self.s.compliance_stream,
            self.s.compliance_stream_subjects.split(","),
            max_age=MONTH,
        )
        self._sub = await self.bus.pull_consumer(
            self.s.compliance_stream,
            *self.source(),
        )

    def source(self) -> tuple[str, str]:
        """The subject and the durable consumer on it."""
        raise NotImplementedError

    async def handle(self, msg: Any) -> None:
        raise NotImplementedError

    async def poll(self, timeout: float = 1.0, batch: int = 10) -> int:
        try:
            msgs = await self._sub.fetch(batch, timeout=timeout)
        except (NatsTimeout, TimeoutError):
            return 0
        for msg in msgs:
            await self.handle(msg)
        return len(msgs)


class EvidenceCheckedConsumer(_ComplianceConsumer):
    def source(self) -> tuple[str, str]:
        return self.s.evidence_checked_subject, f"{self.s.consumer_prefix}-aml-evidence-checked"

    async def handle(self, msg: Any) -> None:
        answers = _answers_of(msg)
        if answers is None:
            log.error("malformed answer event")
            await msg.term()
            return
        try:
            await to_thread.run_sync(self.service.answered, *answers)
        except Exception as exc:
            log.warning("answer failed", extra=ctx(error=type(exc).__name__))
            report_error(exc, ErrorContext(kind="job", job="file_hold_answer", extra={}))
            await msg.nak(delay=_delay(_deliveries(msg)))
            return
        await msg.ack()


class EvidenceReleasedConsumer(_ComplianceConsumer):
    def source(self) -> tuple[str, str]:
        return self.s.evidence_released_subject, f"{self.s.consumer_prefix}-aml-evidence"

    async def handle(self, msg: Any) -> None:
        release = _release_of(msg)
        if release is None:
            log.error("malformed release event")
            await msg.term()
            return
        try:
            outcome = await to_thread.run_sync(self.service.apply, release)
        except Exception as exc:
            log.warning("release failed", extra=ctx(error=type(exc).__name__))
            report_error(exc, ErrorContext(kind="job", job="file_release", extra={}))
            await msg.nak(delay=_delay(_deliveries(msg)))
            return
        await self.service.publish(outcome.gone)
        if self._again(release, outcome, _deliveries(msg)):
            await msg.nak(delay=_delay(_deliveries(msg)))
            return
        await msg.ack()

    @staticmethod
    def _again(release: Release, outcome: Outcome, deliveries: int) -> bool:
        if outcome.failed:
            return True
        if not outcome.unmarked or release.reason != RETENTION_ENDED:
            return False
        if deliveries < UNMARKED_TRIES:
            return True
        log.warning("released files are not marked, left alone", extra=ctx(count=outcome.unmarked))
        return False
