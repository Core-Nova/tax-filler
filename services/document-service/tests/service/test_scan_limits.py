"""K24 through the real flow: a file that hangs or kills the scan child ends ``rejected`` with the
contract's ``unreadable_file``, its object is gone, the job is not retried, and the next document
(same worker, same queue) is scanned normally. Closing the worker leaves no child behind."""

from __future__ import annotations

import dataclasses

import pytest
from nats.aio.msg import Msg

from docscan.events.worker import Worker
from docscan.pipeline.sandbox import ScanSandbox
from docscan.repositories.db import FINAL_STATUSES

from ..conftest import FIXTURES
from ..test_sandbox import pid_alive, wait_dead
from .conftest import auth, upload
from .test_flow import events, run_worker

PDF = (FIXTURES / "sb_45_1.label_value.00.pdf").read_bytes()
TARGET = "tests.sandbox_targets:scan_or_misbehave"


BEATS: list[int] = []
_IN_PROGRESS = Msg.in_progress


async def counting_in_progress(self) -> None:
    BEATS.append(1)
    await _IN_PROGRESS(self)


async def run_until_final(worker, comps, *doc_ids) -> None:
    """Poll the queue (a stopped scan comes back after its back-off) until all are final."""
    for _ in range(60):
        await worker.poll_scan(timeout=0.3)
        if all(comps.db.get_document(d)["status"] in FINAL_STATUSES for d in doc_ids):
            return
    raise AssertionError("documents did not reach a final status")


@pytest.fixture
async def limited(comps):
    box = ScanSandbox(timeout=3, memory_limit_mb=2048, target=TARGET)
    w = Worker(comps.settings, comps.db, comps.storage, comps.bus, backoff_base=0.05, sandbox=box)
    await w.setup()
    yield w
    await w.close()


@pytest.mark.parametrize("marker", [b"% hang-now", b"% crash-now"], ids=["hang", "crash"])
async def test_a_file_that_stops_the_scan_is_rejected_once_and_the_next_document_works(
    client, comps, limited, token, marker
):
    tok = token("alice")
    bad = await upload(client, tok, PDF + b"\n" + marker + b"\n")
    good = await upload(client, tok, PDF)
    for doc_id in (bad, good):
        r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
        assert r.status_code == 202
    await run_until_final(limited, comps, bad, good)

    row = comps.db.get_document(bad)
    assert row["status"] == "rejected"
    assert row["failure_reason"] == "unreadable_file"
    assert not comps.storage.exists(row["storage_key"])
    body = (await client.get(f"/v1/documents/{bad}", headers=auth(tok))).json()
    assert body["status"] == "rejected"
    assert comps.db.get_document(good)["status"] == "done"

    failed = [e for e in await events(comps, "failed") if e["documentId"] == bad]
    assert len(failed) == 1
    assert failed[0]["status"] == "rejected"
    assert failed[0]["reason"] == "unreadable"
    # it was tried a second time, then rejected; nothing is waiting any more
    assert await limited.poll_scan(timeout=0.5) == 0
    assert await limited.process(bad) == "skipped"


async def test_closing_the_worker_leaves_no_scan_child(comps, limited):
    limited.sandbox.start()
    pid = limited.sandbox.pid
    assert pid_alive(pid)
    await limited.close()
    assert wait_dead(pid)


async def test_a_crash_that_does_not_repeat_is_not_the_files_fault(
    client, comps, limited, token, tmp_path
):
    tok = token("alice")
    doc_id = await upload(client, tok, PDF + f"\n% crash-once:{tmp_path / 'once'}\n".encode())
    await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    await run_worker(limited)
    assert comps.db.get_document(doc_id)["status"] == "reading", "first delivery: stopped, retried"
    await run_until_final(limited, comps, doc_id)

    row = comps.db.get_document(doc_id)
    assert row["status"] == "done"
    assert row["failure_reason"] is None
    assert comps.storage.exists(row["storage_key"]), "the person's file is kept"
    assert [e for e in await events(comps, "failed") if e["documentId"] == doc_id] == []


async def test_the_job_is_kept_alive_while_a_slow_scan_runs(client, comps, token, monkeypatch):
    BEATS.clear()
    touches: list[str] = []
    monkeypatch.setattr(Msg, "in_progress", counting_in_progress)
    monkeypatch.setattr(comps.db, "touch", touches.append)
    settings = dataclasses.replace(comps.settings, scan_heartbeat_seconds=0.2)
    box = ScanSandbox(timeout=30, memory_limit_mb=2048, target=TARGET)
    w = Worker(settings, comps.db, comps.storage, comps.bus, backoff_base=0.05, sandbox=box)
    await w.setup()
    try:
        tok = token("alice")
        doc_id = await upload(client, tok, PDF + b"\n% slow-now\n")
        await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
        await run_until_final(w, comps, doc_id)
    finally:
        await w.close()
    assert comps.db.get_document(doc_id)["status"] == "done"
    assert len(BEATS) >= 2
    assert len(touches) >= 2
