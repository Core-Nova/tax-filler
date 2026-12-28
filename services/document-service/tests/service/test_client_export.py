"""A client's data export (AF28) against real PostgreSQL, S3 and NATS: the flag, who may (partners,
``client.offboard``), the parts, the zip the worker builds (records as JSON and CSV, the client's
files, nothing of another client), the short-lived link, expiry, giving up, and decision records
that carry the client."""

from __future__ import annotations

import functools
import io
import json
import uuid
import zipfile
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from docscan.firm.config import build_export_builder
from docscan.flags import FIRM_DATA_PROTECTION, FIRM_FILES, FlagRule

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

PARTS = (
    "practice",
    "work",
    "billing",
    "conversation",
    "vat",
    "payroll",
    "books",
    "corporate",
)

EVENT_AT = datetime(2026, 12, 1, 10, tzinfo=UTC)


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_DATA_PROTECTION, FlagRule(everyone=True))
    return comps


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def partner(member):
    return member(PARTNER, "partner")


def part_of(name: str) -> dict:
    """What the BFF sends: record pages keyed by type (made-up values only)."""
    record = {
        "id": str(uuid.uuid4()),
        "status": {"key": "active", "tone": "ok"},
        "version": 1,
        "createdAt": "2026-12-01T10:00:00.000Z",
        "updatedAt": "2026-12-01T10:00:00.000Z",
        "data": {"name": "=1+1", "amount": "10.00", "tags": ["a"]},
    }
    return {f"{name}-things": {"items": [record]}, "unavailable": ["other"]}


async def open_export(client, headers, client_id: str = CLIENT, purpose: str = "export") -> dict:
    r = await client.post(
        "/v1/client-exports", json={"clientId": client_id, "purpose": purpose}, headers=headers
    )
    assert r.status_code == 201, r.text
    return r.json()


async def send_parts(client, headers, export_id: str, names=PARTS) -> None:
    for name in names:
        r = await client.put(
            f"/v1/client-exports/{export_id}/parts/{name}",
            content=json.dumps(part_of(name)),
            headers={**headers, "Content-Type": "application/json"},
        )
        assert r.status_code == 204, r.text


def sweep(comps, now: datetime | None = None) -> None:
    builder = build_export_builder(comps.settings, comps.db, comps.storage)
    if now is not None:
        builder._now = lambda: now
    builder.sweep()


async def download(client, headers, export_id: str) -> zipfile.ZipFile:
    r = await client.post(f"/v1/client-exports/{export_id}/link", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["expiresInSeconds"] == 900
    async with httpx.AsyncClient() as raw:
        got = await raw.get(r.json()["url"])
    assert got.status_code == 200
    return zipfile.ZipFile(io.BytesIO(got.content))


async def test_every_route_is_404_while_the_flag_is_off(client, comps, partner):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    r = await client.post("/v1/client-exports", json={"clientId": CLIENT}, headers=partner)
    assert r.status_code == 404
    r = await client.get(f"/v1/client-exports?client={CLIENT}", headers=partner)
    assert r.status_code == 404


async def test_only_a_partner_may_export_and_each_decision_names_the_client(
    client, on, comps, member, partner
):
    r = await client.post("/v1/client-exports", json={"clientId": CLIENT}, headers=member())
    assert r.status_code == 403
    assert r.json()["code"] == "partner_only"
    job = await open_export(client, partner)
    assert job["status"] == "collecting"
    assert job["clientId"] == CLIENT
    assert job["purpose"] == "export"
    assert job["requestedBy"] == PARTNER
    info = await comps.bus.js.stream_info(comps.settings.audit_stream)
    records = [
        json.loads((await comps.bus.js.get_msg(comps.settings.audit_stream, seq)).data)
        for seq in range(info.state.first_seq, info.state.last_seq + 1)
    ]
    offboard = [r for r in records if r["permission"] == "client.offboard"]
    assert {(r["result"], r["clientId"], r["firmId"]) for r in offboard} == {
        ("deny", CLIENT, FIRM),
        ("allow", CLIENT, FIRM),
    }


async def test_another_firm_never_sees_the_export(client, on, partner, token):
    job = await open_export(client, partner)
    other = member_headers(token, PARTNER, "partner", firm=OTHER_FIRM)
    assert (await client.get(f"/v1/client-exports/{job['id']}", headers=other)).status_code == 404
    listed = await client.get(f"/v1/client-exports?client={CLIENT}", headers=other)
    assert listed.status_code == 200
    assert listed.json()["items"] == []


async def test_a_partner_exports_a_restricted_client_they_are_not_assigned_to(
    client, on, comps, partner
):
    """Partners hold client.restricted.read; the restriction is decided like any file read."""
    event = {"firmId": FIRM, "clientId": SECRET_CLIENT, "restricted": True, "memberIds": []}
    comps.files.access.access.client_access_changed(
        FIRM, SECRET_CLIENT, event["restricted"], event["memberIds"], EVENT_AT
    )
    job = await open_export(client, partner, SECRET_CLIENT)
    assert job["clientId"] == SECRET_CLIENT


async def test_build_needs_every_part_and_a_part_is_a_json_object(client, on, partner):
    job = await open_export(client, partner)
    await send_parts(client, partner, job["id"], PARTS[:2])
    r = await client.post(f"/v1/client-exports/{job['id']}/build", headers=partner)
    assert r.status_code == 409
    assert r.json()["missing"] == list(PARTS[2:])
    r = await client.put(
        f"/v1/client-exports/{job['id']}/parts/billing", content=b"[1]", headers=partner
    )
    assert r.status_code == 400
    r = await client.put(
        f"/v1/client-exports/{job['id']}/parts/identity", content=b"{}", headers=partner
    )
    assert r.status_code == 404


async def test_the_zip_holds_records_csv_and_only_this_clients_files(
    client, on, member, partner, sample
):
    comps = on  # the on fixture is the components with the flags set
    mine = await stored(client, member(), sample.pdf, name="contract.pdf")
    other = await stored(client, member(), sample.pdf, clientId=SECRET_CLIENT, name="other.pdf")
    job = await open_export(client, partner, purpose="handover")
    await send_parts(client, partner, job["id"])
    r = await client.post(f"/v1/client-exports/{job['id']}/link", headers=partner)
    assert r.status_code == 409
    assert r.json()["code"] == "export_collecting"
    built = await client.post(f"/v1/client-exports/{job['id']}/build", headers=partner)
    assert built.status_code == 202
    assert built.json()["status"] == "building"

    sweep(comps)
    ready = (await client.get(f"/v1/client-exports/{job['id']}", headers=partner)).json()
    assert ready["status"] == "ready"
    assert ready["fileCount"] == 1
    assert ready["size"] > 0
    zf = await download(client, partner, job["id"])
    names = set(zf.namelist())
    assert {"README.txt", "manifest.json", "records/practice.json"} <= names
    assert "records/work/work-things.csv" in names
    manifest = json.loads(zf.read("manifest.json"))
    assert manifest["purpose"] == "handover"
    assert manifest["clientId"] == CLIENT
    assert manifest["records"]["billing"] == {"billing-things": 1}
    assert [f["id"] for f in manifest["files"]] == [mine["id"]]
    assert other["id"] not in json.dumps(manifest)
    assert zf.read(manifest["files"][0]["path"]) == sample.pdf
    assert manifest["files"][0]["path"].startswith(f"files/{ENTITY}/")
    rows = zf.read("records/practice/practice-things.csv").decode().splitlines()
    assert rows[0].startswith("id,status,version,createdAt,updatedAt,amount,name,tags")
    assert ",'=1+1," in rows[1]  # a formula is made inert
    # the parts went into the zip and are gone from the folder
    folder = comps.files.exports.store.folder(FIRM, job["id"])
    assert not [k for k in comps.storage.keys(folder) if "/parts/" in k]


async def test_a_ready_export_expires_and_its_zip_is_deleted(client, on, comps, partner):
    job = await open_export(client, partner)
    await send_parts(client, partner, job["id"])
    await client.post(f"/v1/client-exports/{job['id']}/build", headers=partner)
    sweep(comps)
    sweep(comps)  # idempotent: nothing to do twice
    zip_key = comps.files.exports.store.zip_key(FIRM, job["id"])
    assert comps.storage.exists(zip_key)
    # test-quality: allow-clock the sweep compares with the real creation time stored in the database
    sweep(comps, datetime.now(UTC) + timedelta(days=8))
    after = (await client.get(f"/v1/client-exports/{job['id']}", headers=partner)).json()
    assert after["status"] == "expired"
    assert not comps.storage.exists(zip_key)
    r = await client.post(f"/v1/client-exports/{job['id']}/link", headers=partner)
    assert r.status_code == 409
    assert r.json()["code"] == "export_expired"


async def test_two_workers_never_build_or_close_the_same_export(
    client, on, comps, partner, monkeypatch
):
    """The second worker listed the job before the first finished it: it reads the job again under
    the lock and leaves the finished zip alone."""
    job = await open_export(client, partner)
    await send_parts(client, partner, job["id"])
    assert (
        await client.post(f"/v1/client-exports/{job['id']}/build", headers=partner)
    ).status_code in (200, 202)
    slow = build_export_builder(comps.settings, comps.db, comps.storage)
    listed = list(slow.store.every())
    with slow.store.alone(job["id"]) as mine:
        assert mine
        sweep(comps)  # held by another worker: skipped
        assert slow.store.load(FIRM, job["id"])["status"] == "building"
    sweep(comps)
    assert slow.store.load(FIRM, job["id"])["status"] == "ready"
    monkeypatch.setattr(slow.store, "every", lambda: listed)
    slow.sweep()
    assert slow.store.load(FIRM, job["id"])["status"] == "ready"
    assert comps.storage.get(slow.store.zip_key(FIRM, job["id"]))


async def test_an_export_left_collecting_fails_and_a_cancel_deletes_its_parts(
    client, on, comps, partner
):
    left = await open_export(client, partner)
    await send_parts(client, partner, left["id"], PARTS[:1])
    # test-quality: allow-clock the sweep compares with the real creation time stored in the database
    sweep(comps, datetime.now(UTC) + timedelta(minutes=61))
    gone = (await client.get(f"/v1/client-exports/{left['id']}", headers=partner)).json()
    assert gone["status"] == "failed"
    assert gone["failure"] == "collect_timeout"

    cancelled = await open_export(client, partner)
    await send_parts(client, partner, cancelled["id"], PARTS[:1])
    r = await client.delete(f"/v1/client-exports/{cancelled['id']}", headers=partner)
    assert r.status_code == 204
    folder = comps.files.exports.store.folder(FIRM, cancelled["id"])
    assert [k.rsplit("/", 1)[1] for k in comps.storage.keys(folder)] == ["job.json"]
    listed = (await client.get(f"/v1/client-exports?client={CLIENT}", headers=partner)).json()
    assert [j["status"] for j in listed["items"]] == ["failed", "failed"]


async def test_a_part_over_the_limit_is_refused(client, on, comps, partner):
    comps.files.exports.s = replace(comps.settings, client_export_part_max_bytes=10)
    job = await open_export(client, partner)
    r = await client.put(
        f"/v1/client-exports/{job['id']}/parts/work", content=b'{"a": "0123456789"}',
        headers=partner,
    )  # fmt: skip
    assert r.status_code == 413
    assert r.json()["code"] == "part_too_large"
