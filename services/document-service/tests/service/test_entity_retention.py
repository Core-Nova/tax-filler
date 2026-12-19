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
from docscan.flags import FIRM_BIN_PURGE, FIRM_DATA_PROTECTION, FIRM_FILES, FlagRule

from .test_document_store import age_bin, bin_it, pdf_bytes, purge_of
from .test_firm_files import CLIENT, ENTITY, FIRM, PARTNER, SECRET_CLIENT, member_headers, stored

OTHER_ENTITY = str(uuid.UUID(int=22))
LATER = datetime(2031, 6, 1, 9, 0, tzinfo=UTC)  # "other" files of 2026 are due (kept to 2029)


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
    assert plan["today"] == "2031-06-01"
    assert plan["due"]["files"] == 1
    assert plan["due"]["bytes"] == due["data"]["size"]
    assert plan["kept"] == {"files": 1, "until": "2076-12-31"}
    assert [(i["id"], i["keepUntil"], i["rule"]) for i in plan["items"]] == [
        (due["id"], "2029-12-31", "kind")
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
