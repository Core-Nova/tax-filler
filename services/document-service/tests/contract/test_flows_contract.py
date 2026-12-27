"""Responses of working flows, not only of empty requests, against contracts/openapi/document.yaml:
documents (create, upload, scan, read, page image, delete, export), firm files (create, complete,
read, change, transitions, versions, bin and restore, sorting, visits), client exports, the
entity retention and the journal import. Every answer on the way, success or problem detail, is
checked with ``check_response``; each test ends by asserting that nothing was reported. Synthetic
data only."""

from __future__ import annotations

import functools
import json
import uuid

import httpx
import pytest

from docscan.firmsort.read import InProcessReader
from docscan.flags import (
    FIRM_BANK_IMPORT,
    FIRM_BOOKKEEPING_BRIDGES,
    FIRM_DATA_PROTECTION,
    FIRM_DOCUMENT_SORTING,
    FIRM_FILES,
    FIRM_JOURNAL_IMPORT,
    TYPE_REGISTRY,
    FlagRule,
)
from tests.contract.openapi_check import check_response
from tests.service.conftest import auth
from tests.service.test_bank_statement_import import statement_file
from tests.service.test_firm_files import CLIENT, ENTITY, member_headers
from tests.service.test_flow import run_worker
from tests.service.test_journal_import import FILE as JOURNAL
from tests.service.test_journal_import import FULL as FULL_MAPPING

DOC = "/v1/documents/{documentId}"
FILE = "/v1/files/{fileId}"
SEEN = "00000000-0000-4000-8000-0000000000aa"


class Recorder:
    """An http client that checks every answer against the contract and keeps what it finds."""

    def __init__(self, client, headers: dict, template_of) -> None:
        self.client, self.headers, self.found = client, headers, []
        self.template_of = template_of

    async def __call__(self, method: str, url: str, template: str, **kw) -> httpx.Response:
        kw["headers"] = {**self.headers, **kw.get("headers", {})}
        r = await self.client.request(method, url, **kw)
        self.found += check_response(method, template, r)
        return r


@pytest.fixture
def on(comps):
    for flag in (
        FIRM_FILES,
        FIRM_DATA_PROTECTION,
        FIRM_DOCUMENT_SORTING,
        FIRM_BANK_IMPORT,
        FIRM_BOOKKEEPING_BRIDGES,
        FIRM_JOURNAL_IMPORT,
    ):
        comps.flags.set_rule(flag, FlagRule(everyone=True))
    comps.files.sorting.reader = InProcessReader()
    return comps


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


def match(h: dict, version: int) -> dict:
    return {**h, "If-Match": f'"{version}"'}


async def put_ticket(ticket: dict, data: bytes) -> None:
    async with httpx.AsyncClient() as raw:
        r = await raw.put(ticket["uploadUrl"], content=data, headers=ticket["headers"])
    assert r.status_code in (200, 201, 204), r.text


async def test_documents_family(client, comps, worker, token, sample):
    tok = token("alice")
    hit = Recorder(client, auth(tok), None)
    base = {"caseId": "case-1", "taxYear": 2025, "contentType": "application/pdf"}
    created = await hit(
        "POST", "/v1/documents", "/v1/documents",
        json={**base, "size": len(sample.pdf), "filename": "scan.pdf"},
    )  # fmt: skip
    assert created.status_code == 201
    doc_id = created.json()["documentId"]
    async with httpx.AsyncClient() as raw:
        await raw.put(
            created.json()["uploadUrl"],
            content=sample.pdf,
            headers={"Content-Type": "application/pdf"},
        )
    for body, status in (
        ({**base, "contentType": "text/plain", "size": 10, "filename": "x"}, 400),
        ({**base, "size": 21 * 1024 * 1024, "filename": "x.pdf"}, 413),
        ({"caseId": "c"}, 400),
    ):
        r = await hit("POST", "/v1/documents", "/v1/documents", json=body)
        assert r.status_code == status

    done = await hit("POST", f"/v1/documents/{doc_id}/complete", DOC + "/complete")
    assert done.status_code == 202
    await run_worker(worker)
    got = await hit("GET", f"/v1/documents/{doc_id}", DOC)
    assert got.status_code == 200
    assert got.json()["status"] == "done"
    assert (await hit("GET", "/v1/documents?caseId=case-1", "/v1/documents")).status_code == 200
    page = await hit("GET", f"/v1/documents/{doc_id}/pages/0.png", DOC + "/pages/{page}.png")
    assert page.status_code == 200
    assert page.headers["content-type"] == "image/png"
    assert (
        await hit("GET", f"/v1/documents/{doc_id}/pages/9.png", DOC + "/pages/{page}.png")
    ).status_code == 404
    assert (await hit("GET", f"/v1/documents/{uuid.uuid4()}", DOC)).status_code == 404
    assert (await hit("GET", "/v1/users/me/export", "/v1/users/me/export")).status_code == 200
    gone = await hit("DELETE", f"/v1/documents/{doc_id}", DOC)
    assert gone.status_code in (200, 202, 204)
    assert hit.found == []


async def test_document_types(client, comps, token):
    comps.flags.set_rule(TYPE_REGISTRY, FlagRule(everyone=True))
    hit, url = Recorder(client, auth(token("alice")), None), "/v1/document-types"
    assert (await hit("GET", url, url)).status_code == 200
    assert (await hit("GET", f"{url}?group=contracts&kind=contracts", url)).status_code == 200
    assert (await hit("GET", f"{url}?kind=attic", url)).status_code == 400
    assert hit.found == []


async def test_health_and_version_answer_as_declared(client):
    hit = Recorder(client, {}, None)
    for url in ("/health/live", "/health/ready", "/version"):
        assert (await hit("GET", url, url)).status_code == 200
    assert hit.found == []


async def new_file(hit, h: dict, data: bytes, **over) -> dict:
    body = {"clientId": CLIENT, "entityId": ENTITY, "year": 2026, "kind": "bank_statements",
            "period": "2026-11", "name": "statement.pdf", "contentType": "application/pdf",
            "size": len(data), **over}  # fmt: skip
    r = await hit("POST", "/v1/files", "/v1/files", json=body,
                  headers={"Idempotency-Key": str(uuid.uuid4())})  # fmt: skip
    assert r.status_code == 201, r.text
    await put_ticket(r.json()["upload"], data)
    done = await hit("POST", f"/v1/files/{r.json()['id']}/complete", FILE + "/complete")
    assert done.status_code == 200, done.text
    return done.json()


async def test_firm_files_family(client, on, member, sample):
    h = member()
    hit = Recorder(client, h, None)
    f = await new_file(hit, h, sample.pdf)
    url = f"/v1/files/{f['id']}"
    assert (await hit("GET", url, FILE)).status_code == 200
    assert (await hit("GET", "/v1/files", "/v1/files")).status_code == 200
    assert (await hit("GET", "/v1/files?limit=1&cursor=nonsense", "/v1/files")).status_code == 400
    assert (await hit("GET", url + "/content", FILE + "/content")).status_code == 200
    assert (await hit("GET", url + "/history", FILE + "/history")).status_code == 200
    assert (await hit("GET", f"/v1/files/{uuid.uuid4()}", FILE)).status_code == 404
    # conditional writes: missing If-Match, stale, then right
    assert (await hit("PATCH", url, FILE, json={"name": "a.pdf"})).status_code == 428
    stale = await hit("PATCH", url, FILE, json={"name": "a.pdf"}, headers=match(h, 99))
    assert stale.status_code == 409
    assert "currentVersion" in stale.json()
    edit = await hit("PATCH", url, FILE, json={"name": "a.pdf"}, headers=match(h, f["version"]))
    assert edit.status_code == 200
    moved = edit.json()
    for to in ("reviewed", "booked"):
        r = await hit("POST", url + "/transitions", FILE + "/transitions", json={"to": to},
                      headers=match(h, moved["version"]))  # fmt: skip
        assert r.status_code == 200, r.text
        moved = r.json()
    locked = await hit(
        "PATCH", url, FILE, json={"name": "b.pdf"}, headers=match(h, moved["version"])
    )
    assert locked.status_code == 409
    assert locked.json()["lockReason"] == "file_booked"
    bad = await hit("POST", url + "/transitions", FILE + "/transitions", json={"to": "nowhere"},
                    headers=match(h, moved["version"]))  # fmt: skip
    assert bad.status_code in (400, 409, 422)
    back = await hit("POST", url + "/transitions", FILE + "/transitions", json={"to": "reviewed"},
                     headers=match(h, moved["version"]))  # fmt: skip
    assert back.status_code == 200
    assert hit.found == []


async def test_file_versions_bin_and_restore(client, on, member, sample):
    h = member()
    hit = Recorder(client, h, None)
    f = await new_file(hit, h, sample.pdf)
    url = f"/v1/files/{f['id']}"
    data = sample.pdf + b"\n%second"
    ticket = await hit("POST", url + "/versions", FILE + "/versions",
                       json={"contentType": "application/pdf", "size": len(data)})  # fmt: skip
    assert ticket.status_code == 201
    await put_ticket(ticket.json()["upload"], data)
    number = ticket.json()["number"]
    done = await hit(
        "POST", f"{url}/versions/{number}/complete", FILE + "/versions/{number}/complete"
    )
    assert done.status_code == 200
    assert (await hit("GET", url + "/versions", FILE + "/versions")).status_code == 200
    old = await hit("GET", url + "/versions/1/content", FILE + "/versions/{number}/content")
    assert old.status_code == 200
    missing = await hit("GET", url + "/versions/9/content", FILE + "/versions/{number}/content")
    assert missing.status_code == 404
    refused = await hit("POST", url + "/versions", FILE + "/versions",
                        json={"contentType": "text/html", "size": 5})  # fmt: skip
    assert refused.status_code in (400, 422)

    current = (await hit("GET", url, FILE)).json()
    assert (await hit("DELETE", url, FILE, headers=match(h, current["version"]))).status_code == 204
    assert (await hit("GET", "/v1/files?deleted=true", "/v1/files")).status_code == 200
    again = await hit("DELETE", url, FILE, headers=match(h, current["version"]))
    assert again.status_code in (404, 409)
    binned = (await hit("GET", url, FILE)).json()
    restored = await hit(
        "POST", url + "/restore", FILE + "/restore", headers=match(h, binned["version"])
    )
    assert restored.status_code == 200
    assert (await hit("POST", url + "/restore", FILE + "/restore")).status_code in (409, 428)
    assert hit.found == []


async def test_sorting_and_visits(client, on, member, sample):
    h = member()
    hit = Recorder(client, h, None)
    f = await new_file(hit, h, sample.pdf, kind=None)
    f = (await hit("GET", f"/v1/files/{f['id']}", FILE)).json()  # sorted after complete
    assert (await hit("GET", "/v1/files/sort-queue", "/v1/files/sort-queue")).status_code == 200
    assert (
        await hit("GET", "/v1/files/sort-keywords", "/v1/files/sort-keywords")
    ).status_code == 200
    kw = await hit("POST", "/v1/files/sort-keywords", "/v1/files/sort-keywords",
                   json={"kind": "payroll", "text": "ведомост за заплати"})  # fmt: skip
    assert kw.status_code in (201, 400, 422), kw.text
    unknown = await hit("POST", "/v1/files/sort-keywords", "/v1/files/sort-keywords",
                        json={"kind": "no_such_kind", "text": "ведомост за заплати"})  # fmt: skip
    assert unknown.status_code in (400, 422)
    if kw.status_code == 201:
        gone = await hit("DELETE", f"/v1/files/sort-keywords/{kw.json()['id']}",
                         "/v1/files/sort-keywords/{keywordId}")  # fmt: skip
        assert gone.status_code == 204
    sorted_ = await hit("POST", f"/v1/files/{f['id']}/sort", FILE + "/sort", json={"kind": "other"},
                        headers=match(h, f["version"]))  # fmt: skip
    assert sorted_.status_code == 200, sorted_.text
    nope = await hit("POST", f"/v1/files/{f['id']}/sort", FILE + "/sort", json={"kind": "bogus"},
                     headers=match(h, sorted_.json()["version"]))  # fmt: skip
    assert nope.status_code in (400, 409, 422)
    visit = await hit("POST", "/v1/files/visits", "/v1/files/visits",
                      json={"clientId": CLIENT, "entityId": ENTITY})  # fmt: skip
    assert visit.status_code == 200
    assert (await hit("POST", "/v1/files/visits", "/v1/files/visits", json={})).status_code == 400
    assert hit.found == []


async def test_client_exports_and_entity_retention(client, on, member):
    h = member(sub=str(uuid.UUID(int=102)), role="partner")
    hit = Recorder(client, h, None)
    job = await hit("POST", "/v1/client-exports", "/v1/client-exports",
                    json={"clientId": CLIENT, "purpose": "export"})  # fmt: skip
    assert job.status_code == 201, job.text
    eid = job.json()["id"]
    assert (
        await hit("GET", f"/v1/client-exports?client={CLIENT}", "/v1/client-exports")
    ).status_code == 200
    assert (
        await hit("GET", f"/v1/client-exports/{eid}", "/v1/client-exports/{exportId}")
    ).status_code == 200
    part = await hit("PUT", f"/v1/client-exports/{eid}/parts/billing",
                     "/v1/client-exports/{exportId}/parts/{part}", content=b"[1]")  # fmt: skip
    assert part.status_code == 400
    unknown = await hit("PUT", f"/v1/client-exports/{eid}/parts/identity",
                        "/v1/client-exports/{exportId}/parts/{part}", content=b"{}")  # fmt: skip
    assert unknown.status_code == 404
    early = await hit(
        "POST", f"/v1/client-exports/{eid}/build", "/v1/client-exports/{exportId}/build"
    )
    assert early.status_code == 409
    nolink = await hit(
        "POST", f"/v1/client-exports/{eid}/link", "/v1/client-exports/{exportId}/link"
    )
    assert nolink.status_code in (404, 409)
    assert (await hit("GET", f"/v1/client-exports/{uuid.uuid4()}",
                      "/v1/client-exports/{exportId}")).status_code == 404  # fmt: skip

    ret = "/v1/entity-retention/{entityId}"
    assert (
        await hit("GET", f"/v1/entity-retention?client={CLIENT}", "/v1/entity-retention")
    ).status_code == 200
    body = {"clientId": CLIENT, "closedOn": None, "keepYears": None, "legalHold": False}
    put = await hit("PUT", f"/v1/entity-retention/{ENTITY}", ret, json=body)
    assert put.status_code == 200, put.text
    assert (await hit("PUT", f"/v1/entity-retention/{ENTITY}", ret, json={})).status_code == 400
    dry = await hit("POST", f"/v1/entity-retention/{ENTITY}/erasures", ret + "/erasures",
                    json={"clientId": CLIENT, "dryRun": True})  # fmt: skip
    assert dry.status_code == 200, dry.text
    assert hit.found == []
    json.dumps(hit.found)


async def test_bank_statement_and_bookkeeping_bridges(client, on, member):
    h = member()
    hit = Recorder(client, h, None)
    data, _, _ = statement_file()
    f = await new_file(
        hit, h, data, contentType="application/xml", name="statement.xml", period=None
    )
    sid = f["id"]
    stmt = await hit("GET", f"/v1/files/{sid}/statement", FILE + "/statement")
    assert stmt.status_code == 200, stmt.text
    csv = await hit("GET", f"/v1/files/{sid}/statement/export", FILE + "/statement/export")
    assert csv.status_code == 200
    assert csv.headers["content-type"].startswith("text/csv")
    nope = await hit("GET", f"/v1/files/{uuid.uuid4()}/statement", FILE + "/statement")
    assert nope.status_code == 404
    index = "/v1/bookkeeping/files-index"
    assert (await hit("GET", f"{index}?client={CLIENT}", index)).status_code == 200
    assert (await hit("GET", index, index)).status_code == 400
    ready = "/v1/bookkeeping/saft-readiness"
    body = {"clientId": CLIENT, "sizeClass": "micro", "vatRegistered": True}
    assert (await hit("POST", ready, ready, json=body)).status_code == 200
    assert (await hit("POST", ready, ready, json={})).status_code == 400
    assert hit.found == []


async def test_account_mapping_and_journal_import(client, on, member):
    hit = Recorder(client, member(), None)
    mapping, imports = "/v1/bookkeeping/account-mapping", "/v1/bookkeeping/journal-imports"
    one, q = imports + "/{importId}", f"?client={CLIENT}&entity={ENTITY}"
    assert (await hit("GET", mapping + q, mapping)).status_code == 200
    rows = {"rows": FULL_MAPPING[:2]}
    assert (await hit("PUT", mapping + q, mapping, json=rows)).status_code == 200
    assert (await hit("PUT", mapping + q, mapping, json=rows)).status_code == 428
    stale = {"If-Match": '"9"'}
    assert (await hit("PUT", mapping + q, mapping, json=rows, headers=stale)).status_code == 409
    assert (await hit("PUT", mapping + q, mapping, json={"rows": 1})).status_code == 400
    csv = {"Content-Type": "text/csv"}
    made = await hit("POST", imports + q, imports, content=JOURNAL, headers=csv)
    assert made.status_code == 201, made.text
    iid = made.json()["id"]
    bad = await hit("POST", imports + q, imports, content=b"x;y\n1;2\n", headers=csv)
    assert bad.status_code == 422
    plain = {"Content-Type": "text/plain"}
    assert (
        await hit("POST", imports + q, imports, content=JOURNAL, headers=plain)
    ).status_code == 415
    assert (await hit("GET", imports + q, imports)).status_code == 200
    assert (await hit("GET", f"{imports}/{iid}", one)).status_code == 200
    assert (await hit("GET", f"{imports}/{iid}/lines", one + "/lines")).status_code == 200
    incomplete = await hit("POST", f"{imports}/{iid}/confirm", one + "/confirm")
    assert incomplete.status_code == 409
    full = {"rows": FULL_MAPPING}
    put = await hit("PUT", mapping + q, mapping, json=full, headers={"If-Match": '"1"'})
    assert put.status_code == 200
    changed = await hit("POST", f"{imports}/{iid}/confirm", one + "/confirm")
    assert changed.json()["code"] == "mapping_changed"
    again = (await hit("POST", imports + q, imports, content=JOURNAL, headers=csv)).json()["id"]
    done = await hit("POST", f"{imports}/{again}/confirm", one + "/confirm")
    assert done.status_code == 200, done.text
    dup = await hit("POST", imports + q, imports, content=JOURNAL, headers=csv)
    assert dup.status_code == 409
    assert (await hit("DELETE", f"{imports}/{again}", one)).status_code == 409
    assert (await hit("DELETE", f"{imports}/{iid}", one)).status_code == 204
    assert (await hit("GET", f"{imports}/{uuid.uuid4()}", one)).status_code == 404
    assert hit.found == []
