"""Firm files (AX11) against real PostgreSQL, S3 and NATS: the record pattern, firm scoping with
row-level security, decisions for members and portal contacts, the flag and the event."""

from __future__ import annotations

import functools
import json
import uuid

import httpx
import psycopg
import pytest

from docscan.clients.malware import MalwareGate, Verdict
from docscan.firm.config import build_access_follower
from docscan.flags import FIRM_FILES, MALWARE_SCAN, FlagRule

from .conftest import auth

FIRM = str(uuid.UUID(int=1))
OTHER_FIRM = str(uuid.UUID(int=2))
CLIENT = str(uuid.UUID(int=11))
SECRET_CLIENT = str(uuid.UUID(int=12))
ENTITY = str(uuid.UUID(int=21))
ACCOUNTANT, PARTNER, READER, CONTACT = (str(uuid.UUID(int=n)) for n in (101, 102, 103, 104))


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    return comps


def member_headers(
    token, sub: str = ACCOUNTANT, role: str = "accountant", firm: str = FIRM
) -> dict:
    return auth(token(sub, ws=firm, ws_roles=[role], amr=["pwd", "otp"], scope=None))


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


@pytest.fixture
def contact(token):
    return auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))


def body(**over) -> dict:
    return {
        "clientId": CLIENT,
        "entityId": ENTITY,
        "year": 2026,
        "kind": "bank_statements",
        "period": "2026-11",
        "name": "statement-november.pdf",
        "contentType": "application/pdf",
        **over,
    }


async def create(client, headers, data: bytes, key: str | None = None, **over) -> httpx.Response:
    payload = body(size=len(data), **over)
    h = {**headers, "Idempotency-Key": key or str(uuid.uuid4())}
    return await client.post("/v1/files", json=payload, headers=h)


async def put_bytes(created: dict, data: bytes) -> None:
    upload = created["upload"]
    async with httpx.AsyncClient() as raw:
        r = await raw.put(upload["uploadUrl"], content=data, headers=upload["headers"])
    assert r.status_code in (200, 201, 204), r.text


async def stored(client, headers, data: bytes, **over) -> dict:
    """create -> PUT -> complete; the record after complete."""
    r = await create(client, headers, data, **over)
    assert r.status_code == 201, r.text
    await put_bytes(r.json(), data)
    done = await client.post(f"/v1/files/{r.json()['id']}/complete", headers=headers)
    assert done.status_code == 200, done.text
    return done.json()


def if_match(headers: dict, version: int) -> dict:
    return {**headers, "If-Match": f'"{version}"'}


async def test_the_routes_answer_404_while_the_flag_is_off(client, member):
    r = await client.get("/v1/files", headers=member())
    assert r.status_code == 404
    assert r.json()["code"] == "not_found"


async def test_a_ws_without_ws_roles_is_a_solo_workspace_not_a_firm(client, on, token, comps):
    """The flag is on for everyone, yet a token with ws and no ws_roles reaches no firm file (404)."""
    solo = auth(token(ACCOUNTANT, ws=FIRM, scope=None))
    none = auth(token(ACCOUNTANT, scope=None))
    for headers in (solo, none):
        assert (await client.get("/v1/files", headers=headers)).status_code == 404
        assert (await create(client, headers, b"%PDF-1.4")).status_code == 404
        assert (await client.get(f"/v1/files/{uuid.uuid4()}", headers=headers)).status_code == 404


async def test_upload_ticket_complete_read_and_list(client, on, member, sample):
    key = str(uuid.uuid4())
    r = await create(client, member(), sample.pdf, key=key)
    assert r.status_code == 201, r.text
    created = r.json()
    assert created["status"]["key"] == "uploading"
    assert created["upload"]["uploadUrl"]
    assert r.headers["ETag"] == '"1"'
    assert r.headers["Location"] == f"/v1/files/{created['id']}"
    again = await create(client, member(), sample.pdf, key=key)
    assert again.json()["id"] == created["id"]  # a retry gives the same file
    other_body = await create(client, member(), sample.pdf, key=key, name="other.pdf")
    assert other_body.status_code == 422
    assert other_body.json()["code"] == "idempotency_key_reused"

    await put_bytes(created, sample.pdf)
    done = (await client.post(f"/v1/files/{created['id']}/complete", headers=member())).json()
    assert done["status"] == {"key": "received", "tone": "info"}
    assert done["data"]["pageCount"] == 1
    assert done["data"]["folder"] == "2026/bank_statements"
    assert done["firmId"] == FIRM
    assert done["type"] == "file"
    assert done["lock"] is None
    assert {a["key"] for a in done["actions"]} >= {"check", "edit", "delete"}

    got = await client.get(f"/v1/files/{created['id']}", headers=member())
    assert got.status_code == 200
    assert got.headers["ETag"] == '"2"'
    content = await client.get(f"/v1/files/{created['id']}/content", headers=member())
    assert content.content == sample.pdf
    assert content.headers["content-type"] == "application/pdf"

    page = (await client.get(f"/v1/files?client={CLIENT}&year=2026", headers=member())).json()
    assert [i["id"] for i in page["items"]] == [created["id"]]
    assert page["nextCursor"] is None
    assert page["counts"] == {"received": 1}
    assert page["folders"] == [{"year": 2026, "kind": "bank_statements", "count": 1}]


async def test_paging_with_a_cursor(client, on, member, sample):
    made = [await stored(client, member(), sample.pdf, name=f"f{n}.pdf") for n in range(3)]
    # the list is ordered by (createdAt, id) newest first: take the expectation from what the
    # server stamped, not from the order of the calls (a stepped clock must not fail the test)
    newest_first = sorted(made, key=lambda f: (f["createdAt"], f["id"]), reverse=True)
    ids = [f["id"] for f in reversed(newest_first)]
    first = (await client.get("/v1/files?limit=2", headers=member())).json()
    assert [i["id"] for i in first["items"]] == ids[:0:-1]
    assert first["nextCursor"]
    second = (
        await client.get(f"/v1/files?limit=2&cursor={first['nextCursor']}", headers=member())
    ).json()
    assert [i["id"] for i in second["items"]] == [ids[0]]
    assert second["nextCursor"] is None
    assert "counts" not in second
    bad = await client.get("/v1/files?cursor=nonsense", headers=member())
    assert bad.status_code == 400
    assert bad.json()["code"] == "invalid_cursor"


async def test_a_file_without_kind_waits_to_be_sorted(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, kind=None)
    assert f["status"]["key"] == "to_sort"
    assert f["data"]["folder"] == "2026/to_sort"
    url = f"/v1/files/{f['id']}"
    r = await client.post(
        f"{url}/transitions", json={"to": "received"}, headers=if_match(member(), f["version"])
    )
    assert r.status_code == 422
    assert r.json()["code"] == "kind_required"
    missing = await client.patch(url, json={"kind": "payroll"}, headers=member())
    assert missing.status_code == 428
    assert missing.json()["code"] == "if_match_required"
    stale = await client.patch(url, json={"kind": "payroll"}, headers=if_match(member(), 9))
    assert stale.status_code == 409
    assert stale.json()["currentVersion"] == f["version"]
    moved = await client.patch(
        url,
        json={"kind": "payroll", "name": "payroll-november.pdf", "source": "ignored"},
        headers={
            **if_match(member(), f["version"]),
            "Content-Type": "application/merge-patch+json",
        },
    )
    assert moved.status_code == 200, moved.text
    assert moved.json()["status"]["key"] == "received"
    assert moved.json()["data"]["folder"] == "2026/payroll"
    history = (await client.get(f"{url}/history", headers=member())).json()["items"]
    assert [(h["kind"], h.get("to")) for h in history] == [
        ("transition", "received"),
        ("edited", None),
        ("transition", "to_sort"),
        ("created", "uploading"),
    ]
    assert history[1]["changes"] == ["kind", "name"]
    assert history[1]["actorId"] == ACCOUNTANT


async def test_booked_files_are_locked_until_reopened(client, on, member, sample):
    f = await stored(client, member(), sample.pdf)
    url = f"/v1/files/{f['id']}"
    for to in ("reviewed", "booked"):
        r = await client.post(
            f"{url}/transitions", json={"to": to}, headers=if_match(member(), f["version"])
        )
        assert r.status_code == 200, r.text
        f = r.json()
    assert f["lock"]["reason"] == "file_booked"
    assert f["lock"]["since"]
    assert [a["key"] for a in f["actions"]] == ["reopen"]
    edit = await client.patch(url, json={"name": "x.pdf"}, headers=if_match(member(), f["version"]))
    assert edit.status_code == 409
    assert edit.json()["lockReason"] == "file_booked"
    gone = await client.delete(url, headers=if_match(member(), f["version"]))
    assert gone.status_code == 409
    assert gone.json()["code"] == "record_locked"
    wrong = await client.post(
        f"{url}/transitions", json={"to": "received"}, headers=if_match(member(), f["version"])
    )
    assert wrong.status_code == 409
    assert wrong.json()["code"] == "transition_not_allowed"
    f = (
        await client.post(
            f"{url}/transitions", json={"to": "reviewed"}, headers=if_match(member(), f["version"])
        )
    ).json()
    assert f["lock"] is None
    assert (await client.delete(url, headers=if_match(member(), f["version"]))).status_code == 204
    assert (await client.get("/v1/files", headers=member())).json()["items"] == []
    binned = (await client.get("/v1/files?deleted=true", headers=member())).json()["items"]
    assert [b["id"] for b in binned] == [f["id"]]
    assert binned[0]["data"]["deletedAt"]


async def test_another_firm_sees_nothing_and_row_level_security_holds(
    client, on, comps, member, sample
):
    f = await stored(client, member(), sample.pdf)
    other = member(firm=OTHER_FIRM)
    assert (await client.get(f"/v1/files/{f['id']}", headers=other)).status_code == 404
    assert (await client.get("/v1/files", headers=other)).json()["items"] == []
    with psycopg.connect(comps.settings.database_url) as c:
        c.execute(f'set search_path to "{comps.settings.db_schema}"')
        assert c.execute("select count(*) from firm_file").fetchone()[0] == 0  # no firm bound
        c.execute("select set_config('app.firm_id', %s, false)", (OTHER_FIRM,))
        assert c.execute("select count(*) from firm_file").fetchone()[0] == 0
        c.execute("select set_config('app.firm_id', %s, false)", (FIRM,))
        assert c.execute("select count(*) from firm_file").fetchone()[0] == 1


async def test_restricted_clients_are_404_for_members_not_assigned(
    client, on, comps, member, sample
):
    f = await stored(client, member(), sample.pdf, clientId=SECRET_CLIENT)
    follower = build_access_follower(comps.settings, comps.db)
    event = {
        "firmId": FIRM,
        "clientId": SECRET_CLIENT,
        "restricted": True,
        "memberIds": [],
        "occurredAt": "2026-12-01T10:00:00Z",
    }
    assert follower.handle("practice.client.access_changed.v1", json.dumps(event).encode())
    r = await client.get(f"/v1/files/{f['id']}", headers=member())
    assert r.status_code == 404
    assert r.json()["code"] == "not_found"
    assert (await client.get("/v1/files", headers=member())).json()["items"] == []
    partner = member(PARTNER, "partner")
    assert (await client.get(f"/v1/files/{f['id']}", headers=partner)).status_code == 200
    assert len((await client.get("/v1/files", headers=partner)).json()["items"]) == 1


async def test_roles_second_factor_and_deactivation(client, on, member, token, sample):
    comps = on
    f = await stored(client, member(), sample.pdf)
    url = f"/v1/files/{f['id']}"
    reader = member(READER, "read-only")
    read = (await client.get(url, headers=reader)).json()
    assert read["actions"] == []
    r = await client.patch(url, json={"name": "x.pdf"}, headers=if_match(reader, f["version"]))
    assert r.status_code == 403
    assert r.json()["code"] == "permission_missing"
    no_otp = auth(token(ACCOUNTANT, ws=FIRM, ws_roles=["accountant"], amr=["pwd"], scope=None))
    r = await client.get(url, headers=no_otp)
    assert r.status_code == 403
    assert r.json()["code"] == "second_factor_required"
    follower = build_access_follower(comps.settings, comps.db)
    gone = {
        "firmId": FIRM,
        "userId": ACCOUNTANT,
        "memberId": str(uuid.uuid4()),
        "occurredAt": "2026-12-01T10:00:00Z",
    }
    assert follower.handle("identity.member.deactivated.v1", json.dumps(gone).encode())
    r = await client.get(url, headers=member())
    assert r.status_code == 403
    assert r.json()["code"] == "member_inactive"
    assert not follower.handle("identity.member.deactivated.v1", b"{not json")
    assert not follower.handle("identity.member.deactivated.v1", b'{"firmId": "x"}')
    assert not follower.handle("practice.client.status_changed.v1", b"{}")


def _portal(
    comps, rights: list[str], active: bool = True, at: str = "2026-12-01T10:00:00Z"
) -> None:
    grant = {
        "occurredAt": at,
        "firmId": FIRM,
        "portalAccessId": str(uuid.UUID(int=500)),
        "clientId": CLIENT,
        "contactId": str(uuid.uuid4()),
        "accountId": CONTACT,
        "active": active,
        "rights": rights,
        "entityIds": [],
    }
    follower = build_access_follower(comps.settings, comps.db)
    assert follower.handle("practice.portal.access_changed.v1", json.dumps(grant).encode())


def _send(comps, subject: str, at: str, **fields: object) -> None:
    """An access event of this firm, as its follower gets it."""
    payload = {"firmId": FIRM, "occurredAt": at, **fields}
    follower = build_access_follower(comps.settings, comps.db)
    assert follower.handle(subject, json.dumps(payload).encode())


async def test_an_access_event_that_comes_late_changes_nothing(client, on, member, contact, sample):
    """A failed event is retried after newer ones were applied: it must not give access back."""
    comps = on
    early, late = "2026-12-01T10:00:00Z", "2026-12-01T10:05:00Z"

    f = await stored(client, member(), sample.pdf, clientId=SECRET_CLIENT, shared=True)
    url = f"/v1/files/{f['id']}"
    access = "practice.client.access_changed.v1"
    _send(comps, access, late, clientId=SECRET_CLIENT, restricted=True, memberIds=[])
    _send(comps, access, early, clientId=SECRET_CLIENT, restricted=False, memberIds=[])
    assert (await client.get(url, headers=member())).status_code == 404

    _portal(comps, ["upload"], active=False, at=late)
    _portal(comps, ["upload"], at=early)
    assert (await create(client, contact, sample.pdf)).status_code == 404

    _send(comps, "identity.member.deactivated.v1", late, userId=ACCOUNTANT)
    _send(comps, "identity.member.joined.v1", early, userId=ACCOUNTANT)
    listed = await client.get("/v1/files", headers=member())
    assert listed.json()["code"] == "member_inactive"
    _send(comps, "identity.member.joined.v1", "2026-12-01T10:06:00Z", userId=ACCOUNTANT)
    assert (await client.get("/v1/files", headers=member())).status_code == 200


async def test_portal_contacts_upload_only_with_portal_upload(client, on, member, contact, sample):
    comps = on
    r = await create(client, contact, sample.pdf)
    assert r.status_code == 404  # no portal access to that client
    _portal(comps, [])
    r = await create(client, contact, sample.pdf)
    assert r.status_code == 403
    assert r.json()["code"] == "permission_missing"
    _portal(comps, ["upload"])
    mine = await stored(client, contact, sample.pdf, source="email", shared=False)
    assert mine["data"]["source"] == "portal"
    assert mine["data"]["shared"] is True
    assert mine["data"]["uploadedBy"] == CONTACT
    assert mine["actions"] == []

    private = await stored(client, member(), sample.pdf, name="private.pdf")
    shared = await stored(client, member(), sample.pdf, name="shared.pdf", shared=True)
    assert (await client.get(f"/v1/files/{private['id']}", headers=contact)).status_code == 404
    assert (await client.get(f"/v1/files/{shared['id']}", headers=contact)).status_code == 200
    listed = (await client.get(f"/v1/files?client={CLIENT}", headers=contact)).json()["items"]
    assert {i["id"] for i in listed} == {mine["id"], shared["id"]}
    r = await client.patch(
        f"/v1/files/{shared['id']}", json={"name": "x.pdf"}, headers=if_match(contact, 2)
    )
    assert r.status_code == 403
    _portal(comps, ["upload"], active=False)
    assert (await client.get(f"/v1/files/{shared['id']}", headers=contact)).status_code == 404


async def test_a_requested_item_publishes_document_received(client, on, comps, member, sample):
    item = str(uuid.uuid4())
    f = await stored(client, member(), sample.pdf, requestItemId=item)
    sub = await comps.bus.js.pull_subscribe(
        comps.settings.event_subject("received"), stream=comps.settings.stream
    )
    [msg] = await sub.fetch(1, timeout=5)
    event = json.loads(msg.data)
    assert event["documentId"] == f["id"]
    assert event["requestItemId"] == item
    assert event["firmId"] == FIRM
    assert event["clientId"] == CLIENT
    assert event["schemaVersion"] == 1
    assert set(event) == {
        "schemaVersion", "eventId", "occurredAt", "firmId", "actorId", "documentId",
        "requestItemId", "clientId",
    }  # fmt: skip


async def test_bytes_that_are_not_the_declared_file_are_rejected(client, on, member):
    data = b"not a pdf at all" * 10
    r = await create(client, member(), data)
    await put_bytes(r.json(), data)
    done = await client.post(f"/v1/files/{r.json()['id']}/complete", headers=member())
    assert done.status_code == 422
    assert done.json()["code"] == "unsupported_file_type"
    again = await client.post(f"/v1/files/{r.json()['id']}/complete", headers=member())
    assert again.status_code == 422
    early = await create(client, member(), data)
    r = await client.post(f"/v1/files/{early.json()['id']}/complete", headers=member())
    assert r.status_code == 409
    assert r.json()["code"] == "upload_missing"


async def test_decisions_are_recorded_with_the_firm(client, on, comps, member, sample):
    f = await stored(client, member(), sample.pdf)
    await client.get(f"/v1/files/{f['id']}", headers=member(READER, "read-only"))
    info = await comps.bus.js.stream_info(comps.settings.audit_stream)
    records = [
        json.loads((await comps.bus.js.get_msg(comps.settings.audit_stream, seq)).data)
        for seq in range(info.state.first_seq, info.state.last_seq + 1)
    ]
    files = [r for r in records if r["resourceType"] == "file"]
    assert files
    assert all(r["firmId"] == FIRM for r in files)
    assert ("client.read", "allow", "member", "read-only") in {
        (r["permission"], r["result"], r["relationship"], r["bundle"]) for r in files
    }


async def _search_events(comps, name: str) -> list[dict]:
    """Every message of ``search.doc.<name>.v1`` the test's stream holds so far."""
    js, stream = comps.bus.js, comps.settings.search_stream
    state = (await js.stream_info(stream)).state
    messages = [await js.get_msg(stream, seq) for seq in range(state.first_seq, state.last_seq + 1)]
    subject = comps.settings.search_subject(name)
    return [json.loads(m.data) for m in messages if m.subject == subject]


async def test_the_search_feed_names_a_file_on_complete_and_rename_and_forgets_it_in_the_bin(
    client, on, comps, member, sample
):
    f = await stored(client, member(), sample.pdf, note="private note")
    r = await client.patch(
        f"/v1/files/{f['id']}",
        json={"name": "renamed.pdf"},
        headers=if_match(member(), f["version"]),
    )
    assert r.status_code == 200, r.text
    upserted = [e for e in await _search_events(comps, "upserted") if e["docId"] == f["id"]]
    assert [e["label"] for e in upserted] == ["statement-november.pdf", "renamed.pdf"]
    first = upserted[0]
    assert first["docType"] == "file"
    assert first["firmId"] == FIRM
    assert first["clientId"] == CLIENT
    assert first["state"] == "received"
    assert first["schemaVersion"] == 1
    assert "private note" not in json.dumps(upserted)
    assert "storage" not in json.dumps(upserted)

    gone = await client.delete(
        f"/v1/files/{f['id']}", headers=if_match(member(), r.json()["version"])
    )
    assert gone.status_code == 204
    [removed] = [e for e in await _search_events(comps, "removed") if e["docId"] == f["id"]]
    assert "label" not in removed
    assert removed["docType"] == "file"


async def test_firm_files_pass_the_same_upload_hardening(client, on, comps, member, sample):
    """P08: name and size at create (413), malware scan before parsing at complete."""
    r = await client.post(
        "/v1/files",
        json=body(size=21 * 1024 * 1024),
        headers={**member(), "Idempotency-Key": str(uuid.uuid4())},
    )
    assert r.status_code == 413
    assert r.json()["code"] == "file_too_large"
    r = await create(client, member(), sample.pdf, name="statement.html")
    assert r.status_code == 422
    assert r.json()["code"] == "unsupported_content_type"
    comps.flags.set_rule(MALWARE_SCAN, FlagRule(everyone=True))
    comps.files.uploads.malware = MalwareGate(comps.flags, _Infected())
    r = await create(client, member(), sample.pdf)
    await put_bytes(r.json(), sample.pdf)
    done = await client.post(f"/v1/files/{r.json()['id']}/complete", headers=member())
    assert done.status_code == 422
    assert done.json()["code"] == "malware_detected"


class _Infected:
    def scan(self, data: bytes) -> Verdict:
        return Verdict("Win.Test.EICAR_HDB-1")
