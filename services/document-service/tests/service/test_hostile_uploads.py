"""K24 through the real flow (API, storage, queue, worker): a hostile upload never leaves a
document in a non-final status. Files the upload check refuses are ``rejected`` at ``complete``
with a contract code and their bytes are deleted; files it accepts but the scan cannot read are
``failed``; the rest end in a scan status."""

from __future__ import annotations

import pytest

from docscan.api.db import FINAL_STATUSES

from .. import fuzz_corpus as fc
from ..conftest import FIXTURES
from .conftest import auth, upload
from .test_flow import run_worker

PDF = (FIXTURES / "sb_45_1.label_value.00.pdf").read_bytes()
PNG_BOMB = fc.bilevel_png(16000, 16000)


@pytest.mark.parametrize(
    "case",
    [
        (PNG_BOMB, "image/png", "unreadable_file"),
        (fc.bilevel_png(60000, 60000, rows_written=10), "image/png", "unreadable_file"),
        (fc.flate_bomb_pdf(64), "application/pdf", "unreadable_file"),
        (fc.blank_pdf(31), "application/pdf", "too_many_pages"),
        (fc.blank_pdf(0), "application/pdf", "unreadable_file"),
        (PDF[: len(PDF) // 2], "application/pdf", "unreadable_file"),
        (b"PK\x03\x04" + b"\x00" * 100, "application/pdf", "unsupported_file_type"),
        (b"%PDF-" + fc.bilevel_png(10, 10), "application/pdf", "unreadable_file"),
        (PDF, "image/png", "unsupported_file_type"),
    ],
    ids=[
        "pixel-bomb",
        "pixel-bomb-header-only",
        "flate-bomb",
        "31-pages",
        "no-pages",
        "truncated-pdf",
        "zip-as-pdf",
        "png-body-with-pdf-magic",
        "pdf-declared-png",
    ],
)
async def test_refused_at_complete_with_a_code_and_a_final_status(client, comps, token, case):
    data, ctype, code = case
    tok = token("alice")
    doc_id = await upload(client, tok, data, content_type=ctype)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 422 and r.json()["code"] == code
    row = comps.db.get_document(doc_id)
    assert row["status"] == "rejected" and row["status"] in FINAL_STATUSES
    assert not comps.storage.exists(row["storage_key"])


@pytest.mark.parametrize(
    "data",
    [PDF + fc.fixture_bytes("sb_45_1.label_value.00.perspective.jpg"), PDF + b"\x00" * 5000],
    ids=["pdf-then-jpeg", "pdf-with-trailing-zeros"],
)
async def test_accepted_polyglots_still_reach_a_final_status(client, comps, worker, token, data):
    tok = token("alice")
    doc_id = await upload(client, tok, data)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code in (200, 202)
    await run_worker(worker)
    assert comps.db.get_document(doc_id)["status"] in FINAL_STATUSES
