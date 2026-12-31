"""Retention and deletion per entity (AF28) against real PostgreSQL, S3 and NATS: the flag, partners
only, the setting (versioned, one client's entity), the dry run (due, kept, blockers), the run
(bytes gone, rows marked, versions and history dropped, one run record with ids and counts), the
legal hold in the bin purge and in the file view, and decision records that carry the client."""

from __future__ import annotations

import functools
import json
import uuid
from datetime import UTC, datetime

import pytest

from docscan.firm.repository import FirmDatabase
from docscan.flags import (
    FIRM_BIN_PURGE,
    FIRM_BOOKKEEPING_BRIDGES,
    FIRM_DATA_PROTECTION,
    FIRM_FILES,
    FIRM_JOURNAL_IMPORT,
    FlagRule,
)

from .test_document_store import age_bin, bin_it, pdf_bytes, purge_of
from .test_firm_files import (
    CLIENT,
    ENTITY,
    FIRM,
    OTHER_FIRM,
    PARTNER,
    SECRET_CLIENT,
    member_headers,
    stored,
)
from .test_journal_import import FILE, FULL, journal, preview, put_mapping

OTHER_ENTITY = str(uuid.UUID(int=22))
LATER = datetime(2032, 6, 1, 9, 0, tzinfo=UTC)  # "other" files of 2026 are due (kept to 2031)


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_DATA_PROTECTION, FlagRule(everyone=True))
    comps.files.entity_retention._now = lambda: LATER
    return comps


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def partner(member):
    return member(PARTNER, "partner")


def url(entity: str = ENTITY) -> str:
    return f"/v1/entity-retention/{entity}"


async def put_setting(client, headers, entity: str = ENTITY, **over) -> dict:
    body = {"clientId": CLIENT, "closedOn": None, "keepYears": None, "legalHold": False, **over}
    r = await client.put(url(entity), json=body, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def run(client, headers, dry: bool, entity: str = ENTITY):
    return await client.post(
        f"{url(entity)}/erasures", json={"clientId": CLIENT, "dryRun": dry}, headers=headers
    )


async def test_every_route_is_404_while_the_flag_is_off(client, comps, partner):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    assert (
        await client.get(f"/v1/entity-retention?client={CLIENT}", headers=partner)
    ).status_code == 404
    r = await client.put(url(), json={"clientId": CLIENT}, headers=partner)
    assert r.status_code == 404
    assert (await run(client, partner, dry=True)).status_code == 404


async def test_only_a_partner_sets_retention_and_each_decision_names_the_client(
    client, on, comps, member, partner
):
    r = await client.put(url(), json={"clientId": CLIENT, "keepYears": 5}, headers=member())
    assert r.status_code == 403
    assert r.json()["code"] == "partner_only"
    assert (await run(client, member(), dry=True)).status_code == 403
    saved = await put_setting(client, partner, closedOn="2028-04-30", keepYears=5)
    assert saved == {
        **saved,
        "clientId": CLIENT,
        "entityId": ENTITY,
        "closedOn": "2028-04-30",
        "keepYears": 5,
        "legalHold": False,
        "version": 1,
        "updatedBy": PARTNER,
    }
    info = await comps.bus.js.stream_info(comps.settings.audit_stream)
    records = [
        json.loads((await comps.bus.js.get_msg(comps.settings.audit_stream, seq)).data)
        for seq in range(info.state.first_seq, info.state.last_seq + 1)
    ]
    offboard = [r for r in records if r["permission"] == "client.offboard"]
    assert {(r["result"], r["clientId"]) for r in offboard} == {
        ("deny", CLIENT),
        ("allow", CLIENT),
    }


async def test_the_setting_is_versioned_and_belongs_to_one_client(client, on, partner):
    first = await put_setting(client, partner, keepYears=5)
    stale = await client.put(
        url(),
        json={"clientId": CLIENT, "keepYears": 7},
        headers={**partner, "If-Match": '"9"'},
    )
    assert stale.status_code == 409
    assert stale.json()["code"] == "record_changed"
    second = await client.put(
        url(),
        json={"clientId": CLIENT, "keepYears": 7, "legalHold": True},
        headers={**partner, "If-Match": f'"{first["version"]}"'},
    )
    assert second.status_code == 200
    assert second.headers["ETag"] == '"2"'
    assert second.json()["keepYears"] == 7
    assert second.json()["legalHold"] is True
    elsewhere = await client.put(
        url(), json={"clientId": SECRET_CLIENT, "keepYears": 1}, headers=partner
    )
    assert elsewhere.status_code == 404  # the entity is another client's
    bad = await client.put(url(), json={"clientId": CLIENT, "keepYears": 101}, headers=partner)
    assert bad.status_code == 400
    listed = (await client.get(f"/v1/entity-retention?client={CLIENT}", headers=partner)).json()
    assert [(i["entityId"], i["version"]) for i in listed["items"]] == [(ENTITY, 2)]


async def test_the_dry_run_lists_what_would_go_and_changes_nothing(
    client, on, member, partner, sample
):
    due = await stored(client, member(), pdf_bytes(sample, b"a"), kind="other", year=2026)
    kept = await stored(client, member(), pdf_bytes(sample, b"b"), kind="payroll", year=2026)
    await stored(
        client, member(), pdf_bytes(sample, b"c"), kind="other", year=2001, entityId=OTHER_ENTITY
    )
    r = await run(client, partner, dry=True)
    assert r.status_code == 200
    assert r.headers["Cache-Control"] == "private, no-store"
    plan = r.json()
    assert plan["blockers"] == []
    assert plan["today"] == "2032-06-01"
    assert plan["due"]["files"] == 1
    assert plan["due"]["bytes"] == due["data"]["size"]
    assert plan["kept"] == {"files": 1, "held": 0, "until": "2076-12-31"}
    assert [(i["id"], i["keepUntil"], i["rule"]) for i in plan["items"]] == [
        (due["id"], "2031-12-31", "kind")
    ]
    assert (await client.get(f"/v1/files/{due['id']}", headers=member())).status_code == 200
    assert (await client.get(f"/v1/files/{kept['id']}", headers=member())).status_code == 200


async def test_a_run_deletes_the_bytes_marks_the_rows_and_records_counts(
    client, on, member, partner, sample
):
    comps = on
    binned = await stored(client, member(), pdf_bytes(sample, b"a"), kind="other", year=2025)
    await bin_it(client, member(), binned)
    live = await stored(client, member(), pdf_bytes(sample, b"b"), kind="contracts", year=2019)
    kept = await stored(client, member(), pdf_bytes(sample, b"c"), kind="payroll", year=2026)
    r = await run(client, partner, dry=False)
    assert r.status_code == 201, r.text
    done = r.json()
    assert set(done) == {
        "id", "clientId", "entityId", "actorId", "at",
        "files", "versions", "statements", "bytes", "kept", "failed",
    }  # fmt: skip
    assert (done["files"], done["kept"], done["failed"], done["actorId"]) == (2, 1, 0, PARTNER)
    for gone in (binned, live):
        prefix = comps.storage.firm_file_prefix(FIRM, gone["id"])
        assert not comps.storage.exists(f"{prefix}original")
        assert (await client.get(f"/v1/files/{gone['id']}", headers=member())).status_code == 404
    with FirmDatabase(comps.db).bound(FIRM) as c:
        rows = c.execute(
            "select name, note, erasure_id from firm_file where erased_at is not null"
        ).fetchall()
        history = c.execute(
            "select count(*) n from record_activity where record_id = %s", (live["id"],)
        ).fetchone()
    assert {(r["name"], r["note"], str(r["erasure_id"])) for r in rows} == {
        ("erased", None, done["id"])
    }
    assert history["n"] == 0
    listed = (await client.get(f"/v1/files?client={CLIENT}", headers=member())).json()["items"]
    assert [i["id"] for i in listed] == [kept["id"]]
    runs = (await client.get(f"{url()}/erasures?client={CLIENT}", headers=partner)).json()
    assert runs["items"] == [done]
    again = await run(client, partner, dry=False)
    assert again.status_code == 409
    assert again.json()["code"] == "nothing_due"


async def test_the_entity_period_replaces_the_kind_rule_in_the_run_and_the_view(
    client, on, member, partner, sample
):
    f = await stored(client, member(), sample.pdf, kind="payroll", year=2020)
    await put_setting(client, partner, closedOn="2024-12-31", keepYears=5)
    view = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()
    assert view["data"]["retention"]["keepUntil"] == "2029-12-31"
    assert view["data"]["retention"]["rule"] == "entity"
    assert view["data"]["retention"]["verify"] is False
    plan = (await run(client, partner, dry=True)).json()
    assert plan["due"]["files"] == 1
    assert plan["items"][0]["rule"] == "entity"


async def test_a_legal_hold_or_a_file_to_sort_refuses_the_run(client, on, member, partner, sample):
    await stored(client, member(), pdf_bytes(sample, b"a"), kind="other", year=2020)
    await put_setting(client, partner, legalHold=True)
    plan = (await run(client, partner, dry=True)).json()
    assert plan["blockers"] == ["legal_hold"]
    assert plan["due"]["files"] == 0
    refused = await run(client, partner, dry=False)
    assert refused.status_code == 409
    assert refused.json()["code"] == "legal_hold"
    current = (await client.get(f"/v1/entity-retention?client={CLIENT}", headers=partner)).json()
    await client.put(
        url(),
        json={"clientId": CLIENT, "legalHold": False},
        headers={**partner, "If-Match": f'"{current["items"][0]["version"]}"'},
    )
    await stored(client, member(), pdf_bytes(sample, b"b"), kind=None, year=2020)
    refused = await run(client, partner, dry=False)
    assert refused.status_code == 409
    assert refused.json()["code"] == "open_files"
    assert refused.json()["blockers"] == ["open_files"]


async def test_the_bin_purge_archives_a_file_under_a_legal_hold(
    client, on, member, partner, sample
):
    comps = on
    comps.flags.set_rule(FIRM_BIN_PURGE, FlagRule(everyone=True))
    f = await stored(client, member(), sample.pdf, kind="other", year=2001)
    await put_setting(client, partner, legalHold=True)
    view = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()
    assert view["data"]["retention"]["legalHold"] is True
    assert view["data"]["retention"]["held"] is True
    await bin_it(client, member(), view)
    age_bin(comps, f["id"], 45)
    result, _ = purge_of(comps).sweep()
    assert (result.deleted, result.archived) == (0, 1)


def _journal_rows(comps, firm: str) -> dict[tuple[str, str], int]:
    """(table, entity key) -> rows of the firm's journal tables (lines counted per import's key)."""
    counts: dict[tuple[str, str], int] = {}
    with FirmDatabase(comps.db).bound(firm) as c:
        for table, query in (
            ("import", "select entity_key k, count(*) n from journal_import group by entity_key"),
            ("line", "select i.entity_key k, count(*) n from journal_import_line l join "
                     "journal_import i on i.id = l.import_id group by i.entity_key"),
            ("mapping", "select entity_key k, count(*) n from account_mapping group by entity_key"),
            ("mapping_row",
             "select entity_key k, count(*) n from account_mapping_row group by entity_key"),
        ):  # fmt: skip
            for row in c.execute(query).fetchall():
                counts[(table, str(row["k"]))] = row["n"]
    return counts


async def _journal_of(client, headers, entity: str | None, data: bytes) -> None:
    """A mapping, one confirmed import and one preview for the client and ``entity``."""
    assert (await put_mapping(client, headers, FULL, entity=entity)).status_code == 200
    made = await preview(client, headers, data, entity=entity)
    assert made.status_code == 201, made.text
    done = await client.post(f"/v1/bookkeeping/journal-imports/{made.json()['id']}/confirm",
                             headers=headers)  # fmt: skip
    assert done.status_code == 200, done.text
    other = journal("2026-04-01,INV-9,411,702,9,EUR,,")
    assert (await preview(client, headers, other, entity=entity)).status_code == 201


async def test_a_run_also_deletes_the_entitys_journal_imports_and_mapping(
    client, on, member, sample, caplog
):
    comps = on
    partner = member(PARTNER, "partner")
    for flag in (FIRM_BOOKKEEPING_BRIDGES, FIRM_JOURNAL_IMPORT):
        comps.flags.set_rule(flag, FlagRule(everyone=True))
    stranger = member(firm=OTHER_FIRM)
    await _journal_of(client, member(), ENTITY, FILE)
    await _journal_of(client, member(), OTHER_ENTITY, FILE)
    await _journal_of(client, member(), None, FILE)  # the client group's own (nil entity key)
    await _journal_of(client, stranger, ENTITY, FILE)  # another firm, same ids
    nil = str(uuid.UUID(int=0))
    before = _journal_rows(comps, FIRM)
    assert before[("import", ENTITY)] == 2
    assert before[("line", ENTITY)] == 4
    await stored(client, member(), pdf_bytes(sample, b"j"), kind="other", year=2025)
    with caplog.at_level("INFO", logger="docscan.firm.erasure"):
        r = await run(client, partner, dry=False)
    assert r.status_code == 201, r.text
    after = _journal_rows(comps, FIRM)
    assert not [k for k in after if k[1] == ENTITY]  # imports, lines, mapping and its rows gone
    kept = {k: v for k, v in before.items() if k[1] != ENTITY}
    assert after == kept
    assert {k[1] for k in kept} == {OTHER_ENTITY, nil}
    assert _journal_rows(comps, OTHER_FIRM)[("import", ENTITY)] == 2  # another firm's untouched
    record = next(x for x in caplog.records if x.getMessage() == "entity files erased")
    assert {k: record.ctx[k] for k in ("journalImports", "journalLines", "accountMappings")} == {
        "journalImports": 2, "journalLines": 4, "accountMappings": 1,
    }  # fmt: skip
    gone = await client.get(f"/v1/bookkeeping/account-mapping?client={CLIENT}&entity={ENTITY}",
                            headers=member())  # fmt: skip
    assert gone.json()["version"] == 0


def _journal_on(comps) -> None:
    for flag in (FIRM_BOOKKEEPING_BRIDGES, FIRM_JOURNAL_IMPORT):
        comps.flags.set_rule(flag, FlagRule(everyone=True))


async def test_a_refused_run_keeps_the_entitys_journal_data(client, on, member, partner, sample):
    """A hold keeps everything: legal_hold, open_files and nothing_due delete no journal row."""
    comps = on
    _journal_on(comps)
    await _journal_of(client, member(), ENTITY, FILE)
    before = _journal_rows(comps, FIRM)
    nothing = await run(client, partner, dry=False)  # the entity has no file yet
    assert nothing.json()["code"] == "nothing_due"
    await stored(client, member(), pdf_bytes(sample, b"h"), kind="other", year=2020)
    held = await put_setting(client, partner, legalHold=True)
    assert (await run(client, partner, dry=False)).json()["code"] == "legal_hold"
    assert _journal_rows(comps, FIRM) == before
    await client.put(url(), json={"clientId": CLIENT, "legalHold": False},
                     headers={**partner, "If-Match": f'"{held["version"]}"'})  # fmt: skip
    await stored(client, member(), pdf_bytes(sample, b"s"), kind=None, year=2020)
    assert (await run(client, partner, dry=False)).json()["code"] == "open_files"
    assert _journal_rows(comps, FIRM) == before


async def test_a_run_for_the_nil_id_leaves_the_client_groups_journal_data(
    client, on, member, partner, sample
):
    """The nil UUID is the journal key of the client group as a whole, never an entity."""
    comps = on
    _journal_on(comps)
    nil = str(uuid.UUID(int=0))
    await _journal_of(client, member(), None, FILE)
    await _journal_of(client, member(), ENTITY, FILE)
    before = _journal_rows(comps, FIRM)
    f = await stored(client, member(), pdf_bytes(sample, b"n"), kind="other", year=2025,
                     entityId=nil)  # fmt: skip
    r = await run(client, partner, dry=False, entity=nil)
    assert r.status_code == 201, r.text
    assert r.json()["files"] == 1
    assert (await client.get(f"/v1/files/{f['id']}", headers=member())).status_code == 404
    assert _journal_rows(comps, FIRM) == before
    assert before[("import", nil)] == 2
