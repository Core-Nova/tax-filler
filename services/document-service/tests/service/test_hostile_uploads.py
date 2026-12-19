"""K24 through the real flow (API, storage, queue, worker): a hostile upload never leaves a
document in a non-final status. Files the upload check refuses are ``rejected`` at ``complete``
with a contract code and their bytes are deleted; files it accepts but the scan cannot read are
``failed``; the rest end in a scan status."""

from __future__ import annotations

import io
import json
import os
import zipfile

import pytest

from docscan.clients.malware import ClamdScanner, MalwareGate, MalwareScanUnavailable, Verdict
from docscan.flags import MALWARE_SCAN, FlagRule
from docscan.repositories.db import FINAL_STATUSES

from .. import fuzz_corpus as fc
from ..conftest import FIXTURES
from ..test_malware import eicar
from .conftest import auth, upload
from .test_flow import events, run_worker


def _zip() -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("inner.txt", "synthetic")
    return buf.getvalue()


ZIP = _zip()
PDF = (FIXTURES / "sb_45_1.label_value.00.pdf").read_bytes()
PNG_BOMB = fc.bilevel_png(16000, 16000)
JS_PDF = fc.pdf_from_objects(
    [
        b"<< /Type /Catalog /Pages 2 0 R /OpenAction 4 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 595 842] >>",
        b"<< /Type /Page /Parent 2 0 R >>",
        b"<< /S /JavaScript /JS (app.alert(1)) >>",
    ]
)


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
        (PDF + fc.fixture_bytes("sb_45_1.label_value.00.perspective.jpg"), None, "polyglot_file"),
        (PDF + ZIP, "application/pdf", "polyglot_file"),
        (JS_PDF, "application/pdf", "active_content"),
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
        "pdf-then-jpeg",
        "pdf-plus-zip",
        "pdf-with-javascript",
    ],
)
async def test_refused_at_complete_with_a_code_and_a_final_status(client, comps, token, case):
    data, ctype, code = case
    tok = token("alice")
    doc_id = await upload(client, tok, data, content_type=ctype or "application/pdf")
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 422
    assert r.json()["code"] == code
    row = comps.db.get_document(doc_id)
    assert row["status"] == "rejected"
    assert row["status"] in FINAL_STATUSES
    assert not comps.storage.exists(row["storage_key"])


@pytest.mark.parametrize(
    "data",
    [PDF + b"% note\n", PDF + b"\x00" * 5000],
    ids=["pdf-with-a-short-trailer", "pdf-with-trailing-zeros"],
)
async def test_accepted_polyglots_still_reach_a_final_status(client, comps, worker, token, data):
    tok = token("alice")
    doc_id = await upload(client, tok, data)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code in (200, 202)
    await run_worker(worker)
    assert comps.db.get_document(doc_id)["status"] in FINAL_STATUSES


# The malware scan (P08)
class FindsEicar:
    """Stands in for clamd: finds the EICAR string, or has no verdict while ``down``."""

    def __init__(self) -> None:
        self.down = False
        self.calls = 0

    def scan(self, data: bytes) -> Verdict:
        self.calls += 1
        if self.down:
            raise MalwareScanUnavailable("clamd down")
        return Verdict("Win.Test.EICAR_HDB-1") if eicar() in data else Verdict()


@pytest.fixture
def scanner(comps) -> FindsEicar:
    fake = FindsEicar()
    comps.flags.set_rule(MALWARE_SCAN, FlagRule(everyone=True))
    comps.service.uploads.malware = MalwareGate(comps.flags, fake)
    return fake


async def test_eicar_is_rejected_deleted_and_announced_without_content(
    client, comps, token, scanner
):
    tok = token("alice")
    doc_id = await upload(client, tok, PDF[:-6] + b"% " + eicar() + b"\n%%EOF\n")
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 422
    assert r.json()["code"] == "malware_detected"
    row = comps.db.get_document(doc_id)
    assert row["status"] == "rejected"
    assert row["failure_reason"] == "malware_detected"
    assert not comps.storage.exists(row["storage_key"])
    failed = await events(comps, "failed")
    assert [e["reason"] for e in failed] == ["malware_detected"]
    assert failed[0]["status"] == "rejected"
    assert failed[0]["documentId"] == doc_id
    assert "EICAR" not in json.dumps(failed), "no content, no signature in the event"
    again = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert again.status_code == 422
    assert again.json()["code"] == "malware_detected"


async def test_clamd_down_fails_closed_and_the_upload_waits(client, comps, token, scanner):
    tok = token("alice")
    doc_id = await upload(client, tok, PDF)
    scanner.down = True
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 503
    assert r.json()["code"] == "malware_scan_unavailable"
    row = comps.db.get_document(doc_id)
    assert row["status"] == "awaiting_upload"
    assert comps.storage.exists(row["storage_key"])
    scanner.down = False
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 202
    assert r.json()["status"] == "queued"
    assert scanner.calls == 2


async def test_with_the_flag_off_nothing_is_scanned(client, comps, token, scanner):
    comps.flags.set_rule(MALWARE_SCAN, None)
    scanner.down = True
    tok = token("alice")
    doc_id = await upload(client, tok, PDF)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 202
    assert scanner.calls == 0


@pytest.mark.skipif(not os.environ.get("CLAMD_TEST_ADDRESS"), reason="no real clamd configured")
async def test_a_real_clamd_rejects_eicar_through_the_api(client, comps, token):
    host, _, port = os.environ["CLAMD_TEST_ADDRESS"].rpartition(":")
    comps.flags.set_rule(MALWARE_SCAN, FlagRule(everyone=True))
    comps.service.uploads.malware = MalwareGate(comps.flags, ClamdScanner(host, int(port)))
    tok = token("alice")
    bad = await upload(client, tok, eicar(), content_type="application/pdf")
    r = await client.post(f"/v1/documents/{bad}/complete", headers=auth(tok))
    assert r.status_code == 422
    assert r.json()["code"] == "malware_detected"
    good = await upload(client, tok, PDF)
    r = await client.post(f"/v1/documents/{good}/complete", headers=auth(tok))
    assert r.status_code == 202
