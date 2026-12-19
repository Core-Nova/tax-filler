"""AC01: documents belong to a taxpayer. With flag ``accountant.taxpayer_access`` a custodian token
(``sub`` the managed taxpayer, ``act.sub`` the accountant, ``ws`` the workspace, no grant) works on
the documents its workspace holds; off, everything is decided as before. Real local PostgreSQL, S3
and NATS."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta

import psycopg

from docscan.flags import TAXPAYER_ACCESS, FlagRule

from .conftest import auth, upload

WS = "11111111-1111-4111-8111-111111111111"
OTHER_WS = "22222222-2222-4222-8222-222222222222"


def _custodian(token, taxpayer: str, ws: str = WS) -> str:
    return token(
        taxpayer,
        act={"sub": "accountant-1", "tier": "accountant"},
        scope="documents:read documents:write",
        ws=ws,
    )


def _row(comps, doc_id: str) -> tuple[str | None, str | None]:
    with psycopg.connect(comps.settings.database_url) as c:
        c.execute(f'set search_path to "{comps.settings.db_schema}"')
        row = c.execute(
            "select taxpayer_id, workspace_id from document where id = %s", (doc_id,)
        ).fetchone()
    assert row is not None
    return row[0], row[1]


async def test_a_document_is_keyed_by_its_taxpayer(client, comps, token, sample):
    doc_id = await upload(client, token("alice"), sample.pdf)
    assert _row(comps, doc_id) == ("alice", None)


async def test_flag_on_the_custodian_works_on_its_workspace_documents_only(
    client, comps, token, sample
):
    comps.flags.set_rule(TAXPAYER_ACCESS, FlagRule(everyone=True))
    client_a = f"tp-{uuid.uuid4()}"
    custodian = _custodian(token, client_a)
    doc_id = await upload(client, custodian, sample.pdf)
    assert _row(comps, doc_id) == (client_a, WS)
    assert (await client.get(f"/v1/documents/{doc_id}", headers=auth(custodian))).status_code == 200

    # another workspace's custodian token for the same taxpayer: workspace_mismatch
    r = await client.get(
        f"/v1/documents/{doc_id}", headers=auth(_custodian(token, client_a, OTHER_WS))
    )
    assert r.status_code == 404  # a refused document reads as missing
    # the same accountant's token for another client: not found
    r = await client.get(
        f"/v1/documents/{doc_id}", headers=auth(_custodian(token, f"tp-{uuid.uuid4()}"))
    )
    assert r.status_code == 404
    # another person in person: not found
    assert (
        await client.get(f"/v1/documents/{doc_id}", headers=auth(token("bob")))
    ).status_code == 404


async def test_flag_on_a_custodian_never_reaches_a_personal_document(client, comps, token, sample):
    comps.flags.set_rule(TAXPAYER_ACCESS, FlagRule(everyone=True))
    doc_id = await upload(client, token("alice"), sample.pdf)
    r = await client.get(f"/v1/documents/{doc_id}", headers=auth(_custodian(token, "alice")))
    assert r.status_code == 404
    assert (
        await client.get(f"/v1/documents/{doc_id}", headers=auth(token("alice")))
    ).status_code == 200


async def test_flag_on_a_revoked_grant_is_still_refused(client, comps, token, sample):
    comps.flags.set_rule(TAXPAYER_ACCESS, FlagRule(everyone=True))
    doc_id = await upload(client, token("alice"), sample.pdf)
    grant = f"g-{uuid.uuid4()}"
    delegate = token(
        "alice",
        act={"sub": "accountant-9"},
        scope="documents:read",
        tax_years=[2025],
        delegation_id=grant,
    )
    assert (await client.get(f"/v1/documents/{doc_id}", headers=auth(delegate))).status_code == 200
    # test-quality: allow-clock the revocation cache expires entries against the real clock
    now = datetime.now(UTC)
    comps.revoked.record(grant, now, now + timedelta(days=30))
    r = await client.get(f"/v1/documents/{doc_id}", headers=auth(delegate))
    assert r.status_code == 403
    assert r.json()["code"] == "grant_expired"


async def test_flag_off_a_custodian_token_reaches_nothing(client, comps, token, sample):
    client_a = f"tp-{uuid.uuid4()}"
    body = {
        "caseId": "case-1",
        "taxYear": 2025,
        "contentType": "application/pdf",
        "size": 10,
        "filename": "a.pdf",
    }
    r = await client.post("/v1/documents", json=body, headers=auth(_custodian(token, client_a)))
    assert r.status_code == 403


async def test_a_lost_record_refuses_the_custodian_like_a_delegate(client, comps, token, sample):
    comps.flags.set_rule(TAXPAYER_ACCESS, FlagRule(everyone=True))
    client_a = f"tp-{uuid.uuid4()}"
    custodian = _custodian(token, client_a)
    doc_id = await upload(client, custodian, sample.pdf)
    comps.audit.bus = None  # the record cannot be published
    r = await client.get(f"/v1/documents/{doc_id}", headers=auth(custodian))
    assert r.status_code == 503
    assert r.json()["code"] == "audit_unavailable"
    delegate = token(client_a, act={"sub": "acc-9"}, scope="documents:read", tax_years=[2025])
    r = await client.get(f"/v1/documents/{doc_id}", headers=auth(delegate))
    assert r.status_code == 503
    assert r.json()["code"] == "audit_unavailable"
