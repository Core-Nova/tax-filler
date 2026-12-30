"""``case.health_data_erased`` (filing-service, stream FILING) deletes the papers of that case that
prove a disability, with everything read from them: by the ids filing-service names and by the
types the registry keeps only with the ``health_data`` consent. Every other paper of the case,
another case, another owner, a workspace's papers and papers uploaded after the event stay. Real
local PostgreSQL, S3 and NATS, as in the other service tests."""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest
import pytest_asyncio

from docscan.events.healtherased import HealthDataErasedConsumer

from .conftest import auth, upload
from .test_flow import run_worker

CASE = "6f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f"
OTHER = "7a1d2e3f-4b5c-4d6e-9fa0-1b2c3d4e5f60"
TAXPAYER = "8b2e3f4a-5c6d-4e7f-8a01-2c3d4e5f6071"
HEALTH_TYPE = "telk_decision"


@pytest_asyncio.fixture
async def consumer(comps) -> HealthDataErasedConsumer:
    c = HealthDataErasedConsumer(comps.settings, comps.bus, comps.db, comps.storage)
    await c.setup()
    return c


class Papers:
    """Uploads to a case, as the taxpayer unless told otherwise, and one scanned to the end."""

    def __init__(self, client, token, sample, worker):
        self.client, self.token, self.pdf, self.worker = client, token, sample.pdf, worker

    async def put(self, case_id: str = CASE, owner: str = TAXPAYER, **body) -> str:
        return await upload(self.client, self.token(owner), self.pdf, caseId=case_id, **body)

    async def scan(self, type_hint: str) -> str:
        doc_id = await self.put(typeHint=type_hint)
        headers = auth(self.token(TAXPAYER))
        r = await self.client.post(f"/v1/documents/{doc_id}/complete", headers=headers)
        assert r.status_code == 202
        await run_worker(self.worker)
        return doc_id


@pytest.fixture
def papers(client, token, sample, worker) -> Papers:
    return Papers(client, token, sample, worker)


def event(**changes) -> dict:
    body = {
        "eventId": str(uuid.uuid4()),
        # test-quality: allow-clock the deletion compares with the creation time stored in the database
        "occurredAt": (datetime.now(UTC) + timedelta(minutes=1)).isoformat(),
        "caseId": CASE,
        "taxYear": 2025,
        "taxpayerId": TAXPAYER,
        "documentIds": [],
    }
    return {k: v for k, v in {**body, **changes}.items() if v is not None}


async def deliver(comps, consumer: HealthDataErasedConsumer, *bodies: dict | bytes) -> None:
    for body in bodies:
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        await comps.bus.js.publish(comps.settings.health_data_erased_subject, data)
    done = 0
    for _ in range(20):
        done += await consumer.poll(timeout=0.5)
        if done >= len(bodies):
            break
    assert done == len(bodies)
    assert await consumer.poll(timeout=0.5) == 0  # all settled, nothing waits for a retry


def objects(comps, key: str) -> int:
    listing = comps.storage.client.list_objects_v2(
        Bucket=comps.storage.bucket, Prefix=comps.storage.object_prefix(key)
    )
    return int(listing["KeyCount"])


async def test_a_health_paper_goes_with_everything_read_from_it_and_the_rest_stays(
    comps, consumer, papers
):
    paper = await papers.scan(HEALTH_TYPE)
    unfinished = await papers.put(typeHint="disability_child_document")
    kept = [
        await papers.put(typeHint="invoice"),
        await papers.put(),
        await papers.put(OTHER, typeHint=HEALTH_TYPE),
    ]
    kept.append(await papers.put(owner="bob", typeHint=HEALTH_TYPE))
    key = comps.db.get_document(paper)["storage_key"]
    assert comps.db.get_extraction(paper) is not None
    assert objects(comps, key) > 0

    await deliver(comps, consumer, event(), event())  # and once more: a redelivery

    assert comps.db.get_document(paper) is None
    assert comps.db.get_document(unfinished) is None
    assert comps.db.get_extraction(paper) is None
    assert comps.db.get_extraction_versions(paper) == []
    assert objects(comps, key) == 0
    assert all(comps.db.get_document(d) is not None for d in kept)


async def test_the_documents_filing_names_go_whatever_their_type_here(comps, consumer, papers):
    named = await papers.put(typeHint="other")
    kept = await papers.put(typeHint="other")
    elsewhere = await papers.put(OTHER, typeHint="other")
    ids = [named, elsewhere, str(uuid.uuid4())]
    await deliver(comps, consumer, event(documentIds=ids))
    assert comps.db.get_document(named) is None
    assert comps.db.get_document(kept) is not None
    assert comps.db.get_document(elsewhere) is not None


async def test_a_paper_uploaded_after_the_event_is_under_a_later_consent(comps, consumer, papers):
    paper = await papers.put(typeHint=HEALTH_TYPE)
    # test-quality: allow-clock the deletion compares with the creation time stored in the database
    earlier = (datetime.now(UTC) - timedelta(hours=1)).isoformat()
    await deliver(comps, consumer, event(occurredAt=earlier, documentIds=[paper]))
    assert comps.db.get_document(paper) is not None


async def test_a_paper_a_workspace_holds_stays(comps, consumer, papers):
    paper = await papers.put(typeHint=HEALTH_TYPE)
    with comps.db.pool.connection() as c:
        c.execute("update document set workspace_id = %s where id = %s", (str(uuid.uuid4()), paper))
    await deliver(comps, consumer, event(documentIds=[paper]))
    assert comps.db.get_document(paper) is not None


async def test_an_unreadable_event_is_terminated_and_deletes_nothing(comps, consumer, papers):
    paper = await papers.put(typeHint=HEALTH_TYPE)
    await deliver(
        comps,
        consumer,
        b"not json",
        event(caseId="case-1"),
        event(taxpayerId=None),
        event(occurredAt="yesterday"),
        event(documentIds="all"),
    )
    assert comps.db.get_document(paper) is not None
