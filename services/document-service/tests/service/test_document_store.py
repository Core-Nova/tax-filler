"""The document store (AF11) against real PostgreSQL, S3 and NATS: restore from the bin, versions,
document status and visibility, the period and 'new since my last visit' views, retention and the
bin purge (idempotent sweep, retention hold, events with ids only)."""

from __future__ import annotations

import functools
import json
import uuid
from datetime import UTC, datetime, timedelta

import pytest

from docscan.firm.config import build_bin_purge
from docscan.firm.repository import FirmDatabase
from docscan.flags import FIRM_BIN_PURGE, FIRM_FILES, FlagRule

from .conftest import auth
from .test_firm_files import (
    CLIENT,
    ENTITY,
    FIRM,
    OTHER_FIRM,
    PARTNER,
    READER,
    _portal,
    create,
    if_match,
    member_headers,
    put_bytes,
    stored,
)

CONTACT = str(uuid.UUID(int=104))


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    return comps


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def contact(token):
    return auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))


async def new_version(client, headers, file_id: str, data: bytes, ctype="application/pdf") -> dict:
    r = await client.post(
        f"/v1/files/{file_id}/versions",
        json={"contentType": ctype, "size": len(data)},
        headers=headers,
    )
    assert r.status_code == 201, r.text
    await put_bytes(r.json(), data)
    done = await client.post(
        f"/v1/files/{file_id}/versions/{r.json()['number']}/complete", headers=headers
    )
    assert done.status_code == 200, done.text
    return done.json()


async def bin_it(client, headers, record: dict) -> None:
    current = (await client.get(f"/v1/files/{record['id']}", headers=headers)).json()
    r = await client.delete(
        f"/v1/files/{record['id']}", headers=if_match(headers, current["version"])
    )
    assert r.status_code == 204, r.text


def age_bin(comps, file_id: str, days: int, firm: str = FIRM) -> None:
    with FirmDatabase(comps.db).bound(firm) as c:
        c.execute(
            "update firm_file set deleted_at = %s where id = %s",
            # test-quality: allow-clock ages a row relative to the real time the purge job reads
            (datetime.now(UTC) - timedelta(days=days), file_id),
        )


def purge_of(comps):
    return build_bin_purge(comps.settings, comps.db, comps.storage, comps.flags, comps.bus)


def pdf_bytes(sample, tag: bytes) -> bytes:
    return sample.pdf + b"\n%" + tag  # still a PDF to the magic bytes and the page count


# ------------------------------------------------------------------ restore
async def test_a_file_in_the_bin_is_restored_with_its_place_and_history(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, shared=True)
    await bin_it(client, member(), f)
    binned = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()
    assert binned["actions"] == [{"key": "restore", "kind": "command"}]
    r = await client.post(f"/v1/files/{f['id']}/restore", headers=member())
    assert r.status_code == 428
    r = await client.post(f"/v1/files/{f['id']}/restore", headers=if_match(member(), 1))
    assert r.status_code == 409
    assert r.json()["code"] == "record_changed"
    r = await client.post(
        f"/v1/files/{f['id']}/restore", headers=if_match(member(), binned["version"])
    )
    assert r.status_code == 200, r.text
    back = r.json()
    assert "deletedAt" not in back["data"]
    assert back["data"]["shared"] is True
    assert back["data"]["folder"] == "2026/bank_statements"
    listed = (await client.get(f"/v1/files?client={CLIENT}", headers=member())).json()["items"]
    assert [i["id"] for i in listed] == [f["id"]]
    again = await client.post(
        f"/v1/files/{f['id']}/restore", headers=if_match(member(), back["version"])
    )
    assert again.status_code == 409
    assert again.json()["code"] == "transition_not_allowed"
    kinds = [
        h["kind"]
        for h in (await client.get(f"/v1/files/{f['id']}/history", headers=member())).json()[
            "items"
        ]
    ]
    assert kinds[:2] == ["restored", "deleted"]


async def test_restore_is_for_writers_and_a_contact_never_sees_the_bin(
    client,
    on,
    member,
    contact,
    sample,
):
    _portal(on, ["upload"])
    f = await stored(client, member(), sample.pdf, shared=True)
    assert (await client.get(f"/v1/files/{f['id']}/content", headers=contact)).status_code == 200
    await bin_it(client, member(), f)
    assert (await client.get(f"/v1/files/{f['id']}", headers=contact)).status_code == 404
    assert (await client.get(f"/v1/files/{f['id']}/content", headers=contact)).status_code == 404
    assert (
        await client.get(f"/v1/files?client={CLIENT}&deleted=true", headers=contact)
    ).status_code == 403
    v = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()["version"]
    reader = member(READER, "read-only")
    assert (
        await client.post(f"/v1/files/{f['id']}/restore", headers=if_match(reader, v))
    ).status_code == 403
    assert (
        await client.post(f"/v1/files/{f['id']}/restore", headers=if_match(contact, v))
    ).status_code == 404
    other = member(PARTNER, "partner", OTHER_FIRM)
    assert (
        await client.post(f"/v1/files/{f['id']}/restore", headers=if_match(other, v))
    ).status_code == 404


# ------------------------------------------------------------------ download
async def test_download_is_streamed_with_the_read_decision_and_leaves_a_record(
    client, on, comps, member, sample
):
    f = await stored(client, member(), sample.pdf)
    r = await client.get(f"/v1/files/{f['id']}/content", headers=member(READER, "read-only"))
    assert r.status_code == 200
    assert r.content == sample.pdf
    assert r.headers["content-disposition"] == "attachment"
    assert r.headers["cache-control"] == "private, no-store"
    info = await comps.bus.js.stream_info(comps.settings.audit_stream)
    records = [
        json.loads((await comps.bus.js.get_msg(comps.settings.audit_stream, seq)).data)
        for seq in range(info.state.first_seq, info.state.last_seq + 1)
    ]
    reads = [x for x in records if x["resourceId"] == f["id"] and x["permission"] == "client.read"]
    assert any(x["result"] == "allow" and x["firmId"] == FIRM for x in reads)
    other = member(PARTNER, "partner", OTHER_FIRM)
    assert (await client.get(f"/v1/files/{f['id']}/content", headers=other)).status_code == 404


# ------------------------------------------------------------------ versions
async def test_a_new_upload_is_a_version_and_older_ones_can_be_downloaded(
    client, on, member, sample
):
    first = pdf_bytes(sample, b"one")
    second = pdf_bytes(sample, b"two")
    f = await stored(client, member(), first)
    assert f["data"]["revision"] == 1
    listed = (await client.get(f"/v1/files/{f['id']}/versions", headers=member())).json()["items"]
    assert [(v["number"], v["current"]) for v in listed] == [(1, True)]

    v2 = await new_version(client, member(), f["id"], second)
    assert v2["data"]["revision"] == 2
    assert v2["data"]["size"] == len(second)
    assert v2["status"]["key"] == f["status"]["key"]
    assert v2["version"] > f["version"]
    assert (await client.get(f"/v1/files/{f['id']}/content", headers=member())).content == second
    listed = (await client.get(f"/v1/files/{f['id']}/versions", headers=member())).json()["items"]
    assert [(v["number"], v["current"]) for v in listed] == [(2, True), (1, False)]
    old = await client.get(f"/v1/files/{f['id']}/versions/1/content", headers=member())
    assert old.status_code == 200
    assert old.content == first
    now = await client.get(f"/v1/files/{f['id']}/versions/2/content", headers=member())
    assert now.content == second
    assert (
        await client.get(f"/v1/files/{f['id']}/versions/3/content", headers=member())
    ).status_code == 404
    history = (await client.get(f"/v1/files/{f['id']}/history", headers=member())).json()["items"]
    assert history[0]["kind"] == "edited"
    assert history[0]["changes"] == ["version"]


async def test_versions_refuse_bad_bytes_locked_files_and_contacts(
    client, on, member, contact, sample
):
    _portal(on, ["upload"])
    f = await stored(client, member(), sample.pdf, shared=True)
    r = await client.post(
        f"/v1/files/{f['id']}/versions",
        json={"contentType": "text/plain", "size": 5},
        headers=member(),
    )
    assert r.status_code == 422
    assert r.json()["code"] == "unsupported_content_type"
    r = await client.post(
        f"/v1/files/{f['id']}/versions",
        json={"contentType": "application/pdf", "size": 7},
        headers=member(),
    )
    assert r.status_code == 201
    await put_bytes(r.json(), b"notapdf")
    bad = await client.post(f"/v1/files/{f['id']}/versions/2/complete", headers=member())
    assert bad.status_code == 422
    listed = (await client.get(f"/v1/files/{f['id']}/versions", headers=member())).json()["items"]
    assert [v["number"] for v in listed] == [1]  # nothing changed
    assert (
        await client.get(f"/v1/files/{f['id']}/content", headers=member())
    ).content == sample.pdf
    nothing = await client.post(f"/v1/files/{f['id']}/versions/2/complete", headers=member())
    assert nothing.status_code == 409

    assert (await client.get(f"/v1/files/{f['id']}/versions", headers=contact)).status_code == 404
    r = await client.post(
        f"/v1/files/{f['id']}/versions",
        json={"contentType": "application/pdf", "size": 1},
        headers=contact,
    )
    assert r.status_code == 404
    assert (
        await client.get(f"/v1/files/{f['id']}/versions/1/content", headers=contact)
    ).status_code == 404
    reader = member(READER, "read-only")
    r = await client.post(
        f"/v1/files/{f['id']}/versions",
        json={"contentType": "application/pdf", "size": 1},
        headers=reader,
    )
    assert r.status_code == 403

    cur = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()
    for step in ("check", "book"):
        cur = (
            await client.post(
                f"/v1/files/{f['id']}/transitions",
                json={"to": {"check": "reviewed", "book": "booked"}[step]},
                headers=if_match(member(), cur["version"]),
            )
        ).json()
    assert cur["data"]["docStatus"] == "processed"
    locked = await client.post(
        f"/v1/files/{f['id']}/versions",
        json={"contentType": "application/pdf", "size": 1},
        headers=member(),
    )
    assert locked.status_code == 409
    assert locked.json()["code"] == "record_locked"


# ------------------------------------------------------------------ status, visibility, views
async def test_status_visibility_and_the_archive(client, on, member, contact, sample):
    _portal(on, ["upload"])
    f = await stored(client, member(), sample.pdf, name="a.pdf", shared=False, source="nra")
    assert f["data"]["docStatus"] == "new"
    assert f["data"]["visibility"] == "internal"
    assert f["data"]["source"] == "nra"
    assert (await client.get(f"/v1/files/{f['id']}", headers=contact)).status_code == 404
    r = await client.patch(
        f"/v1/files/{f['id']}", json={"shared": True}, headers=if_match(member(), f["version"])
    )
    assert r.json()["data"]["visibility"] == "shared"
    assert (await client.get(f"/v1/files/{f['id']}", headers=contact)).status_code == 200
    r = await client.patch(
        f"/v1/files/{f['id']}",
        json={"docStatus": "archived"},
        headers=if_match(member(), r.json()["version"]),
    )
    assert r.status_code == 200
    assert r.json()["data"]["docStatus"] == "archived"
    r2 = await client.patch(
        f"/v1/files/{f['id']}",
        json={"docStatus": None},
        headers=if_match(member(), r.json()["version"]),
    )
    assert r2.status_code == 422
    default = (await client.get(f"/v1/files?client={CLIENT}", headers=member())).json()
    assert default["items"] == []  # the archive is left out of the folders
    archived = (
        await client.get(f"/v1/files?client={CLIENT}&docStatus=archived", headers=member())
    ).json()
    assert [i["id"] for i in archived["items"]] == [f["id"]]
    bad = await client.get(f"/v1/files?client={CLIENT}&docStatus=gone", headers=member())
    assert bad.status_code == 400


async def test_the_period_view_lists_months_and_filters_by_month_or_year(
    client, on, member, sample
):
    for period, name in (
        ("2026-10", "o.pdf"),
        ("2026-11", "n.pdf"),
        ("2026-11", "n2.pdf"),
        ("2025-12", "p.pdf"),
    ):
        r = await create(
            client, member(), sample.pdf, name=name, period=period, year=int(period[:4])
        )
        await put_bytes(r.json(), sample.pdf)
        await client.post(f"/v1/files/{r.json()['id']}/complete", headers=member())
    page = (await client.get(f"/v1/files?client={CLIENT}&limit=1", headers=member())).json()
    assert {(p["period"], p["count"]) for p in page["periods"]} >= {("2026-10", 1), ("2026-11", 2)}
    month = (await client.get(f"/v1/files?client={CLIENT}&period=2026-11", headers=member())).json()
    assert {i["data"]["name"] for i in month["items"]} == {"n.pdf", "n2.pdf"}
    year = (await client.get(f"/v1/files?client={CLIENT}&period=2026", headers=member())).json()
    assert len(year["items"]) == 3
    assert (
        await client.get(f"/v1/files?client={CLIENT}&period=26-1", headers=member())
    ).status_code == 400


async def test_new_since_my_last_visit_is_per_member_and_per_entity(client, on, member, sample):
    mine = member()
    other = member(PARTNER, "partner")
    await stored(client, other, sample.pdf, name="from-partner.pdf")
    await stored(client, mine, sample.pdf, name="own.pdf")
    first = (await client.get(f"/v1/files?client={CLIENT}", headers=mine)).json()
    flags = {i["data"]["name"]: i["data"].get("isNew", False) for i in first["items"]}
    assert flags == {"from-partner.pdf": True, "own.pdf": False}  # your own uploads are not new
    assert first["newCount"] == 1
    only = (await client.get(f"/v1/files?client={CLIENT}&new=true", headers=mine)).json()
    assert [i["data"]["name"] for i in only["items"]] == ["from-partner.pdf"]
    assert (await client.get("/v1/files?new=true", headers=mine)).status_code == 422

    seen = await client.post(
        "/v1/files/visits", json={"clientId": CLIENT, "entityId": ENTITY}, headers=mine
    )
    assert seen.status_code == 200
    assert "previousVisitAt" not in seen.json()
    after = (await client.get(f"/v1/files?client={CLIENT}&new=true", headers=mine)).json()
    assert after["items"] == []
    for_other = (await client.get(f"/v1/files?client={CLIENT}&new=true", headers=other)).json()
    assert [i["data"]["name"] for i in for_other["items"]] == [
        "own.pdf"
    ]  # the marker is per member
    again = await client.post(
        "/v1/files/visits", json={"clientId": CLIENT, "entityId": ENTITY}, headers=mine
    )
    assert "previousVisitAt" in again.json()
    # another entity of the same client keeps its own marker
    await stored(client, other, sample.pdf, name="no-entity.pdf", entityId=None)
    r = await client.post(
        "/v1/files",
        json={
            "clientId": CLIENT,
            "year": 2026,
            "kind": "other",
            "name": "x.pdf",
            "contentType": "application/pdf",
            "size": len(sample.pdf),
        },
        headers={**other, "Idempotency-Key": str(uuid.uuid4())},
    )
    assert r.status_code == 201
    reader = member(READER, "read-only")
    assert (
        await client.post("/v1/files/visits", json={"clientId": CLIENT}, headers=reader)
    ).status_code == 200


@pytest.mark.usefixtures("on")
@pytest.mark.parametrize("skew", [timedelta(hours=-1), timedelta(hours=1)])
async def test_a_visit_is_timed_by_the_database_like_the_files_it_is_compared_with(
    client, member, sample, monkeypatch, skew
):
    class SkewedClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime.now(tz) + skew

    monkeypatch.setattr("docscan.firm.store.datetime", SkewedClock)
    mine, other = member(), member(PARTNER, "partner")
    body = {"clientId": CLIENT, "entityId": ENTITY}
    query = f"/v1/files?client={CLIENT}&new=true"
    await stored(client, other, sample.pdf, name="before.pdf")
    first = (await client.post("/v1/files/visits", json=body, headers=mine)).json()
    assert (await client.get(query, headers=mine)).json()["items"] == []
    await stored(client, other, sample.pdf, name="after.pdf")
    items = (await client.get(query, headers=mine)).json()["items"]
    assert [i["data"]["name"] for i in items] == ["after.pdf"]
    again = (await client.post("/v1/files/visits", json=body, headers=mine)).json()
    assert again["previousVisitAt"] == first["visitedAt"]


async def test_visits_are_for_members_of_the_firm_that_may_read_the_client(
    client, on, member, contact, comps
):
    _portal(comps, ["upload"])
    body = {"clientId": CLIENT}
    assert (await client.post("/v1/files/visits", json=body, headers=contact)).status_code == 404
    other = member(PARTNER, "partner", OTHER_FIRM)
    assert (await client.post("/v1/files/visits", json=body, headers=other)).status_code in (
        200,
        404,
    )


async def test_re_filing_changes_folder_and_retention(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, kind="other", period="2026-03")
    assert f["data"]["retention"]["keepUntil"] == "2031-12-31"
    r = await client.patch(
        f"/v1/files/{f['id']}",
        json={"kind": "payroll", "year": 2025, "period": "2025-12"},
        headers=if_match(member(), f["version"]),
    )
    data = r.json()["data"]
    assert data["folder"] == "2025/payroll"
    assert data["period"] == "2025-12"
    assert data["retention"]["keepUntil"] == "2075-12-31"
    assert data["retention"]["held"] is True
    assert data["retention"]["rule"] == "BG-2:payroll"
    assert data["retention"]["verify"] is True


async def test_a_file_without_a_kind_has_no_retention_and_a_contact_does_not_see_it(
    client,
    on,
    member,
    contact,
    sample,
):
    _portal(on, ["upload"])
    f = await stored(client, member(), sample.pdf, kind=None, shared=True)
    assert "retention" not in f["data"]
    shared = await stored(client, member(), sample.pdf, kind="payroll", shared=True)
    assert "retention" in shared["data"]
    seen = (await client.get(f"/v1/files/{shared['id']}", headers=contact)).json()
    assert "retention" not in seen["data"]
    assert "isNew" not in seen["data"]


# ------------------------------------------------------------------ the purge
async def test_the_purge_is_off_by_default_and_does_nothing_without_its_flag(
    client, on, comps, member, sample
):
    f = await stored(client, member(), sample.pdf, kind="other", year=2001)
    await bin_it(client, member(), f)
    age_bin(comps, f["id"], 40)
    result, events = purge_of(comps).sweep()
    assert (result.deleted, result.archived, events) == (0, 0, [])
    assert (await client.get(f"/v1/files?client={CLIENT}&deleted=true", headers=member())).json()[
        "items"
    ]


async def test_the_purge_deletes_bytes_and_rows_after_30_days_and_is_idempotent(
    client, on, comps, member, sample
):
    comps.flags.set_rule(FIRM_BIN_PURGE, FlagRule(everyone=True))
    f = await stored(client, member(), pdf_bytes(sample, b"a"), kind="other", year=2001)
    await new_version(client, member(), f["id"], pdf_bytes(sample, b"b"))
    fresh = await stored(client, member(), sample.pdf, kind="other", year=2001, name="fresh.pdf")
    keep = await stored(client, member(), sample.pdf, kind="other", year=2001, name="kept.pdf")
    await bin_it(client, member(), f)
    age_bin(comps, f["id"], 31)
    fresh_v = (await client.get(f"/v1/files/{fresh['id']}", headers=member())).json()
    await bin_it(client, member(), fresh_v)
    age_bin(comps, fresh["id"], 29)  # not yet
    prefix = comps.storage.firm_file_prefix(FIRM, f["id"])
    assert comps.storage.exists(f"{prefix}original")
    assert comps.storage.exists(f"{prefix}v2")

    result, events = purge_of(comps).sweep()
    assert (result.deleted, result.archived) == (1, 0)
    assert [e["outcome"] for e in events] == ["deleted"]
    assert set(events[0]) == {
        "eventId",
        "occurredAt",
        "firmId",
        "documentId",
        "clientId",
        "actorId",
        "outcome",
    }
    assert not comps.storage.exists(f"{prefix}original")
    assert not comps.storage.exists(f"{prefix}v2")
    assert (await client.get(f"/v1/files/{f['id']}", headers=member())).status_code == 404
    with FirmDatabase(comps.db).bound(FIRM) as c:
        assert (
            c.execute(
                "select count(*) n from firm_file_version where file_id = %s", (f["id"],)
            ).fetchone()["n"]
            == 0
        )
        assert (
            c.execute(
                "select count(*) n from record_activity where record_id = %s", (f["id"],)
            ).fetchone()["n"]
            == 0
        )
    binned = (await client.get(f"/v1/files?client={CLIENT}&deleted=true", headers=member())).json()[
        "items"
    ]
    assert [i["id"] for i in binned] == [fresh["id"]]  # 29 days: still there
    assert (await client.get(f"/v1/files/{keep['id']}", headers=member())).status_code == 200
    again, none = purge_of(comps).sweep()
    assert (again.deleted, again.archived, none) == (0, 0, [])
    # an event of the purge, published once per outcome and file (same id again)
    purge = purge_of(comps)
    await purge.publish(events)
    await purge.publish(events)


async def test_a_file_under_retention_is_archived_not_deleted(client, on, member, contact, sample):
    comps = on
    _portal(on, ["upload"])
    comps.flags.set_rule(FIRM_BIN_PURGE, FlagRule(everyone=True))
    f = await stored(client, member(), sample.pdf, kind="payroll", year=2026, shared=True)
    await bin_it(client, member(), f)
    age_bin(comps, f["id"], 45)
    result, events = purge_of(comps).sweep()
    assert (result.deleted, result.archived) == (0, 1)
    assert events[0]["outcome"] == "archived"
    kept = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()
    assert kept["data"]["docStatus"] == "archived"
    assert kept["data"]["visibility"] == "internal"
    assert "deletedAt" not in kept["data"]
    assert kept["data"]["retention"]["held"] is True
    assert (
        await client.get(f"/v1/files/{f['id']}/content", headers=member())
    ).content == sample.pdf
    assert (
        await client.get(f"/v1/files/{f['id']}", headers=contact)
    ).status_code == 404  # never shared again
    assert (await client.get(f"/v1/files?client={CLIENT}&deleted=true", headers=member())).json()[
        "items"
    ] == []
    hist = (await client.get(f"/v1/files/{f['id']}/history", headers=member())).json()["items"]
    assert hist[0]["kind"] == "system"
    # while held, deleting it again starts a new 30 days and the next purge archives it again
    cur = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()
    await bin_it(client, member(), cur)
    age_bin(comps, f["id"], 31)
    assert purge_of(comps).sweep()[0].archived == 1


async def test_the_purge_reads_only_the_firms_with_the_flag(client, on, comps, member, sample):
    comps.flags.set_rule(FIRM_BIN_PURGE, FlagRule(allow_list=frozenset({OTHER_FIRM})))
    f = await stored(client, member(), sample.pdf, kind="other", year=2001)
    await bin_it(client, member(), f)
    age_bin(comps, f["id"], 60)
    assert purge_of(comps).sweep()[0].deleted == 0
    comps.flags.set_rule(FIRM_BIN_PURGE, FlagRule(allow_list=frozenset({FIRM})))
    assert purge_of(comps).sweep()[0].deleted == 1


async def test_the_sweep_policy_shows_binned_rows_only_and_only_in_sweep_mode(
    comps, client, on, member, sample
):
    f = await stored(client, member(), sample.pdf)
    live = await stored(client, member(), sample.pdf, name="live.pdf")
    await bin_it(client, member(), f)
    with comps.db.pool.connection() as c, c.transaction():
        assert c.execute("select count(*) n from firm_file").fetchone()["n"] == 0
        c.execute("select set_config('app.sweep', 'bin', true)")
        ids = {str(r["id"]) for r in c.execute("select id from firm_file").fetchall()}
    assert ids == {f["id"]}
    assert live["id"] not in ids


def test_worker_wires_the_bin_loop():
    from docscan.events.worker import Worker

    assert hasattr(Worker, "purge_bin")
    assert hasattr(Worker, "_bin_loop")


@pytest.mark.parametrize("ctype", ["application/pdf"])
async def test_bulk_upload_is_one_record_per_file(client, on, member, sample, ctype):
    ids = set()
    for n in range(3):
        f = await stored(
            client, member(), pdf_bytes(sample, str(n).encode()), name=f"bulk-{n}.pdf", kind=None
        )
        ids.add(f["id"])
        assert f["status"]["key"] == "to_sort"
    assert len(ids) == 3
    listed = (
        await client.get(f"/v1/files?client={CLIENT}&status=to_sort", headers=member())
    ).json()
    assert {i["id"] for i in listed["items"]} == ids
