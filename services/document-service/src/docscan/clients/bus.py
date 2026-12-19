"""NATS JetStream: streams, publishing (with de-duplication ids) and durable pull consumers."""

from __future__ import annotations

import json
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any

import nats
from nats.js.api import (
    AckPolicy,
    ConsumerConfig,
    ConsumerInfo,
    DeliverPolicy,
    RetentionPolicy,
    StorageType,
    StreamConfig,
)
from nats.js.client import JetStreamContext
from nats.js.errors import NotFoundError

from docscan.config import Settings
from docscan.errors import NotConnectedError
from docscan.schemas.events import stamp

DAY = 24 * 3600


def connect_options(s: Settings) -> dict[str, Any]:
    """Options of ``nats.connect``. With a user (P06a): its password and its own reply inbox
    ``_INBOX.<user>``, the only inbox the server lets it subscribe to, so no service reads another's
    replies."""
    options: dict[str, Any] = {"connect_timeout": 5, "max_reconnect_attempts": -1}
    if s.nats_user:
        options |= {
            "user": s.nats_user,
            "password": s.nats_password,
            "inbox_prefix": f"_INBOX.{s.nats_user}",
        }
    return options


class Bus:
    def __init__(self, settings: Settings):
        self.s = settings
        self.nc: Any = None
        self.js: Any = None

    async def connect(self) -> None:
        self.nc = await nats.connect(self.s.nats_url, **connect_options(self.s))
        self.js = self.nc.jetstream()
        await self.ensure_stream(self.s.stream, self.s.stream_subjects, max_age=7 * DAY)
        # decision records (audit.decision.v1); same settings as libs/messaging AuditEvents
        await self.ensure_stream(
            self.s.audit_stream, self.s.audit_stream_subjects, max_age=30 * DAY
        )
        # the search feed (search.doc.*.v1); same settings as libs/messaging SearchEvents
        await self.ensure_stream(
            self.s.search_stream, self.s.search_stream_subjects, max_age=30 * DAY
        )

    async def close(self) -> None:
        if self.nc is not None and not self.nc.is_closed:
            await self.nc.drain()

    @property
    def connected(self) -> bool:
        return self.nc is not None and self.nc.is_connected

    async def ensure_stream(self, name: str, subjects: list[str], max_age: int = 7 * DAY) -> None:
        try:
            await self.js.stream_info(name)
        except NotFoundError:
            await self.js.add_stream(
                StreamConfig(
                    name=name,
                    subjects=subjects,
                    retention=RetentionPolicy.LIMITS,
                    storage=StorageType.FILE,
                    max_age=max_age,
                    duplicate_window=120,
                )
            )

    async def ping(self) -> None:
        if not self.connected:
            raise NotConnectedError
        await self.js.account_info()

    async def publish(
        self, subject: str, payload: dict[str, Any], msg_id: str | None = None
    ) -> None:
        headers = {"Nats-Msg-Id": msg_id} if msg_id else None
        await self.js.publish(
            subject,
            json.dumps(stamp(subject, payload), ensure_ascii=False, separators=(",", ":")).encode(),
            headers=headers,
            stream=self.s.stream if subject.startswith(self.s.subject_prefix + ".") else None,
        )

    async def pull_consumer(
        self,
        stream: str,
        subject: str,
        durable: str,
        ack_wait: float = 120,
        max_deliver: int = -1,
    ) -> JetStreamContext.PullSubscription:
        sub: JetStreamContext.PullSubscription = await self.js.pull_subscribe(
            subject,
            durable=durable,
            stream=stream,
            config=ConsumerConfig(
                durable_name=durable,
                filter_subject=subject,
                ack_policy=AckPolicy.EXPLICIT,
                deliver_policy=DeliverPolicy.ALL,
                ack_wait=ack_wait,
                max_deliver=max_deliver,
            ),
        )
        return sub

    async def consumer_info(self, stream: str, durable: str) -> ConsumerInfo:
        """The server's counters of a durable consumer (``num_pending``, ``num_ack_pending``)."""
        info: ConsumerInfo = await self.js.consumer_info(stream, durable)
        return info

    async def follow_from(
        self,
        stream: str,
        stream_subjects: list[str],
        subject: str,
        start: datetime,
        cb: Callable[[Any], Awaitable[None]],
    ) -> JetStreamContext.PushSubscription:
        """An ordered (ephemeral, per instance) consumer from ``start`` on; no acknowledgement."""
        await self.ensure_stream(stream, stream_subjects, max_age=30 * DAY)
        sub: JetStreamContext.PushSubscription = await self.js.subscribe(
            subject,
            stream=stream,
            cb=cb,
            ordered_consumer=True,
            idle_heartbeat=5.0,
            config=ConsumerConfig(
                deliver_policy=DeliverPolicy.BY_START_TIME,
                opt_start_time=start.astimezone(UTC).isoformat().replace("+00:00", "Z"),
            ),
        )
        return sub
