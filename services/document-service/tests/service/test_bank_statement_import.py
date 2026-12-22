"""AF41 against real PostgreSQL, S3 and NATS: a camt.053 or MT940 file uploaded as a firm file of
kind bank_statements is parsed and reconciled at complete, kept, served by GET
/v1/files/{id}/statement and announced with ids only; hostile or unbalanced files are rejected.
Behind the flag firm.bank_import. Every file is generated from made-up data."""

from __future__ import annotations

import functools
import json
import uuid
from decimal import Decimal

import pytest

from docscan.flags import FIRM_BANK_IMPORT, FIRM_FILES, FlagRule

from .. import bankstatement_samples as samples
from .conftest import auth
from .test_firm_files import (
    CONTACT,
    FIRM,
    OTHER_FIRM,
    READER,
    _portal,
    create,
    member_headers,
    put_bytes,
)
from .test_firm_sorting import events

XML = "application/xml"
TEXT = "text/plain"


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_BANK_IMPORT, FlagRule(everyone=True))
    return comps


def statement_file() -> tuple[bytes, Decimal, list]:
    opening, rows = samples.lines(3, count=4)
    return samples.camt053(opening, rows), opening, rows


async def upload(client, headers, data: bytes, **over):
    over = {"name": "statement.xml", "contentType": XML, "period": None, **over}
    r = await create(client, headers, data, **over)
    if r.status_code != 201:
        return r, None
    await put_bytes(r.json(), data)
    return r, await client.post(f"/v1/files/{r.json()['id']}/complete", headers=headers)


async def test_a_camt053_file_is_imported_and_served(client, on, member):
    data, opening, rows = statement_file()
    _, done = await upload(client, member(), data)
    assert done.status_code == 200, done.text
    record = done.json()
    assert record["status"]["key"] == "received"
    assert record["data"]["kind"] == "bank_statements"
    assert record["data"]["period"] == "2026-11"
    assert "pageCount" not in record["data"]

    got = await client.get(f"/v1/files/{record['id']}/statement", headers=member())
    assert got.status_code == 200
    assert got.headers["cache-control"] == "private, no-store"
    body = got.json()
    assert body["fileId"] == record["id"]
    assert body["format"] == "camt.053"
    [st] = body["statements"]
    assert st["openingBalance"] == str(opening)
    assert st["closingBalance"] == str(samples.closing_of(opening, rows))
    assert [Decimal(t["amount"]) for t in st["transactions"]] == [r.amount for r in rows]
    assert st["iban"] == samples.accounts()[0]
    assert st["currency"] == "EUR"
    content = await client.get(f"/v1/files/{record['id']}/content", headers=member())
    assert content.content == data


async def test_an_mt940_file_is_imported_too(client, on, member):
    opening, rows = samples.lines(5, count=3)
    data = samples.mt940(opening, rows)
    _, done = await upload(client, member(), data, name="statement.sta", contentType=TEXT)
    assert done.status_code == 200, done.text
    body = (await client.get(f"/v1/files/{done.json()['id']}/statement", headers=member())).json()
    assert body["format"] == "mt940"
    assert [Decimal(t["amount"]) for t in body["statements"][0]["transactions"]] == [
        r.amount for r in rows
    ]


async def test_a_camt052_report_then_the_camt053_of_the_day_share_entry_keys(client, on, member):
    opening, rows = samples.lines(3, count=4)
    pending = [samples.Line(rows[-1].day, Decimal("12.34"), ref="PEND0001")]
    report = samples.camt052(opening, rows, pending=pending)
    _, first = await upload(client, member(), report, name="intraday.xml")
    assert first.status_code == 200, first.text
    _, second = await upload(client, member(), samples.camt053(opening, rows))
    assert second.status_code == 200, second.text
    one = (await client.get(f"/v1/files/{first.json()['id']}/statement", headers=member())).json()
    two = (await client.get(f"/v1/files/{second.json()['id']}/statement", headers=member())).json()
    assert one["format"] == "camt.052"
    assert one["skippedPending"] == 1
    assert "skippedPending" not in two
    keys = [t["entryKey"] for t in one["statements"][0]["transactions"]]
    assert len(keys) == len(rows)  # the pending entry was never imported
    assert keys == [t["entryKey"] for t in two["statements"][0]["transactions"]]
    assert "PEND0001" not in json.dumps(one)
    # only the end-of-day statement is announced, so a consumer never counts the day twice
    announced = await events(on, "statement_imported")
    assert [e["format"] for e in announced] == ["camt.053"]


async def test_an_event_with_ids_only_announces_the_import(client, on, member):
    data, _, rows = statement_file()
    _, done = await upload(client, member(), data)
    [event] = await events(on, "statement_imported")
    assert event["documentId"] == done.json()["id"]
    assert event["firmId"] == FIRM
    assert event["format"] == "camt.053"
    assert event["transactionCount"] == len(rows)
    text = json.dumps(event)
    assert samples.accounts()[0] not in text
    assert rows[0].name not in text
    assert set(event) == {
        "eventId", "occurredAt", "firmId", "documentId", "clientId", "actorId",
        "format", "statementCount", "transactionCount", "schemaVersion",
    }  # fmt: skip


async def test_a_statement_that_does_not_add_up_is_rejected_with_the_reason(client, on, member):
    opening, rows = samples.lines(3, count=4)
    data = samples.camt053(opening, rows, closing=opening + Decimal("0.01"))
    created, done = await upload(client, member(), data)
    assert done.status_code == 422
    assert done.json()["code"] == "statement_balance_mismatch"
    file_id = created.json()["id"]
    record = (await client.get(f"/v1/files/{file_id}", headers=member())).json()
    assert record["status"]["key"] == "rejected"
    assert record["data"]["failureReason"] == "statement_balance_mismatch"
    assert (await client.get(f"/v1/files/{file_id}/statement", headers=member())).status_code == 404
    assert (await client.get(f"/v1/files/{file_id}/content", headers=member())).status_code == 404
    [event] = await events(on, "statement_refused")
    assert event["reason"] == "statement_balance_mismatch"
    assert event["documentId"] == file_id
    assert not await events(on, "statement_imported")


HOSTILE = [
    ("billion_laughs", samples.camt053(Decimal(0), [], prolog='<!DOCTYPE d [<!ENTITY a "aaaa">]>')),
    (
        "xxe",
        b'<?xml version="1.0"?><!DOCTYPE d [<!ENTITY x SYSTEM "file:///etc/passwd">]>'
        + f'<Document xmlns="{samples.NS}"><BkToCstmrStmt>&x;</BkToCstmrStmt></Document>'.encode(),
    ),
]


@pytest.mark.parametrize("data", [h[1] for h in HOSTILE], ids=[h[0] for h in HOSTILE])
async def test_hostile_xml_is_rejected_and_nothing_is_kept(client, on, member, data):
    created, done = await upload(client, member(), data)
    assert done.status_code == 422
    assert done.json()["code"] == "statement_forbidden_xml"
    file_id = created.json()["id"]
    with on.db.pool.connection() as c:
        n = c.execute("select count(*) n from bank_statement").fetchone()["n"]
    assert n == 0
    assert (await client.get(f"/v1/files/{file_id}/statement", headers=member())).status_code == 404


async def test_not_a_statement_is_rejected(client, on, member):
    _, done = await upload(client, member(), b"hello, this is not a statement")
    assert done.status_code == 422
    assert done.json()["code"] == "statement_unsupported_format"
    _, done = await upload(client, member(), b"<Document/>")
    assert done.status_code == 422
    assert done.json()["code"] == "statement_unsupported_format"


async def test_only_the_bank_statements_folder_takes_statement_files(client, on, member):
    data, _, _ = statement_file()
    for kind in ("payroll", "other", None):
        r = await create(client, member(), data, kind=kind, name="statement.xml", contentType=XML)
        assert r.status_code == 422
        assert r.json()["code"] == "unsupported_content_type"
    r = await create(client, member(), data, name="statement.exe", contentType=XML)
    assert r.status_code == 422
    assert r.json()["code"] == "unsupported_content_type"
    r = await create(client, member(), data, name="x.xml", contentType="text/html")
    assert r.status_code == 422
    assert r.json()["code"] == "unsupported_content_type"
    big = await client.post(
        "/v1/files",
        json={
            "clientId": str(uuid.UUID(int=11)),
            "year": 2026,
            "kind": "bank_statements",
            "name": "s.xml",
            "contentType": XML,
            "size": 6 * 1024 * 1024,
        },
        headers={**member(), "Idempotency-Key": str(uuid.uuid4())},
    )
    assert big.status_code == 413
    assert big.json()["code"] == "file_too_large"


async def test_the_flag_gates_upload_and_route(client, comps, member):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    data, _, _ = statement_file()
    r = await create(client, member(), data, name="statement.xml", contentType=XML)
    assert r.status_code == 422
    assert r.json()["code"] == "unsupported_content_type"
    r = await client.get(f"/v1/files/{uuid.uuid4()}/statement", headers=member())
    assert r.status_code == 404
    # a file made while the flag was on is rejected at complete if the flag went off meanwhile
    comps.flags.set_rule(FIRM_BANK_IMPORT, FlagRule(everyone=True))
    created, _ = await _create_only(client, member(), data)
    comps.flags.set_rule(FIRM_BANK_IMPORT, None)
    done = await client.post(f"/v1/files/{created.json()['id']}/complete", headers=member())
    assert done.status_code == 422
    assert done.json()["code"] == "unsupported_content_type"


async def _create_only(client, headers, data):
    r = await create(client, headers, data, name="statement.xml", contentType=XML, period=None)
    assert r.status_code == 201, r.text
    await put_bytes(r.json(), data)
    return r, None


async def test_access_follows_the_file_and_a_pdf_has_no_statement(
    client, on, member, token, sample
):
    data, _, _ = statement_file()
    _, done = await upload(client, member(), data, shared=True)
    url = f"/v1/files/{done.json()['id']}/statement"
    assert (await client.get(url, headers=member())).status_code == 200
    _portal(on, ["upload"])
    contact = auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))
    assert (await client.get(url, headers=contact)).status_code == 404  # never for a contact
    other = member_headers(token, firm=OTHER_FIRM)
    assert (await client.get(url, headers=other)).status_code == 404  # another firm
    solo = auth(token(CONTACT, ws=FIRM, scope=None))
    assert (await client.get(url, headers=solo)).status_code == 404
    assert (await client.get(url)).status_code == 401
    pdf = await create(client, member(), sample.pdf)
    await put_bytes(pdf.json(), sample.pdf)
    pdf_done = await client.post(f"/v1/files/{pdf.json()['id']}/complete", headers=member())
    assert pdf_done.status_code == 200
    r = await client.get(f"/v1/files/{pdf.json()['id']}/statement", headers=member())
    assert r.status_code == 404


async def test_a_read_only_member_reads_it_and_a_bound_firm_is_needed_for_the_rows(
    client, on, member
):
    data, _, _ = statement_file()
    _, done = await upload(client, member(), data)
    reader = member(READER, "read-only")
    r = await client.get(f"/v1/files/{done.json()['id']}/statement", headers=reader)
    assert r.status_code == 200
    with on.db.pool.connection() as c:  # no firm bound: forced row-level security shows no row
        assert c.execute("select count(*) n from bank_statement").fetchone()["n"] == 0
