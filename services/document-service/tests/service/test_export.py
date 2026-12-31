"""M14: ``GET /users/me/export`` lists the owner's documents with short-lived download links."""

from __future__ import annotations

import httpx

from .conftest import auth, make_token, upload


async def test_owner_gets_own_documents_with_working_links_and_no_bytes(
    client, comps, token, sample
):
    alice = await upload(client, token("alice"), sample.pdf)
    bob = await upload(client, token("bob"), sample.pdf)
    done = await client.post(f"/v1/documents/{alice}/complete", headers=auth(token("alice")))
    assert done.status_code == 202

    r = await client.get("/v1/users/me/export", headers=auth(token("alice")))

    assert r.status_code == 200
    assert r.headers["cache-control"] == "no-store"
    body = r.json()
    assert [d["documentId"] for d in body["documents"]] == [alice]
    doc = body["documents"][0]
    assert doc["caseId"] == "case-1"
    assert doc["taxYear"] == 2025
    assert doc["contentType"] == "application/pdf"
    assert doc["size"] == len(sample.pdf)
    assert doc["downloadExpiresInSeconds"] == comps.settings.export_url_ttl
    assert bob not in r.text
    # the link is signed, short-lived and gives the original back
    assert "X-Amz-Expires=" in doc["downloadUrl"]
    async with httpx.AsyncClient() as raw:
        got = await raw.get(doc["downloadUrl"])
    assert got.status_code == 200
    assert got.content == sample.pdf
    assert "attachment" in got.headers.get("content-disposition", "")


async def test_a_stranger_gets_an_empty_list(client, token, sample):
    await upload(client, token("alice"), sample.pdf)
    r = await client.get("/v1/users/me/export", headers=auth(token("mallory")))
    assert r.status_code == 200
    assert r.json() == {"documents": [], "complete": True}


async def test_rejected_and_waiting_uploads_have_no_link(client, comps, token):
    r = await client.post(
        "/v1/documents",
        json={
            "caseId": "case-1",
            "taxYear": 2025,
            "contentType": "application/pdf",
            "size": 10,
            "filename": "a.pdf",
        },
        headers=auth(token("alice")),
    )
    assert r.status_code == 201
    out = await client.get("/v1/users/me/export", headers=auth(token("alice")))
    doc = out.json()["documents"][0]
    assert doc["status"] == "awaiting_upload"
    assert doc["downloadUrl"] is None
    assert doc["downloadExpiresInSeconds"] is None
    assert (doc["recognisedText"], doc["pages"], doc["extractedValues"]) == (None, [], [])
    assert doc["leftOut"] == []


async def test_a_delegated_token_is_refused_and_so_is_no_token(client, rsa_key, token, sample):
    await upload(client, token("alice"), sample.pdf)
    delegated = make_token(rsa_key, "alice", act={"sub": "accountant-1"})
    r = await client.get("/v1/users/me/export", headers=auth(delegated))
    assert r.status_code == 403
    assert r.json()["code"] == "owner_in_person_required"
    assert (await client.get("/v1/users/me/export")).status_code == 401
    bad = await client.get("/v1/users/me/export", headers=auth("not-a-jwt"))
    assert bad.status_code == 401
    assert bad.json()["code"] == "invalid_token"
