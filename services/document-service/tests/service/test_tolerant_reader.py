"""PV15b: every consumer of document-service reads what a newer producer sends.

A payload one ``schemaVersion`` above the current one, with fields this build has never heard of,
is processed like any other: the handler's effect happens, nothing is terminated or retried.
Real local PostgreSQL, S3 and NATS, as in the other service tests.
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta

from docscan.events.revoked import RevokedGrantFollower
from docscan.schemas.events import FIELD, current

from .conftest import auth, upload
from .test_flow import erasure_confirmations, events, run_worker
from .test_revoked_grants import _wait_for

UNKNOWN = {"fieldAddedInAFutureVersion": "x", "nestedFromTheFuture": {"a": 1, "b": ["c"]}}


def newer(subject: str, payload: dict) -> dict:
    return {FIELD: current(subject) + 1, **payload, **UNKNOWN}


class NewerProducer:
    """Stands in for ``Bus.publish``: what is sent to ``subject`` comes from a producer one release ahead."""

    def __init__(self, publish, subject: str):
        self.publish, self.subject = publish, subject
        self.sent: list[dict] = []

    async def __call__(self, subject, payload, msg_id=None):
        if subject == self.subject:
            payload = newer("document.scan", payload)
            self.sent.append(payload)
        await self.publish(subject, payload, msg_id=msg_id)


async def test_scan_job_of_a_newer_version_is_scanned_and_acknowledged(
    client, comps, worker, token, sample
):
    producer = NewerProducer(comps.bus.publish, comps.settings.scan_subject)
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    comps.bus.publish = producer  # the job is published by "a producer one release ahead"
    try:
        done = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    finally:
        del comps.bus.publish
    assert done.status_code == 202
    assert producer.sent[0][FIELD] == 2
    assert "fieldAddedInAFutureVersion" in producer.sent[0]

    await run_worker(worker)

    body = (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).json()
    assert body["status"] == "done"
    assert body["docType"] == sample.doc_type
    assert len(await events(comps, "extracted")) == 1
    # acknowledged, not terminated or waiting for a redelivery
    assert await worker.poll_scan(timeout=0.5) == 0


async def test_user_deleted_of_a_newer_version_deletes_the_documents_and_is_confirmed(
    client, comps, worker, token, sample
):
    gone = await upload(client, token("dora"), sample.pdf)
    kept = await upload(client, token("emil"), sample.pdf)
    event = newer(
        "user.deleted",
        {
            "eventId": str(uuid.uuid4()),
            # test-quality: allow-clock the event is handled against the real clock
            "occurredAt": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "userId": "dora",
        },
    )
    await comps.bus.publish(comps.settings.user_deleted_subject, event)
    handled = 0
    for _ in range(20):
        handled += await worker.poll_user_deleted(timeout=0.5)
        if handled:
            break
    assert handled == 1
    assert comps.db.get_document(gone) is None
    assert comps.db.get_document(kept) is not None
    confirmations = await erasure_confirmations(comps)
    assert [c["userId"] for c in confirmations] == ["dora"]
    assert await worker.poll_user_deleted(timeout=0.5) == 0


def _revoked(grant_id: str) -> dict:
    # test-quality: allow-clock the revocation cache expires entries against the real clock
    now = datetime.now(UTC)
    return newer(
        "identity.grant.revoked.v1",
        {
            "eventId": str(uuid.uuid4()),
            "grantId": grant_id,
            "occurredAt": now.isoformat(),
            "expiresAt": (now + timedelta(days=30)).isoformat(),
            "reason": "revoked",
        },
    )


def test_revoked_grant_cache_reads_a_newer_version():
    from docscan.repositories.revoked_grants import RevokedGrantCache

    cache = RevokedGrantCache()
    assert cache.record_event(json.dumps(_revoked("g-newer")).encode())
    assert cache.ids() == {"g-newer"}


async def test_revoked_grant_follower_reads_a_newer_version_from_the_stream(comps):
    s = comps.settings
    await comps.bus.ensure_stream(s.grants_stream, s.grants_stream_subjects)
    await RevokedGrantFollower(s, comps.bus, comps.revoked).start()
    await comps.bus.publish(s.grant_revoked_subject, _revoked("g-future"))
    assert await _wait_for(comps.revoked, "g-future")
