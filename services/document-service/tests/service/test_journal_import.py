"""AF41 journal import against real PostgreSQL, S3 and NATS: the per-client account mapping and the
two-step import of a ``taxfiller.journal.v1`` CSV behind ``firm.journal_import``. Members only, every
decision recorded with the client; nothing is booked without a confirmation and a confirmed import
never changes. Every account, document number, amount and EIK is made up."""

from __future__ import annotations

import functools
import logging
import uuid
from datetime import UTC, datetime, timedelta

import psycopg
import pytest

from docscan.flags import FIRM_BOOKKEEPING_BRIDGES, FIRM_FILES, FIRM_JOURNAL_IMPORT, FlagRule

from ..test_journal_csv import made_up_eik, wrong_eik
from .conftest import auth
from .test_bookkeeping_bridges import _records, _restrict
from .test_firm_files import (
    CLIENT,
    CONTACT,
    ENTITY,
    FIRM,
    OTHER_FIRM,
    PARTNER,
    READER,
    SECRET_CLIENT,
    _portal,
    member_headers,
)

MAPPING = "/v1/bookkeeping/account-mapping"
IMPORTS = "/v1/bookkeeping/journal-imports"
CSV = {"Content-Type": "text/csv"}
HEADER = "entry_date,document_number,debit_account,credit_account,amount,currency,counterparty_eik,description"
EIK = made_up_eik("30129947")


def journal(*rows: str) -> bytes:
    return ("\r\n".join([HEADER, *rows]) + "\r\n").encode("utf-8")


FILE = journal(
    f"2026-03-01,INV-1001,411,702,1200.50,EUR,{EIK},Consulting March",
    "2026-03-05,BANK-17,503,411,1200.50,EUR,,Payment received",
    "2026-02-27,INV-0999,602,401,80.25,EUR,,Office supplies",
)
MADE_LONG_AGO = datetime(2025, 6, 2, 9, 0, tzinfo=UTC)
FULL = [
    {"sourceAccount": a, "targetAccount": t, "label": None}
    for a, t in (
        ("401", "4010"),
        ("411", "4110"),
        ("503", "5030"),
        ("602", "6020"),
        ("702", "7020"),
    )
]


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def on(comps):
    for flag in (FIRM_FILES, FIRM_BOOKKEEPING_BRIDGES, FIRM_JOURNAL_IMPORT):
        comps.flags.set_rule(flag, FlagRule(everyone=True))
    return comps


@pytest.fixture
def contact(token):
    return auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))


def q(group: str = CLIENT, entity: str | None = ENTITY) -> str:
    return f"?client={group}" + (f"&entity={entity}" if entity else "")


async def put_mapping(client, headers, rows, version: int | None = None, **kw):
    h = {**headers, **({"If-Match": f'"{version}"'} if version is not None else {})}
    return await client.put(MAPPING + q(**kw), json={"rows": rows}, headers=h)


async def preview(client, headers, data: bytes = FILE, **kw):
    return await client.post(IMPORTS + q(**kw), content=data, headers={**headers, **CSV})


async def test_every_route_is_404_while_the_flag_is_off(client, comps, member):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_BOOKKEEPING_BRIDGES, FlagRule(everyone=True))
    some = str(uuid.uuid4())
    calls = [
        client.get(MAPPING + q(), headers=member()),
        put_mapping(client, member(), FULL),
        preview(client, member()),
        client.get(IMPORTS + q(), headers=member()),
        client.get(f"{IMPORTS}/{some}", headers=member()),
        client.get(f"{IMPORTS}/{some}/lines", headers=member()),
        client.post(f"{IMPORTS}/{some}/confirm", headers=member()),
        client.delete(f"{IMPORTS}/{some}", headers=member()),
    ]
    for call in calls:
        assert (await call).status_code == 404
    comps.flags.set_rule(FIRM_JOURNAL_IMPORT, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_BOOKKEEPING_BRIDGES, None)  # it needs the bridges flag too
    assert (await client.get(MAPPING + q(), headers=member())).status_code == 404


async def test_a_mapping_is_versioned_as_a_whole(client, on, member):
    empty = await client.get(MAPPING + q(), headers=member())
    assert empty.status_code == 200, empty.text
    assert empty.json()["version"] == 0
    assert empty.json()["rows"] == []
    assert empty.headers["etag"] == '"0"'
    first = await put_mapping(client, member(), FULL[:2])
    assert first.status_code == 200, first.text
    assert first.json()["version"] == 1
    assert first.headers["cache-control"] == "private, no-store"
    unconditional = await put_mapping(client, member(), FULL)
    assert unconditional.status_code == 428
    stale = await put_mapping(client, member(), FULL, version=7)
    assert stale.status_code == 409
    assert stale.json()["code"] == "record_changed"
    assert stale.json()["currentVersion"] == 1
    second = await put_mapping(client, member(), FULL, version=1)
    assert second.json()["version"] == 2
    assert [r["sourceAccount"] for r in second.json()["rows"]] == [
        "401",
        "411",
        "503",
        "602",
        "702",
    ]
    smaller = await put_mapping(client, member(), FULL[:1], version=2)
    assert [r["sourceAccount"] for r in smaller.json()["rows"]] == ["401"]
    other = await client.get(MAPPING + q(entity=None), headers=member())
    assert other.json()["version"] == 0  # the client group's own mapping is another one
    created = await put_mapping(client, member(), FULL[:1], version=0, entity=None)
    assert created.status_code == 200, created.text
    assert created.json()["version"] == 1
    assert created.json()["entityId"] is None


@pytest.mark.parametrize(
    ("rows", "code"),
    [
        ([{"sourceAccount": "411 1", "targetAccount": "4110"}], "invalid_account"),
        ([{"sourceAccount": "=1+1", "targetAccount": "4110"}], "invalid_account"),
        ([{"sourceAccount": "411", "targetAccount": "4110"}] * 2, "duplicate_source_account"),
        ([{"sourceAccount": "411", "targetAccount": "4110", "label": "a\u0007b"}], "invalid_label"),
        ([{"sourceAccount": "4" * 33, "targetAccount": "4110"}], "validation_failed"),
        ([{"sourceAccount": "411", "targetAccount": "4110", "x": 1}], "validation_failed"),
    ],
)
async def test_a_mapping_refuses_codes_outside_the_rule(client, on, member, rows, code):
    r = await put_mapping(client, member(), rows)
    assert r.status_code == 400, r.text
    assert r.json()["code"] == code


async def test_a_preview_shows_counts_totals_dates_and_unmapped_accounts(client, on, member):
    await put_mapping(client, member(), FULL[1:3])  # 411 and 503 only
    r = await preview(client, member())
    assert r.status_code == 201, r.text
    got = r.json()
    assert got["status"] == "preview"
    assert got["layout"] == "taxfiller.journal.v1"
    assert got["lineCount"] == 3
    assert got["accountCount"] == 5
    assert got["totals"] == [{"currency": "EUR", "amount": "2481.25"}]
    assert (got["dateFrom"], got["dateTo"]) == ("2026-02-27", "2026-03-05")
    assert got["unmappedAccounts"] == ["401", "602", "702"]
    assert got["mappingVersion"] == 1
    assert got["clientId"] == CLIENT
    assert got["entityId"] == ENTITY
    assert got["confirmedAt"] is None
    assert got["expiresAt"] > got["createdAt"]
    lines = (await client.get(f"{IMPORTS}/{got['id']}/lines", headers=member())).json()
    assert [x["line"] for x in lines["items"]] == [1, 2, 3]
    first = lines["items"][0]
    assert first["amount"] == "1200.50"
    assert first["counterpartyEik"] == EIK
    assert first["debitTarget"] is None  # nothing is mapped before the confirmation
    assert (await client.get(f"{IMPORTS}/{got['id']}", headers=member())).json() == got


async def test_a_file_that_does_not_parse_is_refused_with_its_problems(client, on, member):
    bad = journal(
        f"2026-03-01,INV-1,411,702,12.5,EUR,{wrong_eik()},", "2026-03-02,INV-2,411,702,1,BGN,,"
    )
    r = await preview(client, member(), bad)
    assert r.status_code == 422
    assert r.json()["code"] == "journal_invalid"
    assert {(i["row"], i["column"], i["code"]) for i in r.json()["issues"]} == {
        (2, "counterparty_eik", "invalid_eik"),
    }
    mixed = journal("2026-03-01,INV-1,411,702,12.5,EUR,,", "2026-03-02,INV-2,411,702,1,BGN,,")
    assert (await preview(client, member(), mixed)).json()["issues"][0][
        "code"
    ] == "mixed_currencies"
    other = await client.post(
        IMPORTS + q(), content=FILE, headers={**member(), "Content-Type": "text/plain"}
    )
    assert other.status_code == 415
    assert (await client.get(IMPORTS + q(), headers=member())).json()["items"] == []


async def test_confirm_needs_every_account_mapped_and_the_same_mapping(client, on, member):
    await put_mapping(client, member(), FULL[1:3])
    made = (await preview(client, member())).json()
    url = f"{IMPORTS}/{made['id']}/confirm"
    incomplete = await client.post(url, headers=member())
    assert incomplete.status_code == 409
    assert incomplete.json()["code"] == "mapping_incomplete"
    assert incomplete.json()["unmappedAccounts"] == ["401", "602", "702"]
    await put_mapping(client, member(), FULL, version=1)
    changed = await client.post(url, headers=member())
    assert changed.status_code == 409
    assert changed.json()["code"] == "mapping_changed"
    again = (await preview(client, member())).json()
    assert again["unmappedAccounts"] == []
    assert again["mappingVersion"] == 2
    done = await client.post(f"{IMPORTS}/{again['id']}/confirm", headers=member())
    assert done.status_code == 200, done.text
    assert done.json()["status"] == "confirmed"
    assert done.json()["expiresAt"] is None
    lines = (await client.get(f"{IMPORTS}/{again['id']}/lines", headers=member())).json()["items"]
    assert [
        (x["debitAccount"], x["debitTarget"], x["creditAccount"], x["creditTarget"]) for x in lines
    ] == [
        ("411", "4110", "702", "7020"),
        ("503", "5030", "411", "4110"),
        ("602", "6020", "401", "4010"),
    ]


async def test_a_confirmed_import_never_changes_and_a_file_is_booked_once(client, on, member):
    await put_mapping(client, member(), FULL)
    first = (await preview(client, member())).json()
    second = (await preview(client, member())).json()  # the same file, previewed twice
    assert (
        await client.post(f"{IMPORTS}/{first['id']}/confirm", headers=member())
    ).status_code == 200
    twice = await client.post(f"{IMPORTS}/{first['id']}/confirm", headers=member())
    assert twice.json()["code"] == "already_confirmed"
    raced = await client.post(f"{IMPORTS}/{second['id']}/confirm", headers=member())
    assert raced.status_code == 409
    assert raced.json()["code"] == "already_imported"
    duplicate = await preview(client, member())
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "already_imported"
    elsewhere = await preview(client, member(), entity=None)  # another entity key: not a duplicate
    assert elsewhere.status_code == 201
    gone = await client.delete(f"{IMPORTS}/{first['id']}", headers=member())
    assert gone.status_code == 409
    assert gone.json()["code"] == "import_confirmed"
    imports = on.files.journal.imports
    with pytest.raises(psycopg.errors.CheckViolation), imports.fdb.bound(FIRM) as c:
        c.execute(
            "update journal_import set line_count = 1 where id = %s", (uuid.UUID(first["id"]),)
        )
    with pytest.raises(psycopg.errors.CheckViolation), imports.fdb.bound(FIRM) as c:
        c.execute(
            "update journal_import_line set amount = 1 where import_id = %s",
            (uuid.UUID(first["id"]),),
        )
    deleted = await client.delete(f"{IMPORTS}/{second['id']}", headers=member())
    assert deleted.status_code == 204
    assert (await client.get(f"{IMPORTS}/{second['id']}", headers=member())).status_code == 404


async def test_the_list_is_newest_first_and_paged(client, on, member):
    made = []
    for n in range(3):
        r = await preview(
            client, member(), journal(f"2026-03-0{n + 1},INV-{n},411,702,{n + 1},EUR,,")
        )
        made.append(r.json()["id"])
    page = (await client.get(IMPORTS + q() + "&limit=2", headers=member())).json()
    assert [x["id"] for x in page["items"]] == [made[2], made[1]]
    rest = await client.get(
        IMPORTS + q() + f"&limit=2&cursor={page['nextCursor']}", headers=member()
    )
    assert [x["id"] for x in rest.json()["items"]] == [made[0]]
    assert rest.json()["nextCursor"] is None
    bad = await client.get(IMPORTS + q() + "&cursor=nope", headers=member())
    assert bad.json()["code"] == "invalid_cursor"
    lines = await client.get(f"{IMPORTS}/{made[0]}/lines?limit=1", headers=member())
    assert lines.json()["nextCursor"] is None
    big = (await preview(client, member(), FILE)).json()["id"]
    one = (await client.get(f"{IMPORTS}/{big}/lines?limit=2", headers=member())).json()
    two = (
        await client.get(
            f"{IMPORTS}/{big}/lines?limit=2&cursor={one['nextCursor']}", headers=member()
        )
    ).json()
    assert [x["line"] for x in one["items"] + two["items"]] == [1, 2, 3]
    assert (
        await client.get(f"{IMPORTS}/{big}/lines?cursor=x", headers=member())
    ).status_code == 400


async def test_previews_expire(client, on, member, worker):
    journal_service = on.files.journal
    real = journal_service._now
    journal_service._now = lambda: MADE_LONG_AGO  # its 7 days ran out long before today
    old = (await preview(client, member())).json()
    journal_service._now = real
    fresh = (await preview(client, member(), journal("2026-04-01,INV-5,411,702,5,EUR,,"))).json()
    assert (await client.get(f"{IMPORTS}/{old['id']}", headers=member())).status_code == 404
    assert (
        await client.post(f"{IMPORTS}/{old['id']}/confirm", headers=member())
    ).status_code == 404
    listed = (await client.get(IMPORTS + q(), headers=member())).json()["items"]
    assert [x["id"] for x in listed] == [fresh["id"]]
    long_ago = MADE_LONG_AGO - timedelta(days=1)  # a moment when both were still live
    assert journal_service.imports.get(FIRM, uuid.UUID(old["id"]), long_ago) is not None
    assert await worker.expire_journal_previews() == 1
    assert journal_service.imports.get(FIRM, uuid.UUID(old["id"]), long_ago) is None
    assert journal_service.imports.get(FIRM, uuid.UUID(fresh["id"]), long_ago) is not None


async def test_members_only_restricted_clients_and_other_firms_are_404(client, on, member, contact):
    _restrict(on, SECRET_CLIENT)
    assert (await client.get(MAPPING + q(SECRET_CLIENT), headers=member())).status_code == 404
    assert (await preview(client, member(), group=SECRET_CLIENT)).status_code == 404
    partner = member(PARTNER, "partner")
    made = await preview(client, partner, group=SECRET_CLIENT)
    assert made.status_code == 201
    secret = made.json()["id"]
    assert (await client.get(f"{IMPORTS}/{secret}", headers=member())).status_code == 404
    assert (await client.get(f"{IMPORTS}/{secret}", headers=partner)).status_code == 200
    _portal(on, ["upload", "read"])
    assert (await client.get(MAPPING + q(), headers=contact)).status_code == 404
    assert (await preview(client, contact)).status_code == 404
    assert (await client.get(IMPORTS + q(), headers=contact)).status_code == 404
    stranger = member(firm=OTHER_FIRM)
    assert (await client.get(f"{IMPORTS}/{secret}", headers=stranger)).status_code == 404
    reader = member(READER, "read-only")
    assert (await client.get(IMPORTS + q(), headers=reader)).status_code == 200
    refused = await preview(client, reader)
    assert refused.status_code == 403
    assert refused.json()["code"] == "permission_missing"
    assert (await client.get(IMPORTS + q())).status_code == 401


async def test_every_call_leaves_a_decision_with_the_client(client, on, member):
    await put_mapping(client, member(), FULL)
    made = (await preview(client, member())).json()
    await client.get(f"{IMPORTS}/{made['id']}", headers=member())
    await client.post(f"{IMPORTS}/{made['id']}/confirm", headers=member())
    await client.get(f"{IMPORTS}/{uuid.uuid4()}", headers=member())
    records = await _records(on)
    mine = [r for r in records if r.get("resourceType") in ("journal_import", "account_mapping")]
    assert {(r["resourceType"], r["permission"], r["result"]) for r in mine} >= {
        ("account_mapping", "job.write", "allow"),
        ("journal_import", "job.write", "allow"),
        ("journal_import", "client.read", "allow"),
        ("journal_import", "client.read", "deny"),
    }
    allowed = [r for r in mine if r["result"] == "allow"]
    assert all(r["firmId"] == FIRM and r["clientId"] == CLIENT for r in allowed)
    confirm = [
        r for r in allowed if r["resourceId"] == made["id"] and r["permission"] == "job.write"
    ]
    assert confirm


async def test_logs_carry_ids_counts_and_status_only(client, on, member, caplog):
    await put_mapping(client, member(), FULL)
    with caplog.at_level(logging.INFO, logger="docscan.firm.journal"):
        made = (await preview(client, member())).json()
        await client.post(f"{IMPORTS}/{made['id']}/confirm", headers=member())
        await preview(client, member(), journal(f"2026-03-01,INV-1,411,702,1,EUR,{wrong_eik()},"))
    mine = [r for r in caplog.records if r.name == "docscan.firm.journal"]
    messages = {r.getMessage() for r in mine}
    assert {
        "journal import previewed",
        "journal import confirmed",
        "journal import refused",
    } <= messages
    allowed = {"importId", "clientId", "lines", "unmapped", "status", "code", "problems", "rows",
               "version", "count"}  # fmt: skip
    assert all(set(getattr(r, "ctx", {})) <= allowed for r in mine)
    text = " ".join(f"{r.getMessage()} {getattr(r, 'ctx', '')}" for r in caplog.records)
    for secret in ("1200.50", "2481.25", "INV-1001", EIK, wrong_eik(), "Consulting", "EUR"):
        assert secret not in text, secret
