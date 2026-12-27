"""TX21: the document type of a firm file, and papers with special data (health, offences): marked in
every view, opened only by name and by a role with ``client.special.read``, each opening recorded.
Against real PostgreSQL, S3 and NATS; made-up files only."""

from __future__ import annotations

import functools

import pytest
from psycopg.types.json import Jsonb

from docscan.firm.repository import FileRepository, FirmDatabase
from docscan.flags import FIRM_DOCUMENT_SORTING, FIRM_FILES, FlagRule

from .conftest import auth
from .test_decision_records import _records
from .test_firm_files import (
    CONTACT,
    FIRM,
    READER,
    _portal,
    create,
    if_match,
    member_headers,
    stored,
)

SPECIAL, PLAIN = "sick_note", "invoice"
CONFIRM = "special_data_confirmation_required"


@pytest.fixture
def on(comps):
    comps.flags.set_rule(FIRM_FILES, FlagRule(everyone=True))
    comps.flags.set_rule(FIRM_DOCUMENT_SORTING, FlagRule(everyone=True))
    return comps


@pytest.fixture
def member(token):
    return functools.partial(member_headers, token)


async def patch(client, headers, f: dict, body: dict):
    return await client.patch(
        f"/v1/files/{f['id']}", json=body, headers=if_match(headers, f["version"])
    )


async def test_a_member_says_what_a_file_is_and_takes_it_back(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, docType=PLAIN)
    assert f["data"]["docType"] == PLAIN
    assert "special" not in f["data"]
    changed = await patch(client, member(), f, {"docType": "payroll_sheet"})
    assert changed.json()["data"]["docType"] == "payroll"  # an alias gives its type
    history = (await client.get(f"/v1/files/{f['id']}/history", headers=member())).json()
    assert history["items"][0]["changes"] == ["docType"]
    gone = await patch(client, member(), changed.json(), {"docType": None})
    assert "docType" not in gone.json()["data"]


async def test_a_type_the_registry_does_not_have_is_refused(client, on, member, sample):
    refused = await create(client, member(), sample.pdf, docType="made_up")
    assert (refused.status_code, refused.json()["code"]) == (422, "unknown_doc_type")
    f = await stored(client, member(), sample.pdf)
    r = await patch(client, member(), f, {"docType": "made_up"})
    assert (r.status_code, r.json()["code"]) == (422, "unknown_doc_type")
    assert (await patch(client, member(), f, {"docType": "Not a key"})).status_code == 400


async def test_sorting_takes_the_kind_and_the_type_together(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, kind=None, period=None)
    current = (await client.get(f"/v1/files/{f['id']}", headers=member())).json()
    r = await client.post(
        f"/v1/files/{f['id']}/sort",
        json={"kind": "purchase_invoices", "docType": PLAIN},
        headers=if_match(member(), current["version"]),
    )
    assert r.status_code == 200, r.text
    assert (r.json()["data"]["kind"], r.json()["data"]["docType"]) == ("purchase_invoices", PLAIN)


async def test_a_paper_with_special_data_opens_only_by_name(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, docType=SPECIAL)
    url = f"/v1/files/{f['id']}"
    assert f["data"]["special"] is True
    listed = (await client.get("/v1/files", headers=member())).json()["items"]
    assert [i["data"]["special"] for i in listed] == [True]
    for path in ("/content", "/versions/1/content"):
        closed = await client.get(url + path, headers=member())
        assert (closed.status_code, closed.json()["code"]) == (428, CONFIRM), path
        opened = await client.get(f"{url}{path}?show=special", headers=member())
        assert (opened.status_code, opened.content) == (200, sample.pdf), path
    assert (await client.get(url + "?show=everything", headers=member())).status_code == 400


async def test_what_the_rules_read_is_left_out_until_it_is_opened(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, docType=SPECIAL)
    row_fields = {"number": "TEST-1"}
    repo = FileRepository(FirmDatabase(on.db))
    repo.update(
        FIRM, f["id"], f["version"], {"sort_by": "rules", "sort_fields": Jsonb(row_fields)}, []
    )
    url = f"/v1/files/{f['id']}"
    closed = (await client.get(url, headers=member())).json()
    assert closed["data"]["sorting"]["fields"] == {}
    opened = (await client.get(url + "?show=special", headers=member())).json()
    assert opened["data"]["sorting"]["fields"] == row_fields


@pytest.mark.parametrize("role", ["assistant", "reception", "read-only"])
async def test_a_role_without_the_permission_never_opens_it(client, on, member, sample, role):
    f = await stored(client, member(), sample.pdf, docType=SPECIAL)
    url = f"/v1/files/{f['id']}"
    seen = await client.get(url, headers=member(READER, role))
    assert (seen.status_code, seen.json()["data"]["special"]) == (200, True)
    for path in ("", "/content", "/versions/1/content"):
        r = await client.get(f"{url}{path}?show=special", headers=member(READER, role))
        assert (r.status_code, r.json()["code"]) == (403, "permission_missing"), path


async def test_taking_the_mark_away_needs_the_same_permission(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, docType=SPECIAL)
    assistant = member(READER, "assistant")
    refused = await patch(client, assistant, f, {"docType": PLAIN})
    assert (refused.status_code, refused.json()["code"]) == (403, "permission_missing")
    assert (await patch(client, assistant, f, {"docType": None})).status_code == 403
    other = await patch(client, assistant, f, {"docType": "telk_decision"})
    assert other.status_code == 200  # still special: nothing opens
    assert (await patch(client, member(), other.json(), {"docType": PLAIN})).status_code == 200


async def test_each_opening_leaves_an_access_record(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, docType=SPECIAL)
    url = f"/v1/files/{f['id']}/content"
    await client.get(url, headers=member())
    await client.get(url + "?show=special", headers=member())
    await client.get(url + "?show=special", headers=member(READER, "assistant"))
    records = [r for r in await _records(on) if r["permission"] == "client.special.read"]
    assert [(r["result"], r["resourceType"], r["resourceId"]) for r in records] == [
        ("allow", "file", f["id"]),
        ("deny", "file", f["id"]),
    ]
    assert all(r["firmId"] == FIRM for r in records)


async def test_without_the_record_it_does_not_open(client, on, member, sample):
    f = await stored(client, member(), sample.pdf, docType=SPECIAL)
    on.audit.bus = None
    r = await client.get(f"/v1/files/{f['id']}/content?show=special", headers=member())
    assert (r.status_code, r.json()["code"]) == (503, "audit_unavailable")


async def test_a_contact_opens_their_own_paper_and_sees_no_type(client, on, member, token, sample):
    _portal(on, [])
    f = await stored(client, member(), sample.pdf, docType=SPECIAL, shared=True)
    contact = auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))
    seen = (await client.get(f"/v1/files/{f['id']}", headers=contact)).json()["data"]
    assert {"docType", "special", "sorting"} & set(seen) == set()
    r = await client.get(f"/v1/files/{f['id']}/content", headers=contact)
    assert (r.status_code, r.content) == (200, sample.pdf)
