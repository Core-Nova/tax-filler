"""TX05: ``GET /v1/document-types`` for a taxpayer, a firm member and a portal contact, behind the
flag ``documents.type_registry``."""

from __future__ import annotations

import pytest

from docscan.flags import TYPE_REGISTRY, FlagRule

from .conftest import auth
from .test_firm_files import FIRM, READER, member_headers

URL = "/v1/document-types"
CONTACT = "00000000-0000-0000-0000-000000000068"


@pytest.fixture
def on(comps):
    comps.flags.set_rule(TYPE_REGISTRY, FlagRule(everyone=True))


async def test_off_the_route_is_not_there(client, token):
    r = await client.get(URL, headers=auth(token("alice")))
    assert (r.status_code, r.json()["code"]) == (404, "not_found")


async def test_a_taxpayer_a_member_and_a_contact_read_the_same_registry(client, on, token):
    contact = auth(token(CONTACT, ws=FIRM, ws_roles=["contact"], amr=["pwd"], scope=None))
    pages = [
        await client.get(URL, headers=headers)
        for headers in (auth(token("alice")), member_headers(token, READER, "read-only"), contact)
    ]
    assert [p.status_code for p in pages] == [200, 200, 200]
    assert pages[0].headers["cache-control"] == "private, no-store"
    body = pages[0].json()
    assert all(p.json() == body for p in pages)
    assert body["country"] == "BG"
    note = next(i for i in body["items"] if i["docType"] == "credit_note")
    assert note["title"] == {"bg": "Кредитно известие", "en": "Credit note"}
    assert note["kinds"] == ["sales_invoices", "purchase_invoices"]
    assert note["retention"]["years"] == 11
    assert {i["group"] for i in body["items"]} == {g["key"] for g in body["groups"]}


async def test_the_flag_is_aimed_at_the_firm_and_not_at_its_member(client, comps, token):
    comps.flags.set_rule(TYPE_REGISTRY, FlagRule(allow_list=frozenset({FIRM})))
    assert (await client.get(URL, headers=member_headers(token))).status_code == 200
    assert (await client.get(URL, headers=auth(token("alice")))).status_code == 404


async def test_the_filters_and_what_they_refuse(client, on, token):
    headers = auth(token("alice"))
    r = await client.get(f"{URL}?group=payroll_personnel&kind=payroll", headers=headers)
    items = r.json()["items"]
    assert {i["group"] for i in items} == {"payroll_personnel"}
    assert "employment_contract" in {i["docType"] for i in items}
    for query in ("group=nothing", "kind=attic"):
        refused = await client.get(f"{URL}?{query}", headers=headers)
        assert (refused.status_code, refused.json()["code"]) == (400, "validation_failed"), query


async def test_without_a_token_it_is_401(client, on):
    assert (await client.get(URL)).status_code == 401
