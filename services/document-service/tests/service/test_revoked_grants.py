"""PV11: a revoked grant is refused at once (403 grant_expired) although its delegated token is
still valid, and the follower fills the cache from the GRANTS stream (real local NATS)."""

from __future__ import annotations

import asyncio
import json
import uuid
from datetime import UTC, datetime, timedelta

from docscan.events.revoked import RevokedGrantFollower

from .conftest import auth, upload


def _delegate(token, grant_id: str) -> str:
    return token(
        "alice",
        act={"sub": "accountant-9"},
        scope="documents:read documents:write",
        tax_years=[2025],
        delegation_id=grant_id,
    )


async def test_revoked_grant_is_refused_with_grant_expired(client, comps, token, sample):
    doc_id = await upload(client, token("alice"), sample.pdf)
    grant = f"g-{uuid.uuid4()}"
    delegate = _delegate(token, grant)
    assert (await client.get(f"/v1/documents/{doc_id}", headers=auth(delegate))).status_code == 200

    # test-quality: allow-clock the revocation cache expires entries against the real clock
    now = datetime.now(UTC)
    comps.revoked.record(grant, now, now + timedelta(days=30))
    for method, path in (
        ("GET", f"/v1/documents/{doc_id}"),
        ("GET", f"/v1/documents/{doc_id}/pages/0.png"),
        ("GET", "/v1/documents?caseId=case-1"),
        ("GET", "/v1/documents/00000000-0000-0000-0000-000000000000"),
    ):
        r = await client.request(method, path, headers=auth(delegate))
        assert r.status_code == 403, path
        assert r.json()["code"] == "grant_expired", path
    body = {
        "caseId": "case-1",
        "taxYear": 2025,
        "contentType": "application/pdf",
        "size": 10,
        "filename": "a.pdf",
    }
    r = await client.post("/v1/documents", json=body, headers=auth(delegate))
    assert r.status_code == 403
    assert r.json()["code"] == "grant_expired"
    # the owner and another grant are not affected
    assert (
        await client.get(f"/v1/documents/{doc_id}", headers=auth(token("alice")))
    ).status_code == 200
    other = _delegate(token, f"g-{uuid.uuid4()}")
    assert (await client.get(f"/v1/documents/{doc_id}", headers=auth(other))).status_code == 200


def _event(grant_id: str) -> bytes:
    # test-quality: allow-clock the revocation cache expires entries against the real clock
    now = datetime.now(UTC)
    expires = (now + timedelta(days=30)).isoformat()
    return json.dumps(
        {"grantId": grant_id, "occurredAt": now.isoformat(), "expiresAt": expires}
    ).encode()


async def _wait_for(cache, grant_id: str) -> bool:
    for _ in range(100):
        if grant_id in cache.ids():
            return True
        # test-quality: allow-sleep polls the follower cache fed by real NATS, bounded by 100 tries
        await asyncio.sleep(0.05)
    return False


async def test_revoked_grant_follower_replays_the_window_and_follows_new_events(comps):
    s = comps.settings
    await comps.bus.ensure_stream(s.grants_stream, s.grants_stream_subjects)
    await comps.bus.js.publish(s.grant_revoked_subject, _event("g-before"), stream=s.grants_stream)
    await RevokedGrantFollower(s, comps.bus, comps.revoked).start()
    assert await _wait_for(comps.revoked, "g-before")
    await comps.bus.js.publish(s.grant_revoked_subject, _event("g-after"), stream=s.grants_stream)
    assert await _wait_for(comps.revoked, "g-after")
