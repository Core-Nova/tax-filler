"""clients/bus.py against the real NATS JetStream: streams, publishing with de-duplication ids,
the stamped payload version, a durable pull consumer, and what happens on a nack. Every test gets
its own streams, subjects and consumers (random suffix) and deletes the streams afterwards."""

from __future__ import annotations

import contextlib
import json
import uuid
from dataclasses import replace

import pytest
import pytest_asyncio
from nats.errors import TimeoutError as NatsTimeout

from docscan.clients.bus import Bus
from docscan.config import Settings
from docscan.schemas.events import EVENT_VERSIONS, FIELD, decode

NEEDS = ("NATS",)


def private_settings() -> Settings:
    u = uuid.uuid4().hex[:10]
    return replace(
        Settings(),
        stream=f"DOC_{u}",
        subject_prefix=f"t{u}.document",
        audit_stream=f"AUD_{u}",
        audit_subject_prefix=f"t{u}.audit",
        search_stream=f"SRCH_{u}",
        search_subject_prefix=f"t{u}.search",
        consumer_prefix=f"c{u}",
    )


@pytest_asyncio.fixture
async def bus():
    s = private_settings()
    b = Bus(s)
    await b.connect()
    try:
        yield b
    finally:
        for name in (s.stream, s.audit_stream, s.search_stream):
            with contextlib.suppress(Exception):
                await b.js.delete_stream(name)
        await b.close()


async def fetch_one(sub, timeout: float = 3.0):
    (msg,) = await sub.fetch(1, timeout=timeout)
    return msg


async def test_connect_creates_the_streams_and_ping_answers(bus):
    assert bus.connected
    await bus.ping()
    for name, subject in (
        (bus.s.stream, f"{bus.s.subject_prefix}.>"),
        (bus.s.audit_stream, f"{bus.s.audit_subject_prefix}.>"),
        (bus.s.search_stream, f"{bus.s.search_subject_prefix}.>"),
    ):
        info = await bus.js.stream_info(name)
        assert info.config.subjects == [subject]
    await bus.ensure_stream(
        bus.s.stream, bus.s.stream_subjects
    )  # again: no error, no second stream


async def test_publish_stamps_the_payload_version_and_the_consumer_reads_it(bus):
    subject = bus.s.scan_subject_for("BG")
    sub = await bus.pull_consumer(bus.s.stream, subject, f"{bus.s.consumer_prefix}-a")
    await bus.publish(subject, {"documentId": "d-1"})

    msg = await fetch_one(sub)
    body = json.loads(msg.data)
    assert body == {FIELD: EVENT_VERSIONS["document.scan.requested.{country}"], "documentId": "d-1"}
    assert decode(msg.subject, msg.data)["documentId"] == "d-1"
    await msg.ack()


@pytest.mark.parametrize("name", ["uploaded", "extracted", "failed", "deleted"])
async def test_every_document_event_carries_its_catalogue_version(bus, name):
    subject = bus.s.event_subject(name)
    sub = await bus.pull_consumer(bus.s.stream, subject, f"{bus.s.consumer_prefix}-{name}")
    await bus.publish(subject, {"documentId": "d-2"})
    msg = await fetch_one(sub)
    # the table keys the unprefixed name; the test subject has a random prefix
    assert json.loads(msg.data)[FIELD] == EVENT_VERSIONS[f"document.{name}"]
    await msg.ack()


async def test_a_payload_that_declares_a_version_keeps_it(bus):
    subject = bus.s.event_subject("uploaded")
    sub = await bus.pull_consumer(bus.s.stream, subject, f"{bus.s.consumer_prefix}-v")
    await bus.publish(subject, {FIELD: 7, "documentId": "d-3"})
    msg = await fetch_one(sub)
    assert json.loads(msg.data)[FIELD] == 7
    await msg.ack()


async def test_the_same_message_id_is_stored_once(bus):
    subject = bus.s.event_subject("extracted")
    for _ in range(3):
        await bus.publish(subject, {"documentId": "d-4"}, msg_id="extracted:d-4:v1")
    await bus.publish(subject, {"documentId": "d-4"}, msg_id="extracted:d-4:v2")
    info = await bus.js.stream_info(bus.s.stream)
    assert info.state.messages == 2


async def test_a_nacked_message_comes_again_and_an_acked_one_does_not(bus):
    subject = bus.s.scan_subject_for("BG")
    durable = f"{bus.s.consumer_prefix}-nak"
    sub = await bus.pull_consumer(bus.s.stream, subject, durable)
    await bus.publish(subject, {"documentId": "d-5"})

    first = await fetch_one(sub)
    assert first.metadata.num_delivered == 1
    await first.nak()
    second = await fetch_one(sub)
    assert second.metadata.num_delivered == 2
    assert json.loads(second.data) == json.loads(first.data)
    await second.ack_sync()

    info = await bus.consumer_info(bus.s.stream, durable)
    assert (info.num_pending, info.num_ack_pending) == (0, 0)
    with pytest.raises(NatsTimeout):
        await sub.fetch(1, timeout=0.5)


async def test_max_deliver_stops_redelivery(bus):
    subject = bus.s.scan_subject_for("BG")
    durable = f"{bus.s.consumer_prefix}-max"
    sub = await bus.pull_consumer(bus.s.stream, subject, durable, max_deliver=2)
    await bus.publish(subject, {"documentId": "d-6"})
    for _ in range(2):
        await (await fetch_one(sub)).nak()
    with pytest.raises(NatsTimeout):
        await sub.fetch(1, timeout=0.7)  # a third delivery never comes


async def test_a_consumer_sees_only_its_own_subject(bus):
    mine, other = bus.s.scan_subject_for("BG"), bus.s.scan_subject_for("XT")
    sub = await bus.pull_consumer(bus.s.stream, mine, f"{bus.s.consumer_prefix}-bg")
    await bus.publish(other, {"documentId": "x"})
    await bus.publish(mine, {"documentId": "b"})
    msg = await fetch_one(sub)
    assert json.loads(msg.data)["documentId"] == "b"
    await msg.ack()
