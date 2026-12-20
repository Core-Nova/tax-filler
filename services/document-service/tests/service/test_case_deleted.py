"""V33: ``case.deleted`` (filing-service, stream FILING) deletes what document-service holds for
that case: originals and page images in S3, the document rows with their extractions and
versions, and unfinished upload rows. Another case, another taxpayer's documents and the rows of
the firm store stay. Real local PostgreSQL, S3 and NATS, as in the other service tests."""

from __future__ import annotations

import json
import uuid

import pytest
import pytest_asyncio

from docscan.events.casedeleted import CaseDeletedConsumer

from .conftest import auth, upload
from .test_flow import run_worker

CASE = "6f0c1d2e-3a4b-4c5d-8e9f-0a1b2c3d4e5f"
OTHER = "7a1d2e3f-4b5c-4d6e-9fa0-1b2c3d4e5f60"
TAXPAYER = "8b2e3f4a-5c6d-4e7f-8a01-2c3d4e5f6071"


@pytest_asyncio.fixture
async def consumer(comps) -> CaseDeletedConsumer:
    c = CaseDeletedConsumer(comps.settings, comps.bus, comps.db, comps.storage)
    await c.setup()
    return c


def prefix_count(comps, key: str) -> int:
    listing = comps.storage.client.list_objects_v2(
        Bucket=comps.storage.bucket, Prefix=comps.storage.object_prefix(key)
    )
    return int(listing["KeyCount"])


async def announce(comps, body: dict | bytes) -> None:
    data = body if isinstance(body, bytes) else json.dumps(body).encode()
    await comps.bus.js.publish(comps.settings.case_deleted_subject, data)


async def handle(consumer: CaseDeletedConsumer, want: int = 1) -> int:
    done = 0
    for _ in range(20):
        done += await consumer.poll(timeout=0.5)
        if done >= want:
            break
    return done


class Uploads:
    """alice's uploads: a PDF put to a case, optionally completed and scanned (an extraction)."""

    def __init__(self, client, worker, token, sample):
        self.client, self.worker, self.tok, self.pdf = client, worker, token("alice"), sample.pdf

    async def put(self, case_id: str) -> str:
        return await upload(self.client, self.tok, self.pdf, caseId=case_id)

    async def scan(self, case_id: str) -> str:
        doc_id = await self.put(case_id)
        r = await self.client.post(f"/v1/documents/{doc_id}/complete", headers=auth(self.tok))
        assert r.status_code == 202
        await run_worker(self.worker)
        return doc_id


@pytest.fixture
def uploads(client, worker, token, sample) -> Uploads:
    return Uploads(client, worker, token, sample)


async def test_the_documents_of_the_case_go_and_other_cases_stay(comps, consumer, uploads):
    gone = await uploads.scan(CASE)
    pending = await uploads.put(CASE)  # an upload not completed
    kept = await uploads.scan(OTHER)
    gone_key = comps.db.get_document(gone)["storage_key"]
    kept_key = comps.db.get_document(kept)["storage_key"]
    assert comps.db.get_extraction(gone) is not None
    assert prefix_count(comps, gone_key) > 0

    await announce(comps, {"eventId": str(uuid.uuid4()), "caseId": CASE, "taxYear": 2025})
    assert await handle(consumer) == 1

    assert comps.db.get_document(gone) is None
    assert comps.db.get_document(pending) is None
    assert comps.db.get_extraction(gone) is None
    assert comps.db.get_extraction_versions(gone) == []
    assert prefix_count(comps, gone_key) == 0
    assert comps.db.get_document(kept) is not None
    assert comps.db.get_extraction(kept) is not None
    assert prefix_count(comps, kept_key) > 0


async def test_a_redelivered_or_empty_case_is_acknowledged_and_harmless(
    client, comps, consumer, token, sample
):
    tok = token("alice")
    gone = await upload(client, tok, sample.pdf, caseId=CASE)
    kept = await upload(client, tok, sample.pdf, caseId=OTHER)
    for _ in range(2):  # the same event twice, then a case with nothing
        await announce(comps, {"caseId": CASE, "taxYear": 2025})
    await announce(comps, {"caseId": str(uuid.uuid4()), "taxYear": 2025})
    assert await handle(consumer, want=3) == 3
    assert comps.db.get_document(gone) is None
    assert comps.db.get_document(kept) is not None
    assert await consumer.poll(timeout=0.5) == 0  # all acknowledged, nothing waits for a retry


async def test_a_taxpayer_id_narrows_the_deletion_to_that_owner(
    client, comps, consumer, token, sample
):
    mine = await upload(client, token(TAXPAYER), sample.pdf, caseId=CASE)
    someone_else = await upload(client, token("bob"), sample.pdf, caseId=CASE)
    await announce(comps, {"caseId": CASE, "taxYear": 2025, "taxpayerId": TAXPAYER})
    assert await handle(consumer) == 1
    assert comps.db.get_document(mine) is None
    assert comps.db.get_document(someone_else) is not None


async def test_an_unreadable_event_is_terminated_not_retried(
    client, comps, consumer, token, sample
):
    kept = await upload(client, token("alice"), sample.pdf, caseId=CASE)
    await announce(comps, b"not json")
    await announce(comps, {"taxYear": 2025})
    await announce(comps, {"caseId": "case-1"})
    assert await handle(consumer, want=3) == 3
    assert await consumer.poll(timeout=0.5) == 0
    assert comps.db.get_document(kept) is not None
