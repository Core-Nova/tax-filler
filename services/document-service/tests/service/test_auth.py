from __future__ import annotations

import pytest

from .conftest import auth, make_token, upload

BODY = {
    "caseId": "case-1",
    "taxYear": 2025,
    "contentType": "application/pdf",
    "size": 1000,
    "filename": "a.pdf",
}


async def test_no_token_is_401(client):
    r = await client.get("/v1/documents/00000000-0000-0000-0000-000000000000")
    assert r.status_code == 401
    assert r.headers["content-type"].startswith("application/problem+json")
    body = r.json()
    assert body["code"] == "unauthenticated"
    assert body["requestId"]
    assert (await client.post("/v1/documents", json=BODY)).status_code == 401


async def test_bad_tokens_are_401(client, other_key, rsa_key):
    for tok in (
        "not-a-jwt",
        make_token(other_key),  # signed by somebody else
        make_token(rsa_key, exp=1, iat=0),  # expired
        make_token(rsa_key, aud="somebody-else"),
        make_token(rsa_key, iss="http://evil.test"),
    ):
        r = await client.post("/v1/documents", json=BODY, headers=auth(tok))
        assert r.status_code == 401, tok
        assert r.json()["code"] == "invalid_token"


async def test_owner_ok_and_stranger_gets_404(client, token, sample):
    doc_id = await upload(client, token("alice"), sample.pdf)
    assert (
        await client.get(f"/v1/documents/{doc_id}", headers=auth(token("alice")))
    ).status_code == 200
    r = await client.get(f"/v1/documents/{doc_id}", headers=auth(token("mallory")))
    assert r.status_code == 404
    assert r.json()["code"] == "document_not_found"
    # a stranger cannot complete, delete or read pages either, and cannot tell it exists
    for method, path in (
        ("POST", f"/v1/documents/{doc_id}/complete"),
        ("DELETE", f"/v1/documents/{doc_id}"),
        ("GET", f"/v1/documents/{doc_id}/pages/0.png"),
    ):
        r = await client.request(method, path, headers=auth(token("mallory")))
        assert r.status_code == 404, path
    # same answer as for an id that does not exist
    missing = await client.get(
        "/v1/documents/00000000-0000-0000-0000-000000000000", headers=auth(token("mallory"))
    )
    assert missing.status_code == 404
    assert missing.json()["code"] == "document_not_found"
    assert (
        await client.get("/v1/documents/not-a-uuid", headers=auth(token("alice")))
    ).status_code == 404


async def test_stranger_list_is_empty(client, token, sample):
    await upload(client, token("alice"), sample.pdf)
    r = await client.get("/v1/documents", headers=auth(token("mallory")))
    assert r.status_code == 200
    assert r.json()["documents"] == []


@pytest.mark.parametrize(
    ("claims", "expected"),
    [
        ({"scope": "documents:read", "tax_years": [2025]}, 200),
        ({"scope": ["documents:read"], "tax_years": [2025, 2024]}, 200),
        ({"scope": "documents:write", "tax_years": [2025]}, 404),  # no read scope
        ({"scope": "documents:read", "tax_years": [2024]}, 404),  # year not granted
        ({"scope": "documents:read"}, 404),  # no years at all
    ],
)
async def test_delegate_needs_scope_and_year(client, token, sample, claims, expected):
    doc_id = await upload(client, token("alice"), sample.pdf)
    delegate = token("alice", act={"sub": "accountant-9"}, **claims)
    r = await client.get(f"/v1/documents/{doc_id}", headers=auth(delegate))
    assert r.status_code == expected


async def test_delegate_write_rules(client, token, sample):
    ok = token("alice", act={"sub": "acc"}, scope="documents:write", tax_years=[2025])
    doc_id = await upload(client, ok, sample.pdf)
    no_scope = token("alice", act={"sub": "acc"}, scope="documents:read", tax_years=[2025])
    r = await client.post("/v1/documents", json=BODY, headers=auth(no_scope))
    assert r.status_code == 403
    assert r.json()["code"] == "permission_missing"
    wrong_year = token("alice", act={"sub": "acc"}, scope="documents:write", tax_years=[2024])
    r = await client.post("/v1/documents", json=BODY, headers=auth(wrong_year))
    assert r.status_code == 403
    assert r.json()["code"] == "grant_year_mismatch"
    assert (
        await client.delete(f"/v1/documents/{doc_id}", headers=auth(no_scope))
    ).status_code == 404
    assert (await client.delete(f"/v1/documents/{doc_id}", headers=auth(ok))).status_code == 204


async def test_delegate_is_audited_as_actor(client, comps, token, sample):
    delegate = token("alice", act={"sub": "acc"}, scope="documents:write", tax_years=[2025])
    doc_id = await upload(client, delegate, sample.pdf)
    row = comps.db.get_document(doc_id)
    assert row["owner_id"] == "alice"
    assert row["actor_id"] == "acc"


async def test_delegate_list_only_granted_years(client, token, sample):
    owner = token("alice")
    d25 = await upload(client, owner, sample.pdf)
    d24 = await upload(client, owner, sample.pdf, taxYear=2024)
    for d in (d25, d24):
        assert (
            await client.post(f"/v1/documents/{d}/complete", headers=auth(owner))
        ).status_code == 202
    both = (await client.get("/v1/documents", headers=auth(owner))).json()["documents"]
    assert {d["documentId"] for d in both} == {d25, d24}
    delegate = token("alice", act={"sub": "acc"}, scope="documents:read", tax_years=[2025])
    mine = (await client.get("/v1/documents", headers=auth(delegate))).json()["documents"]
    assert [d["documentId"] for d in mine] == [d25]
    no_scope = token("alice", act={"sub": "acc"}, scope="documents:write", tax_years=[2025])
    assert (await client.get("/v1/documents", headers=auth(no_scope))).status_code == 403


async def test_health(client):
    assert (await client.get("/health/live")).json() == {"status": "up"}
    r = await client.get("/health/ready")
    assert r.status_code == 200
    assert r.json()["checks"] == {"database": "up", "storage": "up", "nats": "up"}
