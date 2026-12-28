"""The firm-wide export (AF27) against real PostgreSQL, S3 and NATS: who may (partners,
``client.offboard``), one archive with a folder per visible client and a manifest, the bin left
out, restricted clients left out and counted, one export per firm at a time, a run taken over after
a crash, the size cap, expiry and the decision records. The worker's clock is a fixed moment."""

from __future__ import annotations

import functools
import hashlib
import io
import json
import uuid
import zipfile
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from docscan.authz.catalogue import FIRM_ROLES
from docscan.firm.export_store import ExportStore
from docscan.firm.firm_export import folder, zip_key
from docscan.firm.firm_export_build import ArchiveWriter, FirmExportBuilder
from docscan.firm.firm_export_repository import FirmExportRepository
from docscan.firm.repository import FirmDatabase
from docscan.flags import FIRM_EXPORT, FIRM_FILES, FlagRule

from .test_firm_files import (
    CLIENT,
    FIRM,
    OTHER_FIRM,
    PARTNER,
    SECRET_CLIENT,
    if_match,
    member_headers,
    stored,
)

MOMENT = datetime(2026, 12, 1, 10, 0, tzinfo=UTC)
OTHER_PARTNER = str(uuid.UUID(int=105))


class Crash(BaseException):
    """A worker that dies mid-way: nothing of the run's own error handling sees it."""


class CrashingStorage:
    """The real storage, except that the ``after``-th ``put_stream`` dies."""

    def __init__(self, storage, after: int):
        self.storage, self.after, self.calls = storage, after, 0

    def __getattr__(self, name):
        return getattr(self.storage, name)

    def put_stream(self, key, stream, content_type):
        self.calls += 1
        if self.calls == self.after:
            raise Crash
        self.storage.put_stream(key, stream, content_type)


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_EXPORT, FlagRule(everyone=True))
    return comps


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def partner(member):
    return member(PARTNER, "partner")


def builder(comps, now: datetime = MOMENT, storage=None, **limits) -> FirmExportBuilder:
    fdb = FirmDatabase(comps.db)
    settings = replace(comps.settings, **limits)
    writer = ArchiveWriter(storage or comps.storage)
    stores = (ExportStore(comps.storage, fdb), writer)
    return FirmExportBuilder(settings, FirmExportRepository(fdb), stores, now=lambda: now)


async def start(client, headers) -> dict:
    r = await client.post("/v1/firm-exports", headers=headers)
    assert r.status_code == 202, r.text
    return r.json()


async def status(client, headers, export_id: str) -> dict:
    r = await client.get(f"/v1/firm-exports/{export_id}", headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


async def download(client, headers, export_id: str) -> zipfile.ZipFile:
    r = await client.post(f"/v1/firm-exports/{export_id}/link", headers=headers)
    assert r.status_code == 200, r.text
    assert r.json()["expiresInSeconds"] == 900
    async with httpx.AsyncClient() as raw:
        got = await raw.get(r.json()["url"])
    assert got.status_code == 200
    return zipfile.ZipFile(io.BytesIO(got.content))


async def decisions(comps) -> list[dict]:
    info = await comps.bus.js.stream_info(comps.settings.audit_stream)
    return [
        json.loads((await comps.bus.js.get_msg(comps.settings.audit_stream, seq)).data)
        for seq in range(info.state.first_seq, info.state.last_seq + 1)
    ]


def restrict(comps, client_id: str, members: list[str]) -> None:
    comps.files.access.access.client_access_changed(
        FIRM, client_id, True, members, datetime(2026, 12, 1, 10, tzinfo=UTC)
    )


async def test_every_route_is_404_while_the_flag_is_off(client, comps, partner):
    assert (await client.post("/v1/firm-exports", headers=partner)).status_code == 404
    assert (await client.get("/v1/firm-exports", headers=partner)).status_code == 404


async def test_firm_files_alone_do_not_open_the_export(client, comps, partner):
    """firm.firm_export is its own switch on top of firm.files."""
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    assert (await client.post("/v1/firm-exports", headers=partner)).status_code == 404
    assert (await client.get("/v1/firm-exports", headers=partner)).status_code == 404
    some_id = str(uuid.UUID(int=7))
    assert (await client.get(f"/v1/firm-exports/{some_id}", headers=partner)).status_code == 404
    link = await client.post(f"/v1/firm-exports/{some_id}/link", headers=partner)
    assert link.status_code == 404


async def test_only_a_partner_may_start_and_the_start_is_a_decision_record(
    client, on, comps, member, partner
):
    r = await client.post("/v1/firm-exports", headers=member())
    assert r.status_code == 403
    assert r.json()["code"] == "partner_only"
    job = await start(client, partner)
    assert job["status"] == "queued"
    assert job["requestedBy"] == PARTNER
    assert (job["clientsTotal"], job["clientsDone"], job["clientsLeftOut"]) == (0, 0, 0)
    records = [r for r in await decisions(comps) if r["resourceType"] == "firm_export"]
    assert {(r["result"], r["permission"], r["firmId"]) for r in records} == {
        ("deny", "client.offboard", FIRM),
        ("allow", "client.offboard", FIRM),
    }
    assert job["id"] in {r["resourceId"] for r in records}


async def test_a_partner_gets_one_folder_per_client_and_a_manifest(
    client, on, member, partner, sample
):
    comps = on
    mine = await stored(client, member(), sample.pdf, name="contract.pdf")
    second = await stored(client, member(), sample.pdf + b"2", name="other.pdf")
    theirs = await stored(client, member(), sample.pdf, clientId=SECRET_CLIENT, name="a.pdf")
    binned = await stored(client, member(), sample.pdf, name="binned.pdf")
    gone = await client.delete(
        f"/v1/files/{binned['id']}", headers=if_match(member(), binned["version"])
    )
    assert gone.status_code == 204
    job = await start(client, partner)
    assert job["clientsTotal"] == 2
    busy = await client.post(f"/v1/firm-exports/{job['id']}/link", headers=partner)
    assert busy.status_code == 409
    assert busy.json()["code"] == "export_queued"

    assert builder(comps).sweep().built == 1
    ready = await status(client, partner, job["id"])
    assert ready["status"] == "ready"
    assert (ready["clientsDone"], ready["fileCount"]) == (2, 3)
    assert ready["readyAt"] == "2026-12-01T10:00:00.000Z"
    assert ready["expiresAt"] == "2026-12-08T10:00:00.000Z"
    other_partner = member(OTHER_PARTNER, "partner")  # any partner of the firm may download
    zf = await download(client, other_partner, job["id"])
    manifest = json.loads(zf.read("manifest.json"))
    assert manifest["exportId"] == job["id"]
    assert manifest["generatedAt"] == "2026-12-01T10:00:00.000Z"
    assert (manifest["clientCount"], manifest["clientsLeftOut"], manifest["fileCount"]) == (2, 0, 3)
    by_client = {c["clientId"]: c for c in manifest["clients"]}
    assert set(by_client) == {CLIENT, SECRET_CLIENT}
    assert {f["id"] for f in by_client[CLIENT]["files"]} == {mine["id"], second["id"]}
    assert [f["id"] for f in by_client[SECRET_CLIENT]["files"]] == [theirs["id"]]
    assert binned["id"] not in json.dumps(manifest)
    for entry in by_client[CLIENT]["files"]:
        assert entry["path"].startswith(f"clients/{CLIENT}/files/")
        data = zf.read(entry["path"])
        assert hashlib.sha256(data).hexdigest() == entry["sha256"]
        assert len(data) == entry["size"]
    assert sorted(n for n in zf.namelist() if n != "manifest.json") == sorted(
        f["path"] for c in manifest["clients"] for f in c["files"]
    )
    # only the archive is left in the folder, and its checksum is the job's
    keys = comps.storage.keys(folder(comps.storage, FIRM, job["id"]))
    assert keys == [zip_key(comps.storage, FIRM, job["id"])]
    raw = comps.storage.get(keys[0])
    assert hashlib.sha256(raw).hexdigest() == ready["sha256"]
    assert len(raw) == ready["size"]


async def test_another_firm_never_sees_the_export(client, on, partner, token):
    job = await start(client, partner)
    other = member_headers(token, PARTNER, "partner", firm=OTHER_FIRM)
    assert (await client.get(f"/v1/firm-exports/{job['id']}", headers=other)).status_code == 404
    link = await client.post(f"/v1/firm-exports/{job['id']}/link", headers=other)
    assert link.status_code == 404
    listed = await client.get("/v1/firm-exports", headers=other)
    assert listed.json()["items"] == []


async def test_a_member_who_is_not_a_partner_cannot_poll_or_download(client, on, member, partner):
    job = await start(client, partner)
    r = await client.get(f"/v1/firm-exports/{job['id']}", headers=member())
    assert r.status_code == 403
    r = await client.post(f"/v1/firm-exports/{job['id']}/link", headers=member())
    assert r.status_code == 403
    assert r.json()["code"] == "partner_only"


async def test_a_restricted_client_the_partner_may_not_see_is_left_out_and_counted(
    client, on, member, sample, monkeypatch
):
    """Partners hold client.restricted.read today; without it the access rule leaves the client
    out, and the manifest only counts it."""
    comps, partner = on, member(PARTNER, "partner")
    bundle = FIRM_ROLES["partner"]
    narrowed = replace(bundle, permissions=bundle.permissions - {"client.restricted.read"})
    monkeypatch.setitem(FIRM_ROLES, "partner", narrowed)
    await stored(client, member(), sample.pdf, name="seen.pdf")
    hidden = await stored(client, member(), sample.pdf, clientId=SECRET_CLIENT, name="h.pdf")
    restrict(comps, SECRET_CLIENT, [])
    job = await start(client, partner)
    assert (job["clientsTotal"], job["clientsLeftOut"]) == (1, 1)
    builder(comps).sweep()
    zf = await download(client, partner, job["id"])
    manifest = json.loads(zf.read("manifest.json"))
    assert manifest["clientsLeftOut"] == 1
    assert [c["clientId"] for c in manifest["clients"]] == [CLIENT]
    assert SECRET_CLIENT not in json.dumps(manifest)
    assert hidden["id"] not in json.dumps(manifest)
    assert not [n for n in zf.namelist() if SECRET_CLIENT in n]


async def test_a_second_start_while_one_runs_is_409_with_the_running_one(
    client, on, comps, partner, member
):
    job = await start(client, partner)
    r = await client.post("/v1/firm-exports", headers=member(OTHER_PARTNER, "partner"))
    assert r.status_code == 409
    assert r.json()["code"] == "export_running"
    assert r.json()["exportId"] == job["id"]
    builder(comps).sweep()
    again = await start(client, partner)  # once ready, a new one may start
    assert again["id"] != job["id"]


async def test_a_run_that_crashes_mid_way_is_taken_over_without_duplicates(
    client, on, member, partner, sample
):
    comps = on
    await stored(client, member(), sample.pdf, name="one.pdf")
    await stored(client, member(), sample.pdf, clientId=SECRET_CLIENT, name="two.pdf")
    job = await start(client, partner)
    crashing = CrashingStorage(comps.storage, after=2)  # the first client staged, then dies
    with pytest.raises(Crash):
        builder(comps, storage=crashing).sweep()
    midway = await status(client, partner, job["id"])
    assert (midway["status"], midway["clientsDone"], midway["clientsTotal"]) == ("running", 1, 2)
    assert builder(comps).sweep().built == 0  # the lease still holds: nobody takes it over
    later = MOMENT + timedelta(seconds=comps.settings.firm_export_lease_seconds + 1)
    assert builder(comps, now=later).sweep().built == 1
    ready = await status(client, partner, job["id"])
    assert (ready["status"], ready["clientsDone"], ready["fileCount"]) == ("ready", 2, 2)
    zf = await download(client, partner, job["id"])
    names = zf.namelist()
    assert len(names) == len(set(names)) == 3
    manifest = json.loads(zf.read("manifest.json"))
    assert [c["fileCount"] for c in manifest["clients"]] == [1, 1]


async def test_a_run_that_never_finishes_fails_after_the_attempts(client, on, comps, partner):
    job = await start(client, partner)
    lease = timedelta(seconds=comps.settings.firm_export_lease_seconds + 1)
    for n in range(1, 4):  # claimed three times, dying in the assembly each time
        with pytest.raises(Crash):
            builder(
                comps, now=MOMENT + n * lease, storage=CrashingStorage(comps.storage, 1)
            ).sweep()
    assert builder(comps, now=MOMENT + 4 * lease).sweep().failed == 1
    failed = await status(client, partner, job["id"])
    assert (failed["status"], failed["failure"]) == ("failed", "build_failed")


async def test_a_run_past_its_time_limit_fails_timed_out_and_leaves_nothing(
    client, on, member, partner, sample
):
    comps = on
    await stored(client, member(), sample.pdf, name="one.pdf")
    await stored(client, member(), sample.pdf, clientId=SECRET_CLIENT, name="two.pdf")
    job = await start(client, partner)
    crashing = CrashingStorage(comps.storage, after=2)  # the first client staged, then dies
    with pytest.raises(Crash):
        builder(comps, storage=crashing).sweep()
    limit = comps.settings.firm_export_lease_seconds + 1  # shorter than the time already run
    later = MOMENT + timedelta(seconds=comps.settings.firm_export_lease_seconds + 2)
    assert builder(comps, now=later, firm_export_max_run_seconds=limit).sweep().failed == 1
    failed = await status(client, partner, job["id"])
    assert (failed["status"], failed["failure"]) == ("failed", "timed_out")
    assert comps.storage.keys(folder(comps.storage, FIRM, job["id"])) == []


async def test_an_export_over_the_cap_fails_too_large_and_leaves_nothing(
    client, on, member, partner, sample
):
    comps = on
    await stored(client, member(), sample.pdf, name="one.pdf")
    await stored(client, member(), sample.pdf, name="two.pdf")
    job = await start(client, partner)
    assert builder(comps, firm_export_max_files=1).sweep().failed == 1
    failed = await status(client, partner, job["id"])
    assert (failed["status"], failed["failure"]) == ("failed", "too_large")
    assert comps.storage.keys(folder(comps.storage, FIRM, job["id"])) == []
    size_job = await start(client, partner)
    assert builder(comps, firm_export_max_bytes=len(sample.pdf)).sweep().failed == 1
    assert (await status(client, partner, size_job["id"]))["failure"] == "too_large"


async def test_a_ready_export_expires_and_its_archive_is_deleted(
    client, on, member, partner, sample
):
    comps = on
    await stored(client, member(), sample.pdf, name="one.pdf")
    job = await start(client, partner)
    builder(comps).sweep()
    key = zip_key(comps.storage, FIRM, job["id"])
    assert comps.storage.exists(key)
    assert builder(comps, now=MOMENT + timedelta(days=6)).sweep().expired == 0
    assert builder(comps, now=MOMENT + timedelta(days=7)).sweep().expired == 1
    after = await status(client, partner, job["id"])
    assert after["status"] == "expired"
    assert not comps.storage.exists(key)
    r = await client.post(f"/v1/firm-exports/{job['id']}/link", headers=partner)
    assert r.status_code == 409
    assert r.json()["code"] == "export_expired"


async def test_each_poll_and_download_is_a_decision_record_with_ids_only(
    client, on, member, partner, sample
):
    comps = on
    await stored(client, member(), sample.pdf, name="one.pdf")
    job = await start(client, partner)
    builder(comps).sweep()
    await status(client, partner, job["id"])
    await download(client, partner, job["id"])
    records = [
        r for r in await decisions(comps)
        if r["resourceType"] == "firm_export" and r["resourceId"] == job["id"]
    ]  # fmt: skip
    assert len(records) == 3  # start, poll, link
    assert {(r["result"], r["subject"], r["firmId"]) for r in records} == {("allow", PARTNER, FIRM)}
    assert "one.pdf" not in json.dumps(records)
