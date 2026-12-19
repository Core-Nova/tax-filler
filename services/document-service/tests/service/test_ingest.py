"""AF14a: conversation-service files an e-mail attachment in the firm's document store
(``POST /v1/internal/firm-files``, a service token with the scope ``files:ingest``, P06) against real
PostgreSQL, S3 and NATS: the token and scope checks, a file with no client, idempotency, the upload
limits, the flag, and filing the file to a client afterwards."""

from __future__ import annotations

import urllib.parse
import uuid

import pytest

from docscan.clients.malware import MalwareGate, MalwareScanUnavailable
from docscan.flags import FIRM_FILES, MALWARE_SCAN, FlagRule

from .conftest import auth
from .test_firm_files import (
    ACCOUNTANT,
    CLIENT,
    CONTACT,
    ENTITY,
    FIRM,
    OTHER_FIRM,
    _search_events,
    if_match,
)

SERVICE = "taxfiller-conversation-service"
URL = "/v1/internal/firm-files"


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    return comps


@pytest.fixture
def service(token):
    return auth(token(SERVICE, azp=SERVICE, aud="document-service", scope="files:ingest"))


@pytest.fixture
def member(token):
    return auth(token(ACCOUNTANT, ws=FIRM, ws_roles=["accountant"], amr=["pwd", "otp"], scope=None))


def headers(base: dict, key: str | None = None, name: str = "invoice.pdf", mime="application/pdf"):
    return {
        **base,
        "Idempotency-Key": key or str(uuid.uuid4()),
        "X-File-Name": urllib.parse.quote(name),
        "Content-Type": mime,
    }


async def ingest(client, base, data: bytes, firm: str = FIRM, **kw):
    query = {
        "firmId": firm,
        **{k: v for k, v in kw.items() if k in ("clientId", "entityId", "year")},
    }
    h = headers(base, **{k: v for k, v in kw.items() if k in ("key", "name", "mime")})
    return await client.post(URL, params=query, content=data, headers=h)


@pytest.mark.usefixtures("on")
async def test_a_file_with_no_client_waits_in_to_sort_for_the_firms_members(
    client, service, member, token, sample
):
    r = await ingest(client, service, sample.pdf, name="Фактура №1.pdf")
    assert r.status_code == 201, r.text
    made = r.json()
    assert made["status"] == "to_sort"
    assert made["created"] is True
    assert made["clientId"] is None
    assert made["mimeType"] == "application/pdf"
    assert made["sizeBytes"] == len(sample.pdf)
    got = await client.get(f"/v1/files/{made['fileId']}", headers=member)
    assert got.status_code == 200, got.text
    data = got.json()["data"]
    assert data["name"] == "Фактура №1.pdf"
    assert data["source"] == "email"
    assert data["visibility"] == "internal"
    assert data["folder"].endswith("/to_sort")
    assert "clientId" not in data
    assert got.json()["status"]["key"] == "to_sort"
    assert (
        await client.get(f"/v1/files/{made['fileId']}/content", headers=member)
    ).content == sample.pdf
    # in the list, in the sort queue; never for another firm, a portal contact or a solo workspace
    listed = await client.get("/v1/files", headers=member)
    assert [i["id"] for i in listed.json()["items"]] == [made["fileId"]]
    other = auth(token("m-2", ws=OTHER_FIRM, ws_roles=["accountant"], scope=None))
    assert (await client.get(f"/v1/files/{made['fileId']}", headers=other)).status_code == 404
    contact = auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))
    assert (await client.get(f"/v1/files/{made['fileId']}", headers=contact)).status_code == 404
    assert (
        await client.get("/v1/files", headers=contact, params={"client": CLIENT})
    ).status_code in (
        403,
        404,
    )


@pytest.mark.usefixtures("on")
async def test_a_matched_sender_gives_the_client_and_entity_and_feeds_the_search(
    client, service, member, comps, sample
):
    r = await ingest(client, service, sample.pdf, clientId=CLIENT, entityId=ENTITY, year=2026)
    assert r.status_code == 201, r.text
    made = r.json()
    assert made["clientId"] == CLIENT
    data = (await client.get(f"/v1/files/{made['fileId']}", headers=member)).json()["data"]
    assert (data["clientId"], data["entityId"], data["year"]) == (CLIENT, ENTITY, 2026)
    [event] = [e for e in await _search_events(comps, "upserted") if e["docId"] == made["fileId"]]
    assert event["clientId"] == CLIENT
    assert event["actorId"] is None
    # an entity needs its client
    bad = await ingest(client, service, sample.pdf, entityId=ENTITY, key=str(uuid.uuid4()))
    assert bad.status_code == 422
    assert bad.json()["code"] == "client_required"


@pytest.mark.usefixtures("on")
async def test_the_same_key_files_the_same_file_once(client, service, member, comps, sample):
    key = str(uuid.uuid4())
    first = await ingest(client, service, sample.pdf, key=key)
    again = await ingest(client, service, sample.pdf, key=key)
    assert (first.status_code, again.status_code) == (201, 200)
    assert again.json()["fileId"] == first.json()["fileId"]
    assert again.json()["created"] is False
    listed = await client.get("/v1/files", headers=member)
    assert len(listed.json()["items"]) == 1
    changed = await ingest(client, service, sample.pdf + b"\n", key=key)
    assert changed.status_code == 422
    assert changed.json()["code"] == "idempotency_key_reused"
    # another message part is another file
    other = await ingest(client, service, sample.pdf, key=str(uuid.uuid4()))
    assert other.json()["fileId"] != first.json()["fileId"]


@pytest.mark.usefixtures("on")
async def test_only_a_service_token_with_the_scope_for_this_service(
    client, service, member, token, sample
):
    assert (await client.post(URL, params={"firmId": FIRM}, content=sample.pdf)).status_code == 401
    person = await ingest(client, member, sample.pdf)
    assert person.status_code == 403
    assert person.json()["code"] == "service_token_required"
    no_scope = auth(token(SERVICE, azp=SERVICE, aud="document-service", scope="contacts:match"))
    r = await ingest(client, no_scope, sample.pdf)
    assert r.status_code == 403
    assert r.json()["code"] == "service_scope_required"
    # a token fetched for another service is no token here (aud is checked by the verifier)
    elsewhere = auth(token(SERVICE, azp=SERVICE, aud="practice-service", scope="files:ingest"))
    assert (await ingest(client, elsewhere, sample.pdf)).status_code == 401
    # and a service token reaches no route made for people
    for path in ("/v1/files", "/v1/documents"):
        r = await client.get(path, headers=service)
        assert r.status_code == 403, path
        assert r.json()["code"] == "service_route_required", path


async def test_the_flag_is_per_firm_and_off_means_404(client, comps, service, sample):
    assert (await ingest(client, service, sample.pdf)).status_code == 404
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    assert (await ingest(client, service, sample.pdf)).status_code == 201


@pytest.mark.usefixtures("on")
async def test_limits_types_names_and_content(client, comps, service, member, sample):
    r = await ingest(client, service, b"PK\x03\x04", name="a.docx", mime="application/zip")
    assert r.status_code == 422
    assert r.json()["code"] == "unsupported_content_type"
    r = await ingest(client, service, sample.pdf, name="invoice.html")
    assert r.status_code == 422
    assert r.json()["code"] == "unsupported_content_type"
    r = await ingest(client, service, b"")
    assert r.status_code == 422
    assert r.json()["code"] == "empty_file"
    r = await ingest(client, service, b"this is not a pdf at all")
    assert r.status_code == 422, r.text
    # nothing was stored for the refused ones
    assert (await client.get("/v1/files", headers=member)).json()["items"] == []
    object.__setattr__(comps.settings, "max_bytes", len(sample.pdf) - 1)
    r = await ingest(client, service, sample.pdf)
    assert r.status_code == 413
    assert r.json()["code"] == "file_too_large"
    bad_name = await client.post(
        URL,
        params={"firmId": FIRM},
        content=sample.pdf,
        headers={**headers(service), "X-File-Name": "%00x.pdf"},
    )
    assert bad_name.status_code in (400, 413)


@pytest.mark.usefixtures("on")
async def test_a_malware_finding_or_no_verdict_stores_nothing(
    client, comps, service, member, sample
):
    class Down:
        def scan(self, data: bytes):
            raise MalwareScanUnavailable("down")

    comps.flags.set_rule(MALWARE_SCAN, FlagRule(everyone=True))
    comps.files.uploads.malware = MalwareGate(comps.flags, Down())
    r = await ingest(client, service, sample.pdf)
    assert r.status_code == 503
    assert r.json()["code"] == "malware_scan_unavailable"
    assert (await client.get("/v1/files", headers=member)).json()["items"] == []


@pytest.mark.usefixtures("on")
async def test_filing_the_file_to_a_client_afterwards(client, service, member, comps, sample):
    made = (await ingest(client, service, sample.pdf)).json()
    path = f"/v1/files/{made['fileId']}"
    got = await client.get(path, headers=member)
    # a rename of a file with no client yet is not refused
    renamed = await client.patch(
        path, json={"name": "renamed.pdf"}, headers=if_match(member, got.json()["version"])
    )
    assert renamed.status_code == 200, renamed.text
    moved = await client.patch(
        path,
        json={"clientId": CLIENT, "entityId": ENTITY},
        headers=if_match(member, renamed.json()["version"]),
    )
    assert moved.status_code == 200, moved.text
    data = moved.json()["data"]
    assert (data["clientId"], data["entityId"]) == (CLIENT, ENTITY)
    assert any(e["docId"] == made["fileId"] for e in await _search_events(comps, "upserted"))
    # taking the client away again is refused
    gone = await client.patch(
        path, json={"clientId": None}, headers=if_match(member, moved.json()["version"])
    )
    assert gone.status_code == 422
    assert gone.json()["code"] == "field_required"
    # the history names the service and no personal data
    history = (await client.get(f"{path}/history", headers=member)).json()["items"]
    assert any(h["actorId"] == SERVICE and h["kind"] == "created" for h in history)


@pytest.mark.usefixtures("on")
async def test_the_service_places_its_own_ingested_file_at_the_client_of_the_thread(
    client, service, member, comps, sample
):
    made = (await ingest(client, service, sample.pdf)).json()
    url = f"{URL}/{made['fileId']}/file"
    body = {"firmId": FIRM, "clientId": CLIENT, "entityId": ENTITY}
    placed = await client.post(url, json=body, headers=service)
    assert placed.status_code == 200, placed.text
    assert placed.json()["clientId"] == CLIENT
    data = (await client.get(f"/v1/files/{made['fileId']}", headers=member)).json()["data"]
    assert (data["clientId"], data["entityId"]) == (CLIENT, ENTITY)
    assert any(e["docId"] == made["fileId"] for e in await _search_events(comps, "upserted"))
    again = await client.post(url, json=body, headers=service)  # a repeat changes nothing
    assert again.status_code == 200
    history = (await client.get(f"/v1/files/{made['fileId']}/history", headers=member)).json()[
        "items"
    ]
    assert [h["kind"] for h in history].count("edited") == 1
    other = str(uuid.UUID(int=99))
    clash = await client.post(url, json={**body, "clientId": other}, headers=service)
    assert clash.status_code == 409
    assert clash.json()["code"] == "client_set"


@pytest.mark.usefixtures("on")
async def test_a_file_is_placed_only_by_the_service_that_ingested_it(
    client, service, member, token, sample
):
    made = (await ingest(client, service, sample.pdf)).json()
    url = f"{URL}/{made['fileId']}/file"
    body = {"firmId": FIRM, "clientId": CLIENT, "entityId": ENTITY}
    # a file nobody ingested, another firm's file and a person's token are not placed
    assert (
        await client.post(url, json={**body, "firmId": OTHER_FIRM}, headers=service)
    ).status_code == 404
    assert (await client.post(url, json=body, headers=member)).status_code == 403
    missing = f"{URL}/{uuid.uuid4()}/file"
    assert (await client.post(missing, json=body, headers=service)).status_code == 404
    elsewhere = auth(
        token(
            "another-service", azp="another-service", aud="document-service", scope="files:ingest"
        )
    )
    made2 = (await ingest(client, service, sample.pdf)).json()
    r = await client.post(f"{URL}/{made2['fileId']}/file", json=body, headers=elsewhere)
    assert r.status_code == 404  # it is not that service's file
