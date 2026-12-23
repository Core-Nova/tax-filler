"""K19 broker CSV import against real PostgreSQL, S3 and NATS, behind ``documents.broker_csv``: one
``broker_statement`` document per row, final at once, each announced with ``document.extracted``
(``source: import``); the same file again makes nothing new. Every instrument and amount is made up."""

from __future__ import annotations

import pytest

from docscan.flags import BROKER_CSV, FlagRule
from docscan.pipeline.brokercsv import REQUIRED

from .conftest import auth
from .test_flow import events

URL = "/v1/imports/broker-csv?caseId=case-1&taxYear=2025"
CSV = {"Content-Type": "text/csv"}
FILE = (
    b"trade_date,instrument,asset_kind,currency,proceeds,cost,regulated_market\r\n"
    b"2025-03-04,Example Fund A,shares,EUR,1200.50,1000.00,no\r\n"
    b"2025-07-09,Example Coin,crypto,EUR,300,450.25,\r\n"
)


@pytest.fixture
def on(comps):
    comps.flags.set_rule(BROKER_CSV, FlagRule(everyone=True))
    return comps


def headers(tok: str) -> dict[str, str]:
    return {**auth(tok), **CSV}


async def test_flag_off_is_404_before_the_body_is_read(client, token):
    r = await client.post(URL, content=FILE, headers=headers(token("alice")))
    assert r.status_code == 404
    assert r.json()["code"] == "not_found"


async def test_each_row_becomes_a_final_document_with_its_event(client, comps, on, token):
    tok = token("alice")
    r = await client.post(URL, content=FILE, headers=headers(tok))
    assert r.status_code == 201, r.text
    body = r.json()
    assert r.headers["cache-control"] == "private, no-store"
    assert (body["count"], body["created"], body["docType"]) == (2, 2, "broker_statement")
    assert [d["row"] for d in body["documents"]] == [2, 3]

    first = body["documents"][0]["documentId"]
    doc = (await client.get(f"/v1/documents/{first}", headers=auth(tok))).json()
    assert (doc["status"], doc["docType"], doc["pageCount"]) == ("done", "broker_statement", 0)
    values = {f["key"]: f["value"] for f in doc["fields"]}
    assert values["proceeds"] == "1200.50"
    assert values["regulated_market"] == "false"
    assert values["tax_year"] == "2025"
    page = await client.get(f"/v1/documents/{first}/pages/0.png", headers=auth(tok))
    assert page.status_code == 404

    sent = await events(comps, "extracted", want=2)
    assert sorted(e["documentId"] for e in sent) == sorted(
        d["documentId"] for d in body["documents"]
    )
    assert all(e["source"] == "import" and e["docType"] == "broker_statement" for e in sent)
    assert all(e["ownerId"] == "alice" and e["taxYear"] == 2025 for e in sent)


async def test_the_same_file_again_makes_nothing_new(client, comps, on, token):
    tok = token("alice")
    first = (await client.post(URL, content=FILE, headers=headers(tok))).json()
    again = await client.post(URL, content=FILE, headers=headers(tok))
    assert again.status_code == 201
    assert again.json()["created"] == 0
    assert again.json()["documents"] == first["documents"]
    listed = (await client.get("/v1/documents?caseId=case-1", headers=auth(tok))).json()
    assert len(listed["documents"]) == 2
    # the events go out again with the same de-duplication ids: subscribers see each once
    assert len(await events(comps, "extracted", want=4, timeout=1.0)) == 2


async def test_another_case_gets_its_own_documents(client, on, token):
    tok = token("alice")
    first = (await client.post(URL, content=FILE, headers=headers(tok))).json()
    other = await client.post(
        "/v1/imports/broker-csv?caseId=case-2&taxYear=2025", content=FILE, headers=headers(tok)
    )
    assert other.json()["created"] == 2
    assert other.json()["documents"] != first["documents"]


async def test_a_refused_file_names_row_column_and_code_only(client, on, token):
    bad = FILE.replace(b"1200.50", b"1 200.50")
    r = await client.post(URL, content=bad, headers=headers(token("alice")))
    assert r.status_code == 422
    problem = r.json()
    assert problem["code"] == "broker_csv_invalid"
    assert problem["issues"] == [{"row": 2, "column": "proceeds", "code": "invalid_amount"}]
    assert "1 200" not in r.text


async def test_wrong_type_and_too_large(client, on, token):
    tok = token("alice")
    r = await client.post(URL, content=FILE, headers={**auth(tok), "Content-Type": "text/plain"})
    assert r.status_code == 415
    big = b"x" * (2 * 1024 * 1024 + 1)
    r = await client.post(URL, content=big, headers=headers(tok))
    assert r.status_code == 413


async def test_delegate_needs_write_scope_and_year(client, on, token):
    reader = token("alice", act={"sub": "acc"}, scope="documents:read", tax_years=[2025])
    r = await client.post(URL, content=FILE, headers=headers(reader))
    assert (r.status_code, r.json()["code"]) == (403, "permission_missing")
    other_year = token("alice", act={"sub": "acc"}, scope="documents:write", tax_years=[2024])
    r = await client.post(URL, content=FILE, headers=headers(other_year))
    assert (r.status_code, r.json()["code"]) == (403, "grant_year_mismatch")
    writer = token("alice", act={"sub": "acc"}, scope="documents:write", tax_years=[2025])
    assert (await client.post(URL, content=FILE, headers=headers(writer))).status_code == 201


async def test_no_token_is_401(client, on):
    assert (await client.post(URL, content=FILE, headers=CSV)).status_code == 401


async def test_template_is_the_header_only(client):
    r = await client.get("/v1/imports/broker-csv/template")
    assert r.status_code == 200
    assert r.headers["content-type"].startswith("text/csv")
    assert "attachment" in r.headers["content-disposition"]
    lines = r.text.splitlines()
    assert len(lines) == 1
    assert lines[0].split(",")[: len(REQUIRED)] == list(REQUIRED)


async def test_export_lists_an_imported_document_without_a_link(client, on, token):
    tok = token("alice")
    await client.post(URL, content=FILE, headers=headers(tok))
    exported = (await client.get("/v1/users/me/export", headers=auth(tok))).json()["documents"]
    assert len(exported) == 2
    assert all(d["downloadUrl"] is None for d in exported)


async def test_delete_removes_an_imported_document(client, on, token):
    tok = token("alice")
    first = (await client.post(URL, content=FILE, headers=headers(tok))).json()
    doc_id = first["documents"][0]["documentId"]
    assert (await client.delete(f"/v1/documents/{doc_id}", headers=auth(tok))).status_code == 204
    assert (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).status_code == 404
