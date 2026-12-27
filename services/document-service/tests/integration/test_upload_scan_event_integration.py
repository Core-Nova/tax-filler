"""The path a taxpayer's document takes, end to end over the real services: create (PostgreSQL) ->
PUT to the pre-signed URL (S3) -> complete publishes the scan job (NATS) -> the worker consumes it
once -> the result event ``document.extracted`` is on the stream. Then redelivery: the same job a
second time, and a job nacked after a failed scan, leave one result. Synthetic documents only."""

from __future__ import annotations

import asyncio
import json

import pytest

from docscan.events.worker import Worker
from docscan.pipeline.engine import scan_upload as real_scan
from docscan.schemas.events import EVENT_VERSIONS, FIELD
from tests.service.conftest import auth, upload
from tests.service.test_flow import events, run_worker


class FlakyScan:
    """The scan of the service, failing on its first call (a transient error the queue retries)."""

    def __init__(self) -> None:
        self.calls = 0

    def __call__(self, data: bytes, *args, **options):
        self.calls += 1
        if self.calls == 1:
            raise RuntimeError("transient failure of the first attempt")
        return real_scan(data, *args, **options)


async def drained(w: Worker) -> bool:
    """True once no job is left or in flight (the worker does not await its last ack)."""
    for _ in range(20):
        if await w.scan_pending() == 0:
            return True
        # test-quality: allow-sleep polls real NATS for the ack, 20 tries
        await asyncio.sleep(0.1)
    return False


async def completed(client, token, sample) -> tuple[str, dict]:
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 202
    return doc_id, auth(tok)


async def test_upload_scan_job_and_result_event_over_real_services(
    client, comps, worker, token, sample
):
    doc_id, headers = await completed(client, token, sample)

    # the job is on the stream, not yet consumed
    assert await worker.scan_pending() == 1
    await run_worker(worker)
    assert await drained(worker)
    assert await worker.poll_scan(timeout=0.3) == 0  # consumed once: nothing left to deliver

    body = (await client.get(f"/v1/documents/{doc_id}", headers=headers)).json()
    assert body["status"] == "done"
    assert body["docType"] == sample.doc_type
    got = {f["key"]: f["value"] for f in body["fields"]}
    assert all(got[k] == v for k, v in sample.expected.items())

    (extracted,) = await events(comps, "extracted")
    assert extracted["documentId"] == doc_id
    assert extracted["ownerId"] == "alice"
    assert extracted[FIELD] == EVENT_VERSIONS["document.extracted"]
    assert {f["key"]: f["value"] for f in extracted["fields"]} == got
    (uploaded,) = await events(comps, "uploaded")
    assert uploaded[FIELD] == EVENT_VERSIONS["document.uploaded"]
    assert comps.storage.exists(comps.db.get_document(doc_id)["storage_key"])


async def test_the_same_job_delivered_again_changes_nothing(client, comps, worker, token, sample):
    doc_id, headers = await completed(client, token, sample)
    await run_worker(worker)
    before = (await client.get(f"/v1/documents/{doc_id}", headers=headers)).json()

    # a duplicate delivery (a publisher retry without a message id)
    await comps.bus.publish(comps.settings.scan_subject, {"documentId": doc_id})
    await run_worker(worker)

    after = (await client.get(f"/v1/documents/{doc_id}", headers=headers)).json()
    assert after == before
    assert len(await events(comps, "extracted")) == 1  # the result event has a message id
    assert await drained(worker)


async def test_a_job_nacked_after_a_failed_scan_is_redelivered_and_scanned_once(
    client, comps, token, sample
):
    flaky = FlakyScan()
    w = Worker(comps.settings, comps.db, comps.storage, comps.bus, scan_fn=flaky, backoff_base=0.05)
    await w.setup()
    doc_id, headers = await completed(client, token, sample)

    await run_worker(w)  # first delivery: the scan fails, the job is nacked
    assert (await client.get(f"/v1/documents/{doc_id}", headers=headers)).json()["status"] != "done"
    await run_worker(w)  # second delivery: succeeds

    body = (await client.get(f"/v1/documents/{doc_id}", headers=headers)).json()
    assert body["status"] == "done"
    assert flaky.calls == 2
    assert len(await events(comps, "extracted")) == 1
    assert await drained(w)


async def test_a_malformed_job_is_terminated_not_redelivered(comps, worker):
    await comps.bus.publish(comps.settings.scan_subject, {"nothing": "useful"})
    await run_worker(worker)
    assert await worker.poll_scan(timeout=0.5) == 0
    assert await drained(worker)


@pytest.mark.parametrize("subject_name", ["uploaded"])
async def test_the_uploaded_event_has_ids_only(client, comps, token, sample, subject_name):
    doc_id, _ = await completed(client, token, sample)
    (ev,) = await events(comps, subject_name)
    assert ev["documentId"] == doc_id
    assert "fields" not in ev
    assert "ocrText" not in json.dumps(ev)
