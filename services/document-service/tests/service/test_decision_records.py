"""PV08: every access decision of document-service is published as audit.decision.v1."""

from __future__ import annotations

import json

from .conftest import auth, upload

USER = "00000000-0000-4000-8000-0000000000a1"
ACCOUNTANT = "00000000-0000-4000-8000-0000000000b1"


async def _records(comps) -> list[dict]:
    """Every decision record on the test's own audit stream, oldest first."""
    info = await comps.bus.js.stream_info(comps.settings.audit_stream)
    out = []
    for seq in range(info.state.first_seq, info.state.last_seq + 1):
        msg = await comps.bus.js.get_msg(comps.settings.audit_stream, seq)
        out.append(json.loads(msg.data))
    return out


async def test_delegate_reads_and_refusals_are_recorded_owner_reads_are_not(
    client, comps, token, sample
):
    doc_id = await upload(client, token(USER), sample.pdf)  # an owner write: recorded
    assert (
        await client.get(f"/v1/documents/{doc_id}", headers=auth(token(USER)))
    ).status_code == 200
    reader = token(USER, act={"sub": ACCOUNTANT}, scope="documents:read", tax_years=[2025])
    r = await client.get(
        f"/v1/documents/{doc_id}", headers={**auth(reader), "X-Request-Id": "req-12345678"}
    )
    assert r.status_code == 200
    other_year = token(USER, act={"sub": ACCOUNTANT}, scope="documents:read", tax_years=[2024])
    assert (
        await client.get(f"/v1/documents/{doc_id}", headers=auth(other_year))
    ).status_code == 404

    records = await _records(comps)
    summary = [(r["permission"], r["result"], r["relationship"], r["reason"]) for r in records]
    assert summary == [
        ("document.upload", "allow", "owner", None),
        ("document.read", "allow", "delegate", None),
        ("document.read", "deny", None, "grant_year_mismatch"),
    ]
    delegate_read = records[1]
    assert delegate_read["service"] == "document-service"
    assert delegate_read["subject"] == USER
    assert delegate_read["actor"] == ACCOUNTANT
    assert delegate_read["resourceType"] == "document"
    assert delegate_read["resourceId"] == doc_id
    # O02: whose document it is, so audit-service lists the read for the owner ("who saw my data")
    assert delegate_read["owner"] == USER
    assert delegate_read["requestId"] == "req-12345678"
    assert comps.audit.counts == {"recorded": 3, "sampled_out": 1, "lost": 0}


async def test_an_id_that_is_not_a_uuid_is_recorded_without_it(client, comps, token):
    assert (
        await client.get("/v1/documents/0101010000", headers=auth(token(USER)))
    ).status_code == 404
    [record] = await _records(comps)
    assert record["reason"] == "not_found"
    assert record["resourceId"] is None


async def test_without_nats_a_delegate_is_refused_and_an_owner_goes_on(
    client, comps, token, sample
):
    doc_id = await upload(client, token(USER), sample.pdf)
    comps.audit.bus = None  # the record cannot be published
    reader = token(USER, act={"sub": ACCOUNTANT}, scope="documents:read", tax_years=[2025])
    r = await client.get(f"/v1/documents/{doc_id}", headers=auth(reader))
    assert r.status_code == 503
    assert r.json()["code"] == "audit_unavailable"
    r = await client.post(
        "/v1/documents",
        json={
            "caseId": "c-1",
            "taxYear": 2025,
            "contentType": "application/pdf",
            "size": 10,
            "filename": "a.pdf",
        },
        headers=auth(token(USER)),
    )
    assert r.status_code == 201
    assert comps.audit.counts["lost"] == 2


async def test_export_records_the_owner_and_refuses_a_delegate(client, comps, token):
    assert (await client.get("/v1/users/me/export", headers=auth(token(USER)))).status_code == 200
    delegate = token(USER, act={"sub": ACCOUNTANT}, scope="documents:read", tax_years=[2025])
    assert (await client.get("/v1/users/me/export", headers=auth(delegate))).status_code == 403
    records = await _records(comps)
    assert [(r["permission"], r["result"], r["reason"]) for r in records] == [
        ("account.export", "allow", None),
        ("account.export", "deny", "owner_in_person_required"),
    ]
