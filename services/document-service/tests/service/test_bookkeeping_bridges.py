"""AF41 phase 2 against real PostgreSQL, S3 and NATS: the CSV export of an imported bank statement,
a client's documents index as CSV and the SAF-T readiness check, behind ``firm.bookkeeping_bridges``.
Members only, every decision recorded with the client. Every file and figure is made up."""

from __future__ import annotations

import csv
import functools
import io
import json
import logging
import uuid
from decimal import Decimal

import pytest

from docscan.firm.config import build_access_follower
from docscan.flags import FIRM_BANK_IMPORT, FIRM_BOOKKEEPING_BRIDGES, FIRM_FILES, FlagRule

from .. import bankstatement_samples as samples
from .conftest import auth
from .test_bank_statement_import import statement_file, upload
from .test_firm_files import (
    CLIENT,
    CONTACT,
    FIRM,
    OTHER_FIRM,
    PARTNER,
    SECRET_CLIENT,
    _portal,
    member_headers,
    stored,
)

READINESS = "/v1/bookkeeping/saft-readiness"
INDEX = "/v1/bookkeeping/files-index"


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def on(comps):
    for flag in (FIRM_FILES, FIRM_BANK_IMPORT, FIRM_BOOKKEEPING_BRIDGES):
        comps.flags.set_rule(flag, FlagRule(everyone=True))
    return comps


@pytest.fixture
def contact(token):
    return auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))


async def _records(comps) -> list[dict]:
    info = await comps.bus.js.stream_info(comps.settings.audit_stream)
    return [
        json.loads((await comps.bus.js.get_msg(comps.settings.audit_stream, seq)).data)
        for seq in range(info.state.first_seq, info.state.last_seq + 1)
    ]


def _rows(text: str, delimiter: str = ",") -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(text, newline=""), delimiter=delimiter))


def _restrict(comps, client: str) -> None:
    follower = build_access_follower(comps.settings, comps.db)
    event = {
        "firmId": FIRM,
        "clientId": client,
        "restricted": True,
        "memberIds": [],
        "occurredAt": "2026-12-01T10:00:00Z",
    }
    assert follower.handle("practice.client.access_changed.v1", json.dumps(event).encode())


async def test_every_route_is_404_while_the_flag_is_off(client, comps, member):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_BANK_IMPORT, FlagRule(everyone=True))
    data, _, _ = statement_file()
    _, done = await upload(client, member(), data)
    file_id = done.json()["id"]
    assert (await client.get(f"/v1/files/{file_id}/statement", headers=member())).status_code == 200
    r = await client.get(f"/v1/files/{file_id}/statement/export", headers=member())
    assert r.status_code == 404
    assert (await client.get(f"{INDEX}?client={CLIENT}", headers=member())).status_code == 404
    body = {"clientId": CLIENT, "sizeClass": "micro", "vatRegistered": True}
    assert (await client.post(READINESS, json=body, headers=member())).status_code == 404


async def test_a_statement_exports_as_the_neutral_csv_and_reconciles(client, on, member):
    data, opening, rows = statement_file()
    _, done = await upload(client, member(), data)
    file_id = done.json()["id"]
    r = await client.get(f"/v1/files/{file_id}/statement/export", headers=member())
    assert r.status_code == 200, r.text
    assert r.headers["content-type"] == "text/csv; charset=utf-8"
    assert r.headers["cache-control"] == "private, no-store"
    assert r.headers["x-export-layout"] == "taxfiller.bank-statement.v1"
    assert r.headers["content-disposition"] == f'attachment; filename="statement-{file_id[:8]}.csv"'
    lines = _rows(r.text)
    assert [x["rowType"] for x in lines] == ["opening", *["transaction"] * len(rows), "closing"]
    signed = [Decimal(x["amount"]) * (-1 if x["direction"] == "D" else 1) for x in lines]
    assert signed[0] == opening
    assert signed[-1] == samples.closing_of(opening, rows)
    assert sum(signed[1:-1], signed[0]) == signed[-1]  # opening + transactions = closing
    assert all(not x["amount"].startswith("-") for x in lines)
    assert {x["iban"] for x in lines} == {samples.accounts()[0]}
    semi = await client.get(
        f"/v1/files/{file_id}/statement/export?delimiter=semicolon", headers=member()
    )
    assert semi.text.splitlines()[0].startswith("rowType;statement;")
    bad = await client.get(f"/v1/files/{file_id}/statement/export?delimiter=tab", headers=member())
    assert bad.status_code == 400


async def test_the_statement_export_follows_the_file_and_the_import_flag(
    client, on, member, token, sample
):
    contact = auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))
    data, _, _ = statement_file()
    _, done = await upload(client, member(), data, shared=True)
    url = f"/v1/files/{done.json()['id']}/statement/export"
    _portal(on, ["upload"])
    assert (await client.get(url, headers=contact)).status_code == 404
    other = member_headers(token, firm=OTHER_FIRM)
    assert (await client.get(url, headers=other)).status_code == 404
    assert (await client.get(url)).status_code == 401
    pdf = await stored(client, member(), sample.pdf)
    r = await client.get(f"/v1/files/{pdf['id']}/statement/export", headers=member())
    assert r.status_code == 404
    on.flags.set_rule(FIRM_BANK_IMPORT, None)
    assert (await client.get(url, headers=member())).status_code == 404


async def test_the_index_lists_this_clients_files_only_with_inert_names(client, on, member, sample):
    first = await stored(client, member(), sample.pdf, name="=SUM(A1).pdf", kind="sales_invoices")
    await stored(client, member(), sample.pdf, year=2025, kind="purchase_invoices")
    await stored(client, member(), sample.pdf, clientId=str(uuid.UUID(int=13)))
    gone = await stored(client, member(), sample.pdf)
    deleted = await client.delete(
        f"/v1/files/{gone['id']}", headers={**member(), "If-Match": f'"{gone["version"]}"'}
    )
    assert deleted.status_code == 204
    r = await client.get(f"{INDEX}?client={CLIENT}", headers=member())
    assert r.status_code == 200, r.text
    assert r.headers["x-export-layout"] == "taxfiller.file-index.v1"
    lines = _rows(r.text)
    assert [x["year"] for x in lines] == ["2025", "2026"]
    row = next(x for x in lines if x["fileId"] == first["id"])
    assert row["name"] == "'=SUM(A1).pdf"
    assert row["kind"] == "sales_invoices"
    assert row["contentPath"] == f"/v1/files/{first['id']}/content"
    assert row["size"].isdigit()
    assert "note" not in lines[0]
    assert "storage_key" not in r.text
    only = _rows((await client.get(f"{INDEX}?client={CLIENT}&year=2026", headers=member())).text)
    assert [x["fileId"] for x in only] == [first["id"]]


async def test_the_index_and_the_check_decide_on_the_client(client, on, member, contact, sample):
    await stored(client, member(), sample.pdf, clientId=SECRET_CLIENT)
    _restrict(on, SECRET_CLIENT)
    body = {"clientId": SECRET_CLIENT, "sizeClass": "micro", "vatRegistered": True}
    assert (
        await client.get(f"{INDEX}?client={SECRET_CLIENT}", headers=member())
    ).status_code == 404
    assert (await client.post(READINESS, json=body, headers=member())).status_code == 404
    partner = member(PARTNER, "partner")
    assert (await client.get(f"{INDEX}?client={SECRET_CLIENT}", headers=partner)).status_code == 200
    assert (await client.post(READINESS, json=body, headers=partner)).status_code == 200
    _portal(on, ["upload", "read"])
    assert (await client.get(f"{INDEX}?client={CLIENT}", headers=contact)).status_code == 404
    body = {**body, "clientId": CLIENT}
    assert (await client.post(READINESS, json=body, headers=contact)).status_code == 404
    records = [r for r in await _records(on) if r.get("clientId") == SECRET_CLIENT]
    assert {(r["permission"], r["result"]) for r in records} >= {
        ("client.read", "deny"),
        ("client.read", "allow"),
    }
    check = [r for r in records if r["resourceType"] == "client"]
    assert check
    assert all(r["resourceId"] == SECRET_CLIENT for r in check)


async def test_saft_readiness_finds_the_first_wave(client, on, member):
    body = {
        "clientId": CLIENT, "sizeClass": "large", "netSalesRevenue": "300000000.01",
        "currency": "BGN", "asOf": "2026-12-18",
    }  # fmt: skip
    r = await client.post(READINESS, json=body, headers=member())
    assert r.status_code == 200, r.text
    assert r.headers["cache-control"] == "private, no-store"
    got = r.json()
    assert got["status"] == "phase_found"
    assert got["table"] == "BG-2026"
    assert got["phase"]["key"] == "wave_1"
    assert got["phase"]["firstPeriod"] == "2026-01"
    assert got["phase"]["verify"] is False
    assert got["phase"]["cutOff"] == "2023-12-31"
    assert got["clientId"] == CLIENT
    assert got["asOf"] == "2026-12-18"
    assert all(s.startswith("https://") for s in got["phase"]["sources"])


async def test_saft_readiness_names_missing_facts_and_marks_unsourced_dates(client, on, member):
    r = await client.post(READINESS, json={"clientId": CLIENT, "sizeClass": "large"},
                          headers=member())  # fmt: skip
    assert r.json()["status"] == "facts_missing"
    assert r.json()["missing"] == ["netSalesRevenue", "taxesAndContributions"]
    micro = {"clientId": CLIENT, "sizeClass": "micro", "vatRegistered": True}
    got = (await client.post(READINESS, json=micro, headers=member())).json()
    assert got["phase"]["firstPeriod"] == "2030-01"
    assert got["phase"]["verify"] is True
    small = {"clientId": CLIENT, "sizeClass": "small", "vatRegistered": True}
    got = (await client.post(READINESS, json=small, headers=member())).json()
    assert got["status"] == "facts_missing"
    assert got["couldBe"]["key"] == "wave_2"
    outside = {"clientId": CLIENT, "sizeClass": "micro", "vatRegistered": False}
    got = (await client.post(READINESS, json=outside, headers=member())).json()
    assert got["status"] == "undetermined"
    assert got["verify"] is True
    assert "phase" not in got


@pytest.mark.parametrize(
    "case",
    [
        ({"netSalesRevenue": "1000", "currency": "EUR"}, 422, "currency_mismatch"),
        ({"netSalesRevenue": "1000"}, 422, "currency_mismatch"),
        ({"asOf": "2025-06-30"}, 422, "saft_table_missing"),
        ({"netSalesRevenue": 1000.5, "currency": "BGN"}, 400, "validation_failed"),
        ({"netSalesRevenue": "-5", "currency": "BGN"}, 400, "validation_failed"),
        ({"sizeClass": "huge"}, 400, "validation_failed"),
        ({"turnover": "1"}, 400, "validation_failed"),
    ],
)
async def test_saft_readiness_refuses_what_it_cannot_judge(client, on, member, case):
    extra, status, code = case
    body = {"clientId": CLIENT, "sizeClass": "large", **extra}
    r = await client.post(READINESS, json=body, headers=member())
    assert r.status_code == status, r.text
    if code:
        assert r.json()["code"] == code


async def test_logs_carry_no_content(client, on, member, caplog):
    data, _, rows = statement_file()
    _, done = await upload(client, member(), data)
    caplog.clear()
    body = {"clientId": CLIENT, "sizeClass": "large", "netSalesRevenue": "987654321",
            "currency": "BGN"}  # fmt: skip
    with caplog.at_level(logging.INFO, logger="docscan.firm.bridges"):
        await client.get(f"/v1/files/{done.json()['id']}/statement/export", headers=member())
        await client.post(READINESS, json=body, headers=member())
    messages = {r.getMessage() for r in caplog.records}
    assert {"bank statement exported", "saft readiness checked"} <= messages
    text = " ".join(f"{r.getMessage()} {getattr(r, 'ctx', '')}" for r in caplog.records)
    assert samples.accounts()[0] not in text
    assert rows[0].name not in text
    assert "987654321" not in text
