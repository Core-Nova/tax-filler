from __future__ import annotations

import asyncio
import json
import logging

import httpx
import pytest

from docscan.events.worker import Worker
from docscan.repositories.db import FINAL_STATUSES
from docscan.services.documents import template_set_version

from .conftest import MIME, auth, upload

MB = 1024 * 1024


async def events(comps, name: str, want: int = 1, timeout: float = 5.0) -> list[dict]:
    sub = await comps.bus.js.pull_subscribe(
        comps.settings.event_subject(name), stream=comps.settings.stream
    )
    try:
        msgs = await sub.fetch(want + 5, timeout=timeout)
    except Exception:
        return []
    return [json.loads(m.data) for m in msgs]


async def run_worker(worker: Worker, jobs: int = 1) -> None:
    done = 0
    for _ in range(40):
        done += await worker.poll_scan(timeout=0.5)
        if done >= jobs:
            return
    raise AssertionError("worker did not receive the job")


async def test_full_flow(client, comps, worker, token, sample):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)

    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 202
    assert r.json()["status"] == "queued"
    assert (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).json()[
        "status"
    ] == "queued"

    await run_worker(worker)

    body = (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).json()
    assert body["status"] == "done"
    assert body["docType"] == sample.doc_type
    assert body["templateSetVersion"] == template_set_version()
    got = {f["key"]: f["value"] for f in body["fields"]}
    for key, value in sample.expected.items():
        assert got[key] == value, key
    f0 = body["fields"][0]
    assert {"key", "value", "confidence", "page", "bbox", "checks"} <= f0.keys()

    extracted = await events(comps, "extracted")
    assert len(extracted) == 1
    ev = extracted[0]
    assert ev["documentId"] == doc_id
    assert ev["ownerId"] == "alice"
    assert ev["docType"] == sample.doc_type
    assert {f["key"]: f["value"] for f in ev["fields"]} == got
    assert all("raw" not in f and "text" not in f for f in ev["fields"])
    assert "text" not in ev
    assert "ocrText" not in ev
    assert len(await events(comps, "uploaded")) == 1

    # list and page image
    listed = (await client.get("/v1/documents?caseId=case-1", headers=auth(tok))).json()[
        "documents"
    ]
    assert [d["documentId"] for d in listed] == [doc_id]
    assert "fields" not in listed[0]
    page = await client.get(f"/v1/documents/{doc_id}/pages/0.png", headers=auth(tok))
    assert page.status_code == 200
    assert page.headers["content-type"] == "image/png"
    assert page.content[:8] == b"\x89PNG\r\n\x1a\n"
    assert page.headers["cache-control"] == "private, no-store"
    assert (
        await client.get(f"/v1/documents/{doc_id}/pages/9.png", headers=auth(tok))
    ).status_code == 404
    assert (
        await client.get(f"/v1/documents/{doc_id}/pages/x.png", headers=auth(tok))
    ).status_code == 404


async def test_job_that_arrives_before_queued_is_committed_is_still_scanned(
    client, comps, worker, token, sample
):
    # Race seen live: complete() publishes the job, then marks the document "queued". A fast
    # worker sees "uploaded"; it must scan, not drop the job (which left the document stuck).
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 202
    comps.db.transition(doc_id, "uploaded")  # as if the worker ran before the "queued" commit

    await run_worker(worker)

    body = (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).json()
    assert body["status"] == "done"
    assert body["docType"] == sample.doc_type


async def test_photo_flow_serves_the_straightened_page(client, comps, worker, token):
    from docscan_bg.samples import make_document, make_variant, render_image

    base = make_document("sb_45_5", "standard", seed=5, index=0)
    data, ctype = make_variant(render_image(base.pdf), "rot_m5_photo", "t")
    tok = token("alice")
    doc_id = await upload(client, tok, data, content_type=MIME[ctype])
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await run_worker(worker)
    row = comps.db.get_document(doc_id)
    assert row["status"] in {"done", "needs_review"}
    assert row["doc_type"] == "sb_45_5"
    assert comps.storage.exists(comps.storage.page_key(row["storage_key"], 0))
    page = await client.get(f"/v1/documents/{doc_id}/pages/0.png", headers=auth(tok))
    assert page.status_code == 200
    assert page.content[:4] == b"\x89PNG"


async def test_unknown_document_is_reported_not_guessed(client, comps, worker, token):
    from docscan_bg.samples import make_unknown

    tok = token("alice")
    doc_id = await upload(client, tok, make_unknown("prose", 5, 0).pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await run_worker(worker)
    body = (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).json()
    assert body["status"] == "unknown"
    assert "fields" not in body
    failed = await events(comps, "failed")
    assert failed
    assert failed[0]["reason"] == "unknown_document"


async def test_recognised_text_is_served_to_the_owner_only(client, comps, worker, token):
    """K27: a document of no known type still gives its text; it stays out of rows and events."""
    from docscan_bg.samples import make_unknown

    tok = token("alice")
    doc_id = await upload(client, tok, make_unknown("prose", 5, 0).pdf)
    url = f"/v1/documents/{doc_id}/text"
    assert (await client.get(url, headers=auth(tok))).json()["code"] == "text_not_found"
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await run_worker(worker)
    answer = await client.get(url, headers=auth(tok))
    assert answer.status_code == 200
    assert answer.headers["cache-control"] == "private, no-store"
    body = answer.json()
    assert body["documentId"] == doc_id
    assert body["lines"]
    line = max((x["text"] for x in body["lines"]), key=len)
    assert (await client.get(url, headers=auth(token("mallory")))).status_code == 404
    assert line not in str(comps.db.get_extraction(doc_id))
    assert line not in str(await events(comps, "failed"))
    key = comps.storage.text_key(comps.db.get_document(doc_id)["storage_key"])
    assert comps.storage.exists(key)
    await client.delete(f"/v1/documents/{doc_id}", headers=auth(tok))
    assert not comps.storage.exists(key)


# ------------------------------------------------------------------------- validation
async def test_create_rejects_bad_type_and_oversize(client, token):
    tok = token("alice")
    base = {"caseId": "c", "taxYear": 2025, "filename": "x"}
    r = await client.post(
        "/v1/documents", json={**base, "contentType": "text/plain", "size": 10}, headers=auth(tok)
    )
    assert r.status_code == 400
    assert r.json()["code"] == "unsupported_content_type"
    r = await client.post(
        "/v1/documents",
        json={**base, "contentType": "application/pdf", "size": 20 * MB + 1},
        headers=auth(tok),
    )
    assert r.status_code == 413
    assert r.json()["code"] == "file_too_large"
    r = await client.post("/v1/documents", json={**base, "taxYear": 2025}, headers=auth(tok))
    assert r.status_code == 400
    assert r.json()["code"] == "validation_failed"


@pytest.mark.parametrize("name", ["invoice.html", "scan.svg", "a.pdf.exe", "photo.png", "x.jar"])
async def test_create_refuses_a_name_of_another_or_an_active_type(client, token, name):
    tok = token("alice")
    body = {"caseId": "c", "taxYear": 2025, "contentType": "image/jpeg", "size": 10}
    r = await client.post("/v1/documents", json={**body, "filename": name}, headers=auth(tok))
    assert r.status_code == 400
    assert r.json()["code"] == "unsupported_content_type"
    r = await client.post(
        "/v1/documents", json={**body, "filename": "IMG_1.HEIC"}, headers=auth(tok)
    )
    assert r.status_code == 201, "an extension of no known type is not refused"


async def test_complete_rejects_content_that_is_not_pdf_jpeg_png(client, comps, token):
    tok = token("alice")
    data = b"MZ\x90\x00 this is an executable pretending to be a pdf" * 20
    doc_id = await upload(client, tok, data)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 422
    assert r.json()["code"] == "unsupported_file_type"
    row = comps.db.get_document(doc_id)
    assert row["status"] == "rejected"
    assert not comps.storage.exists(row["storage_key"])  # original removed
    again = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert again.status_code == 422


async def test_complete_rejects_declared_type_that_does_not_match_the_bytes(client, token, sample):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf, content_type="image/png")
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 422
    assert r.json()["code"] == "unsupported_file_type"


async def test_upload_url_is_bound_to_declared_length(client, token, sample):
    tok = token("alice")
    r = await client.post(
        "/v1/documents",
        json={
            "caseId": "c",
            "taxYear": 2025,
            "contentType": "application/pdf",
            "size": len(sample.pdf),
            "filename": "a.pdf",
        },
        headers=auth(tok),
    )
    url = r.json()["uploadUrl"]
    async with httpx.AsyncClient() as raw:
        too_big = await raw.put(
            url, content=sample.pdf + b"0" * 1000, headers={"Content-Type": "application/pdf"}
        )
        wrong_type = await raw.put(url, content=sample.pdf, headers={"Content-Type": "text/html"})
    assert too_big.status_code >= 400
    assert wrong_type.status_code >= 400


async def test_complete_without_upload_is_409(client, token):
    tok = token("alice")
    r = await client.post(
        "/v1/documents",
        json={
            "caseId": "c",
            "taxYear": 2025,
            "contentType": "application/pdf",
            "size": 100,
            "filename": "a.pdf",
        },
        headers=auth(tok),
    )
    doc_id = r.json()["documentId"]
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 409
    assert r.json()["code"] == "upload_missing"


async def test_complete_rejects_too_many_pages(client, token):
    import io

    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf)
    for _ in range(31):
        c.drawString(100, 700, "x")
        c.showPage()
    c.save()
    tok = token("alice")
    doc_id = await upload(client, tok, buf.getvalue())
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 422
    assert r.json()["code"] == "too_many_pages"


async def test_complete_is_idempotent(client, comps, token, sample):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    for _ in range(3):
        r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
        assert r.status_code == 202
    assert len(await events(comps, "uploaded", want=3, timeout=1.0)) == 1


# ------------------------------------------------------------------------- worker
class _Counting:
    """Wraps the scan function and records every call."""

    def __init__(self, real):
        self.real = real
        self.calls: list[int] = []

    def __call__(self, *a, **kw):
        self.calls.append(1)
        return self.real(*a, **kw)


class _Flaky:
    """Fails the first two calls, then delegates."""

    def __init__(self, real):
        self.real = real
        self.attempts: list[int] = []

    def __call__(self, *a, **kw):
        self.attempts.append(1)
        if len(self.attempts) < 3:
            raise RuntimeError("engine hiccup")
        return self.real(*a, **kw)


def _broken(*a, **kw):
    raise RuntimeError("always")


async def test_redelivery_is_idempotent(client, comps, worker, token, sample, monkeypatch):
    counting = _Counting(worker.scan_fn)
    calls = counting.calls
    worker.scan_fn = counting
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await run_worker(worker)
    assert len(calls) == 1

    # the broker delivers the same job again (e.g. the ack was lost)
    await comps.bus.js.publish(
        comps.settings.scan_subject, json.dumps({"documentId": doc_id}).encode()
    )
    await run_worker(worker)
    assert len(calls) == 1  # not scanned twice
    with comps.db.pool.connection() as c:
        assert c.execute("select count(*) as n from extraction").fetchone()["n"] == 1
    assert len(await events(comps, "extracted", want=3, timeout=1.0)) == 1  # de-duplicated

    # a changed template set means the document is read again
    comps.db.transition(doc_id, "done", template_set_version="old-version")
    await comps.bus.js.publish(
        comps.settings.scan_subject, json.dumps({"documentId": doc_id}).encode()
    )
    await run_worker(worker)
    assert len(calls) == 2
    assert comps.db.get_document(doc_id)["template_set_version"] == template_set_version()


async def test_transient_failure_is_retried_with_backoff(client, comps, worker, token, sample):
    flaky = _Flaky(worker.scan_fn)
    attempts = flaky.attempts
    worker.scan_fn = flaky
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    for _ in range(60):
        await worker.poll_scan(timeout=0.3)
        if comps.db.get_document(doc_id)["status"] in FINAL_STATUSES:
            break
    assert len(attempts) == 3
    assert comps.db.get_document(doc_id)["status"] == "done"


async def test_gives_up_after_max_deliveries(client, comps, worker, token, sample):
    worker.scan_fn = _broken
    object.__setattr__(worker.s, "max_deliveries", 3)
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    for _ in range(60):
        await worker.poll_scan(timeout=0.3)
        if comps.db.get_document(doc_id)["status"] == "failed":
            break
    row = comps.db.get_document(doc_id)
    assert row["status"] == "failed"
    assert row["failure_reason"] == "processing_error"
    failed = await events(comps, "failed")
    assert failed
    assert failed[0]["reason"] == "processing_error"
    # the message was terminated: nothing more is delivered
    assert await worker.poll_scan(timeout=0.5) == 0


async def test_corrupt_file_fails_without_retry(client, comps, worker, token):
    tok = token("alice")
    bad = b"%PDF-1.4\n" + b"garbage" * 50  # right magic, not a readable PDF
    doc_id = await upload(client, tok, bad)
    # validation catches it at complete
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 422
    assert r.json()["code"] == "unreadable_file"


# ------------------------------------------------------------------------- delete and retention
async def test_delete_removes_object_pages_and_rows(client, comps, worker, token):
    from docscan_bg.samples import make_document, make_variant, render_image

    base = make_document("sb_45_5", "standard", seed=5, index=0)
    data, ctype = make_variant(render_image(base.pdf), "blur", "t")
    tok = token("alice")
    doc_id = await upload(client, tok, data, content_type=MIME[ctype])
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await run_worker(worker)
    row = comps.db.get_document(doc_id)
    prefix = comps.storage.document_prefix("alice", doc_id)
    listing = comps.storage.client.list_objects_v2(Bucket=comps.storage.bucket, Prefix=prefix)
    assert listing["KeyCount"] >= 2  # original and a page image

    assert (await client.delete(f"/v1/documents/{doc_id}", headers=auth(tok))).status_code == 204
    assert comps.db.get_document(doc_id) is None
    assert comps.db.get_extraction(doc_id) is None
    assert not comps.storage.exists(row["storage_key"])
    assert (
        comps.storage.client.list_objects_v2(Bucket=comps.storage.bucket, Prefix=prefix)["KeyCount"]
        == 0
    )
    assert (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).status_code == 404
    assert len(await events(comps, "deleted")) == 1


async def test_user_deleted_event_removes_all_documents(client, comps, worker, token, sample):
    a1 = await upload(client, token("alice"), sample.pdf)
    a2 = await upload(client, token("alice"), sample.pdf)
    b1 = await upload(client, token("bob"), sample.pdf)
    await comps.bus.js.publish(
        comps.settings.user_deleted_subject, json.dumps({"userId": "alice"}).encode()
    )
    for _ in range(20):
        if await worker.poll_user_deleted(timeout=0.5):
            break
    assert comps.db.get_document(a1) is None
    assert comps.db.get_document(a2) is None
    assert comps.db.get_document(b1) is not None
    assert (
        comps.storage.client.list_objects_v2(
            Bucket=comps.storage.bucket, Prefix=comps.storage.document_prefix("alice", a1)
        )["KeyCount"]
        == 0
    )


async def erasure_confirmations(comps) -> list[dict]:
    sub = await comps.bus.js.pull_subscribe(
        comps.settings.erasure_completed_subject, stream=comps.settings.identity_stream
    )
    try:
        msgs = await sub.fetch(5, timeout=2.0)
    except Exception:
        return []
    return [json.loads(m.data) for m in msgs]


async def test_user_deleted_is_confirmed_once_with_ids_only(client, comps, worker, token, sample):
    await upload(client, token("carol"), sample.pdf)
    for _ in range(2):  # a repeated command deletes nothing more and is confirmed once
        await comps.bus.js.publish(
            comps.settings.user_deleted_subject, json.dumps({"userId": "carol"}).encode()
        )
    handled = 0
    for _ in range(20):
        handled += await worker.poll_user_deleted(timeout=0.5)
        if handled >= 2:
            break
    assert handled == 2
    confirmations = await erasure_confirmations(comps)
    assert len(confirmations) == 1
    assert set(confirmations[0]) == {"schemaVersion", "eventId", "occurredAt", "userId", "service"}
    assert confirmations[0]["userId"] == "carol"
    assert confirmations[0]["service"] == "document-service"
    assert comps.db.documents_of_owner("carol") == []


async def test_stale_awaiting_upload_rows_are_cleaned(client, comps, token, sample):
    from docscan.services.retention import cleanup_stale_uploads

    tok = token("alice")
    old = await upload(client, tok, sample.pdf)
    fresh = await upload(client, tok, sample.pdf)
    comps.db.backdate(old, 2 * 3600)
    assert cleanup_stale_uploads(comps.db, comps.storage, 3600) == 1
    assert comps.db.get_document(old) is None
    assert comps.db.get_document(fresh) is not None
    assert not comps.storage.exists(comps.storage.original_key("alice", old))


async def test_rescan_keeps_the_previous_extraction_as_an_earlier_version(
    client, comps, worker, token, sample
):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await run_worker(worker)
    assert len(comps.db.get_extraction_versions(doc_id)) == 1  # first scan: nothing earlier
    first = comps.db.get_extraction(doc_id)

    # a changed template set means the document is read again; the first reading must stay
    comps.db.transition(doc_id, "done", template_set_version="old-version")
    await comps.bus.js.publish(
        comps.settings.scan_subject, json.dumps({"documentId": doc_id}).encode()
    )
    await run_worker(worker)

    versions = comps.db.get_extraction_versions(doc_id)
    assert [v["version"] for v in versions] == [1, 2]
    assert versions[0]["result_json"] == first["result_json"]
    assert versions[0]["template_set_version"] == first["template_set_version"]
    assert versions[1]["template_set_version"] == template_set_version()
    # the current extraction is still the single row the API serves
    assert comps.db.get_extraction(doc_id)["template_set_version"] == template_set_version()
    with comps.db.pool.connection() as c:
        assert c.execute("select count(*) as n from extraction").fetchone()["n"] == 1

    # deleting the document removes the earlier versions with it
    comps.db.delete_document(doc_id)
    with comps.db.pool.connection() as c:
        assert c.execute("select count(*) as n from extraction_version").fetchone()["n"] == 0


async def test_migrations_are_idempotent(comps):
    comps.db.migrate()
    comps.db.migrate()
    with comps.db.pool.connection() as c:
        assert (
            c.execute("select version_num from alembic_version").fetchone()["version_num"] == "0019"
        )


# ------------------------------------------------------------------------- stuck documents
async def lose_jobs(worker: Worker) -> None:
    """Take every waiting scan job off the stream, as if the worker had died with it."""
    while True:
        try:
            msgs = await worker._scan_sub.fetch(5, timeout=0.5)
        except Exception:
            return
        if not msgs:  # an empty stream answers with a timeout or with an empty list
            return
        for m in msgs:
            await m.term()


async def test_stuck_queued_document_is_requeued_and_then_scanned(
    client, comps, worker, token, sample
):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await lose_jobs(worker)

    assert await worker.sweep_stuck() == 0  # still young
    comps.db.backdate_updated(doc_id, 300)
    assert await worker.sweep_stuck() == 1
    row = comps.db.get_document(doc_id)
    assert row["status"] == "queued"
    assert row["attempts"] == 2

    await run_worker(worker)
    body = (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).json()
    assert body["status"] == "done"
    assert body["attempts"] == 2
    assert body["updatedAt"]
    listed = (await client.get("/v1/documents?caseId=case-1", headers=auth(tok))).json()[
        "documents"
    ]
    assert listed[0]["attempts"] == 2
    assert listed[0]["updatedAt"]


async def test_stuck_reading_document_is_requeued(client, comps, worker, token, sample):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await lose_jobs(worker)
    comps.db.transition(doc_id, "reading")
    comps.db.backdate_updated(doc_id, 300)
    assert await worker.sweep_stuck() == 1
    await run_worker(worker)
    assert comps.db.get_document(doc_id)["status"] == "done"


async def test_three_timeouts_fail_the_document_and_publish_the_event(
    client, comps, worker, token, sample
):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await lose_jobs(worker)
    for expected in (2, 3):
        comps.db.backdate_updated(doc_id, 300)
        assert await worker.sweep_stuck() == 1
        assert comps.db.get_document(doc_id)["attempts"] == expected
        await lose_jobs(worker)
    comps.db.backdate_updated(doc_id, 300)
    assert await worker.sweep_stuck() == 1
    row = comps.db.get_document(doc_id)
    assert row["status"] == "failed"
    assert row["failure_reason"] == "processing_timeout"
    failed = await events(comps, "failed")
    assert len(failed) == 1
    assert failed[0]["documentId"] == doc_id
    assert failed[0]["reason"] == "processing_timeout"
    assert await worker.sweep_stuck() == 0  # final: left alone


async def test_complete_on_a_fresh_queued_document_does_nothing(
    client, comps, worker, token, sample
):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 202
    assert r.json()["status"] == "queued"
    assert comps.db.get_document(doc_id)["attempts"] == 1
    await run_worker(worker)  # exactly one job on the stream
    assert await worker.poll_scan(timeout=0.5) == 0


async def test_complete_on_a_stale_document_requeues_it(client, comps, worker, token, sample):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await lose_jobs(worker)
    comps.db.backdate_updated(doc_id, 300)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 202
    assert r.json()["status"] == "queued"
    assert comps.db.get_document(doc_id)["attempts"] == 2
    await run_worker(worker)
    assert comps.db.get_document(doc_id)["status"] == "done"


# ------------------------------------------------------------------------- logging
async def test_logs_never_contain_field_values_or_text(client, comps, worker, token, sample):
    from docscan.logs import JsonFormatter
    from docscan.logs import configure as configure_logging

    lines: list[str] = []

    class Capture(logging.Handler):
        def emit(self, record):
            lines.append(JsonFormatter().format(record))

    root = logging.getLogger()
    old_handlers, old_level = root.handlers[:], root.level
    configure_logging("DEBUG")  # the most verbose the service itself can be
    handler = Capture(level=logging.DEBUG)
    root.addHandler(handler)
    try:
        tok = token("alice")
        doc_id = await upload(client, tok, sample.pdf)
        await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
        await run_worker(worker)
        body = (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).json()
        assert body["status"] == "done"
        await client.get(f"/v1/documents/{doc_id}/pages/0.png", headers=auth(tok))
        await client.delete(f"/v1/documents/{doc_id}", headers=auth(tok))
    finally:
        root.handlers[:] = old_handlers
        root.setLevel(old_level)

    log_text = "\n".join(lines)
    assert "scanned" in log_text
    assert "request" in log_text
    secrets = [str(v) for v in sample.expected.values() if isinstance(v, str) and len(v) >= 6]
    assert any(len(s) == 10 and s.isdigit() for s in secrets) or any(
        s.startswith("BG") for s in secrets
    )
    for s in secrets:
        assert s not in log_text, "a field value leaked into the logs"
    assert "alice" in log_text  # the actor is logged


async def test_complete_queues_on_the_country_subject(client, comps, worker, token, sample):
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    info = await comps.bus.consumer_info(comps.settings.stream, worker.scan_durable)
    assert worker.scan_durable == f"{comps.settings.consumer_prefix}-scan-BG"
    assert info.config.filter_subject == comps.settings.scan_subject
    assert comps.settings.scan_subject.endswith("document.scan.requested.BG")
    assert await worker.scan_pending() == 1  # the metric KEDA scales on
    await run_worker(worker)
    for _ in range(20):  # the acknowledgement reaches the server a moment later
        if await worker.scan_pending() == 0:
            break
        # test-quality: allow-sleep polls real NATS for the ack, 20 tries
        await asyncio.sleep(0.1)
    assert await worker.scan_pending() == 0


async def test_replicas_of_a_country_share_its_jobs(client, comps, worker, token, sample):
    """Two workers on the same durable consumer (a queue group): each job goes to one of them."""
    second = Worker(comps.settings, comps.db, comps.storage, comps.bus, backoff_base=0.05)
    await second.setup()
    tok = token("alice")
    for _ in range(2):
        doc_id = await upload(client, tok, sample.pdf)
        await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    seen = await worker.poll_scan(timeout=1.0) + await second.poll_scan(timeout=1.0)
    seen += await worker.poll_scan(timeout=1.0) + await second.poll_scan(timeout=1.0)
    assert seen == 2
    assert await worker.scan_pending() == 0


async def test_a_job_on_the_old_subject_is_still_scanned_as_bg(
    client, comps, worker, token, sample
):
    """CY14, removal one release later: jobs queued before the upgrade have no country."""
    tok = token("alice")
    doc_id = await upload(client, tok, sample.pdf)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 202
    await run_worker(worker)  # drain the new-subject job first
    comps.db.transition(doc_id, "queued", template_set_version="old-version")
    await comps.bus.js.publish(
        comps.settings.legacy_scan_subject, json.dumps({"documentId": doc_id}).encode()
    )
    await run_worker(worker)
    assert comps.db.get_document(doc_id)["template_set_version"] == template_set_version()


async def test_a_worker_of_another_country_ignores_the_old_subject(comps, monkeypatch):
    monkeypatch.setenv("SCAN_COUNTRY", "DE")
    other = Worker(comps.settings, comps.db, comps.storage, comps.bus, backoff_base=0.05)
    await other.setup()
    assert other.scan_durable == f"{comps.settings.consumer_prefix}-scan-DE"
    assert other._legacy_sub is None
