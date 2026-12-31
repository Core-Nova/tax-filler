"""V49: the recognised text, page images and every kept extraction in "Download my data", against real
PostgreSQL, S3 and NATS: own documents only, sealed documents too, the limits, nothing of a firm."""

from __future__ import annotations

import itertools
import json
import logging
import uuid
from dataclasses import replace

import httpx
import pytest

from docscan.flags import FIRM_FILES, RECOGNIZED_TEXT, TAXPAYER_KEYS, FlagRule
from docscan.services.export import ExportService
from docscan.services.export_parts import Budget, ExportLimits

from .conftest import auth, upload
from .test_confidential_files import mark
from .test_firm_files import CONTACT, FIRM, _portal, member_headers, stored
from .test_flow import run_worker

PNG = b"\x89PNG\r\n\x1a\n a page"
LIMITS = ExportLimits(900, 60.0, 50_000_000)


class Account:
    """alice's documents: uploaded and scanned with the recognised text kept."""

    def __init__(self, client, comps, worker, token):
        self.client, self.comps, self.worker, self.token = client, comps, worker, token

    async def scan(self, pdf: bytes, sub: str = "alice") -> str:
        doc_id = await upload(self.client, self.token(sub), pdf)
        r = await self.client.post(
            f"/v1/documents/{doc_id}/complete", headers=auth(self.token(sub))
        )
        assert r.status_code == 202, r.text
        await run_worker(self.worker)
        return doc_id

    def keep_pages(self, doc_id: str) -> None:
        """What the worker keeps of a photo; the sample is a PDF with a text layer, which has none."""
        doc = self.comps.db.get_document(doc_id)
        for n in range(doc["page_count"]):
            self.comps.service.objects.write(doc, f"page/{n}", PNG, "image/png")

    async def export(self, sub: str = "alice") -> dict:
        r = await self.client.get("/v1/users/me/export", headers=auth(self.token(sub)))
        assert r.status_code == 200, r.text
        return r.json()

    def limited(self, limits: ExportLimits) -> dict:
        who = self.comps.verifier.verify(self.token("alice"))
        return ExportService(self.comps.db, self.comps.service.objects, limits).export(who)


@pytest.fixture
def account(client, comps, worker, token) -> Account:
    for flags in (comps.flags, worker.flags):
        flags.set_rule(RECOGNIZED_TEXT, FlagRule(everyone=True))
    return Account(client, comps, worker, token)


async def fetch(url: str) -> httpx.Response:
    async with httpx.AsyncClient() as raw:
        return await raw.get(url)


async def test_a_scanned_document_carries_its_text_pages_and_values(account, sample):
    doc_id = await account.scan(sample.pdf)
    assert (await account.export())["documents"][0]["pages"] == []  # they are in the original
    account.keep_pages(doc_id)
    account.keep_pages(await account.scan(sample.pdf, "bob"))
    body = await account.export()
    assert body["complete"] is True
    (doc,) = body["documents"]
    mine = auth(account.token("alice"))
    shown = (await account.client.get(f"/v1/documents/{doc_id}/text", headers=mine)).json()
    assert doc["recognisedText"] == shown
    assert shown["lines"]
    assert [p["page"] for p in doc["pages"]] == list(range(doc["pageCount"]))
    page = await fetch(doc["pages"][0]["imageUrl"])
    assert page.status_code == 200
    assert page.content == PNG
    assert "attachment" in page.headers["content-disposition"]
    assert doc["pages"][0]["downloadExpiresInSeconds"] == 900
    (values,) = doc["extractedValues"]
    assert (values["version"], values["current"]) == (1, True)
    assert values["docType"] == sample.doc_type
    assert values["fields"]
    assert all(set(f) == {"key", "value", "confidence", "page"} for f in values["fields"])
    assert doc["leftOut"] == []


async def test_text_kept_is_exported_whatever_the_flag_says_now(account, sample):
    await account.scan(sample.pdf)
    account.comps.flags.set_rule(RECOGNIZED_TEXT, FlagRule(everyone=False))
    assert (await account.export())["documents"][0]["recognisedText"]["lines"]


async def test_earlier_extractions_are_kept_in_the_file(account, sample):
    doc_id = await account.scan(sample.pdf)
    with account.comps.db.pool.connection() as c:
        c.execute(
            "insert into extraction_version (document_id, version, template_set_version, "
            "result_json, scanned_at) select document_id, 1, 'older', %s, created_at "
            "from extraction where document_id = %s",
            (
                json.dumps({"doc_type": "older_type", "fields": [{"key": "k", "value": "v"}]}),
                doc_id,
            ),
        )
    values = (await account.export())["documents"][0]["extractedValues"]
    assert [(v["version"], v["current"], v["docType"]) for v in values] == [
        (1, False, "older_type"),
        (2, True, sample.doc_type),
    ]
    assert values[0]["fields"] == [{"key": "k", "value": "v", "confidence": None, "page": None}]


async def test_a_sealed_document_is_opened_for_its_owner(account, sample):
    for flags in (account.comps.flags, account.worker.flags):
        flags.set_rule(TAXPAYER_KEYS, FlagRule(everyone=True))
    doc_id = await account.scan(sample.pdf)
    row = account.comps.db.get_document(doc_id)
    assert row["object_key_id"] is not None
    account.keep_pages(doc_id)
    (doc,) = (await account.export())["documents"]
    assert doc["recognisedText"]["lines"]
    image = await fetch(doc["pages"][0]["imageUrl"])
    assert image.content == PNG  # the plain copy, not the sealed object
    stored_page = account.comps.storage.get(account.comps.storage.page_key(row["storage_key"], 0))
    assert not stored_page.startswith(b"\x89PNG")


async def test_a_very_large_account_names_what_was_left_out(account, sample):
    first = await account.scan(sample.pdf)
    second = await account.scan(sample.pdf)
    account.keep_pages(first)
    whole = account.limited(LIMITS)
    assert whole["complete"] is True
    text = account.comps.storage.get(
        account.comps.storage.text_key(account.comps.db.get_document(first)["storage_key"])
    )
    small = account.limited(replace(LIMITS, parts_max_bytes=len(text) + 10))
    assert small["complete"] is False
    assert [d["documentId"] for d in small["documents"]] == [first, second]
    one, two = small["documents"]
    assert one["recognisedText"]["lines"]
    assert one["leftOut"] == ["pages", "extractedValues"]
    assert (one["pages"], one["extractedValues"]) == ([], [])
    assert "recognisedText" in two["leftOut"]
    assert two["recognisedText"] is None
    assert all(d["downloadUrl"] for d in small["documents"])  # originals always


async def test_when_the_time_is_up_the_rest_is_named(account, sample):
    await account.scan(sample.pdf)
    ticks = itertools.count(step=100)
    late = account.limited(replace(LIMITS, clock=lambda: float(next(ticks))))
    (doc,) = late["documents"]
    assert doc["leftOut"] == ["recognisedText", "pages", "extractedValues"]
    assert doc["downloadUrl"]


def test_a_part_too_big_does_not_use_up_the_size():
    budget = Budget(replace(LIMITS, parts_max_bytes=10))
    assert not budget.take(11)
    assert budget.take(10)
    assert not budget.open


async def test_nothing_of_a_firm_appears_or_is_hinted_at(account, comps, client, token, sample):
    """The person is also a portal contact: their own upload there, then marked confidential."""
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    _portal(comps, ["upload"])
    contact = auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))
    await account.scan(sample.pdf, CONTACT)
    before = await account.export(CONTACT)
    name = f"{uuid.uuid4()}.pdf"
    file = await stored(client, contact, sample.pdf, name=name)
    assert (
        await mark(client, member_headers(token), file["id"], "aml_evidence")
    ).status_code == 200
    after = await account.export(CONTACT)
    said = json.dumps(after)
    assert not [w for w in (file["id"], name, FIRM, "confidential", "aml") if w in said]
    assert _shape(after) == _shape(before)


def _shape(body: dict) -> list:
    return [
        body["complete"],
        [(d["documentId"], sorted(d), d["leftOut"]) for d in body["documents"]],
    ]


async def test_a_delegate_gets_none_of_it_and_the_log_only_counts(
    account, client, token, sample, caplog
):
    await account.scan(sample.pdf)
    delegated = auth(token("alice", act={"sub": "accountant-1"}))
    refused = await client.get("/v1/users/me/export", headers=delegated)
    assert refused.status_code == 403
    assert "recognisedText" not in refused.text
    with caplog.at_level(logging.INFO, logger="docscan.export"):
        await account.export()
    (line,) = [r for r in caplog.records if r.name == "docscan.export"]
    assert line.ctx == {"documents": 1, "short": 0}
