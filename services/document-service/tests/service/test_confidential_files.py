"""Confidential firm files (V23, no tipping-off, ЗМИП чл. 80 [verify]) against real PostgreSQL, S3
and NATS: a confidential file cannot be shared, disappears for a portal contact (read, content,
list, counts, their own upload too), is left out of the client export (not the firm's own), and a
contact never gets the firm's note. Made-up names only."""

from __future__ import annotations

import functools
import json
import uuid

import pytest

from docscan.firm.export_store import ExportStore
from docscan.firm.repository import FirmDatabase
from docscan.flags import FIRM_DATA_PROTECTION, FIRM_FILES, FlagRule

from .conftest import auth
from .test_client_export import download, open_export, send_parts, sweep
from .test_firm_files import (
    CLIENT,
    CONTACT,
    FIRM,
    PARTNER,
    READER,
    _portal,
    if_match,
    member_headers,
    stored,
)

NOTE = "firm remark"


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_DATA_PROTECTION, FlagRule(everyone=True))
    return comps


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def contact(token):
    return auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))


async def mark(client, headers, file_id: str, reason: str | None = None, **extra):
    body = {} if reason is None else {"reason": reason}
    return await client.post(
        f"/v1/files/{file_id}/confidential", json=body, headers={**headers, **extra}
    )


async def test_a_member_marks_a_file_confidential_and_it_is_unshared(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, shared=True, note=NOTE)
    assert f["data"]["confidential"] is False
    r = await mark(client, member(), f["id"])
    assert r.status_code == 200, r.text
    marked = r.json()
    assert r.headers["ETag"] == f'"{marked["version"]}"'
    assert marked["data"]["confidential"] is True
    assert marked["data"]["confidentialReason"] == "firm"
    assert marked["data"]["shared"] is False
    assert marked["data"]["visibility"] == "internal"
    assert marked["data"]["note"] == NOTE  # the firm still sees its note
    again = await mark(client, member(), f["id"])
    assert again.json()["version"] == marked["version"]  # idempotent: nothing written
    history = (await client.get(f"/v1/files/{f['id']}/history", headers=member())).json()
    assert history["items"][0]["changes"] == ["confidential", "shared"]
    stale = await mark(client, member(), f["id"], **if_match({}, 1))
    assert stale.status_code == 409
    assert stale.json()["code"] == "record_changed"


async def test_a_confidential_file_cannot_be_shared(client, on, member, sample):
    f = await stored(client, member(), sample.pdf)
    marked = (await mark(client, member(), f["id"])).json()
    r = await client.patch(
        f"/v1/files/{f['id']}", json={"shared": True}, headers=if_match(member(), marked["version"])
    )
    assert r.status_code == 409
    assert r.json()["code"] == "file_confidential"
    renamed = await client.patch(
        f"/v1/files/{f['id']}",
        json={"name": "x.pdf"},
        headers=if_match(member(), marked["version"]),
    )
    assert renamed.status_code == 200  # other edits still work


async def test_aml_evidence_outranks_a_mark_and_stays_confidential(client, on, member, sample):
    f = await stored(client, member(), sample.pdf)
    firm = (await mark(client, member(), f["id"])).json()
    evidence = (await mark(client, member(), f["id"], "aml_evidence")).json()
    assert evidence["data"]["confidentialReason"] == "aml_evidence"
    lower = (await mark(client, member(), f["id"], "firm")).json()
    assert lower["data"]["confidentialReason"] == "aml_evidence"
    assert lower["version"] == evidence["version"] > firm["version"]
    url = f"/v1/files/{f['id']}/confidential"
    missing = await client.delete(url, headers=member())
    assert missing.status_code == 428
    kept = await client.delete(url, headers=if_match(member(), evidence["version"]))
    assert kept.status_code == 409
    assert kept.json()["code"] == "confidential_evidence"


async def test_a_members_mark_can_be_taken_away_and_the_file_stays_unshared(
    client, on, member, sample
):
    f = await stored(client, member(), sample.pdf, shared=True)
    marked = (await mark(client, member(), f["id"])).json()
    url = f"/v1/files/{f['id']}/confidential"
    r = await client.delete(url, headers=if_match(member(), marked["version"]))
    assert r.status_code == 200, r.text
    assert r.json()["data"]["confidential"] is False
    assert "confidentialReason" not in r.json()["data"]
    assert r.json()["data"]["shared"] is False


async def test_a_reader_or_a_contact_cannot_mark(client, on, member, contact, sample):
    _portal(on, ["upload"])
    f = await stored(client, member(), sample.pdf, shared=True)
    reader = await mark(client, member(READER, "read-only"), f["id"])
    assert reader.status_code == 403
    by_contact = await mark(client, contact, f["id"])
    assert by_contact.status_code == 404
    unknown = await mark(client, member(), str(uuid.uuid4()))
    assert unknown.status_code == 404


async def test_a_portal_contact_never_sees_a_confidential_file_or_a_note(
    client, on, member, contact, sample
):
    _portal(on, ["upload"])
    shared = await stored(client, member(), sample.pdf, name="shared.pdf", shared=True, note=NOTE)
    secret = await stored(client, member(), sample.pdf, name="secret.pdf", shared=True)
    own = await stored(client, contact, sample.pdf, name="own.pdf")
    for f in (secret, own):
        assert (await mark(client, member(), f["id"])).status_code == 200

    page = await client.get(f"/v1/files?client={CLIENT}", headers=contact)
    assert page.status_code == 200
    assert [i["id"] for i in page.json()["items"]] == [shared["id"]]
    assert page.json()["counts"] == {"received": 1}
    assert sum(f["count"] for f in page.json()["folders"]) == 1
    for item in page.json()["items"]:
        assert not {"note", "confidential", "confidentialReason", "sorting"} & set(item["data"])
    assert NOTE not in page.text
    one = await client.get(f"/v1/files/{shared['id']}", headers=contact)
    assert one.status_code == 200
    assert "note" not in one.json()["data"]
    for f in (secret, own):
        for path in ("", "/content", "/history"):
            r = await client.get(f"/v1/files/{f['id']}{path}", headers=contact)
            assert r.status_code == 404, path
            assert r.json()["code"] == "not_found"
    members = (await client.get(f"/v1/files?client={CLIENT}", headers=member())).json()
    assert len(members["items"]) == 3  # the firm still has all of them


async def test_a_contacts_history_has_no_firm_comment_or_firm_field(
    client, on, member, contact, sample
):
    _portal(on, ["upload"])
    f = await stored(client, member(), sample.pdf, shared=True)
    edited = await client.patch(
        f"/v1/files/{f['id']}", json={"note": NOTE, "name": "renamed.pdf"},
        headers=if_match(member(), f["version"]),
    )  # fmt: skip
    moved = await client.post(
        f"/v1/files/{f['id']}/transitions",
        json={"to": "unreadable", "input": {"comment": NOTE}},
        headers=if_match(member(), edited.json()["version"]),
    )
    assert moved.status_code == 200, moved.text
    lines = (await client.get(f"/v1/files/{f['id']}/history", headers=contact)).json()["items"]
    assert NOTE not in json.dumps(lines)
    assert lines[1]["changes"] == ["name"]
    firm_lines = (await client.get(f"/v1/files/{f['id']}/history", headers=member())).json()
    assert firm_lines["items"][0]["note"] == NOTE


async def test_the_client_export_leaves_confidential_files_out_and_the_firm_export_keeps_them(
    client, on, member, sample
):
    comps = on
    partner = member(PARTNER, "partner")
    kept = await stored(client, member(), sample.pdf, name="kept.pdf")
    secret = await stored(client, member(), sample.pdf, name="secret.pdf")
    assert (await mark(client, member(), secret["id"], "aml_evidence")).status_code == 200

    job = await open_export(client, partner)
    await send_parts(client, partner, job["id"])
    assert (await client.post(f"/v1/client-exports/{job['id']}/build", headers=partner)).is_success
    sweep(comps)
    ready = (await client.get(f"/v1/client-exports/{job['id']}", headers=partner)).json()
    assert ready["fileCount"] == 1
    zf = await download(client, partner, job["id"])
    manifest = json.loads(zf.read("manifest.json"))
    assert [f["id"] for f in manifest["files"]] == [kept["id"]]
    assert secret["id"] not in json.dumps(manifest)
    assert not [n for n in zf.namelist() if "secret" in n]

    store = ExportStore(comps.storage, FirmDatabase(comps.db))
    firm_own = {str(r["id"]) for r in store.client_files(FIRM, CLIENT)}
    assert firm_own == {kept["id"], secret["id"]}  # the firm's own export (AF27) keeps them
