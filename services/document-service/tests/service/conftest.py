"""Integration fixtures: real local PostgreSQL, S3 and NATS. Every test gets its own schema,
bucket prefix, stream and subjects, removed afterwards."""

from __future__ import annotations

import contextlib
import time
import uuid
from collections.abc import Callable
from dataclasses import replace
from functools import partial

import httpx
import jwt
import pytest
import pytest_asyncio
from cryptography.hazmat.primitives.asymmetric import rsa

from docscan.api.app import Components, build_components, create_app
from docscan.clients.tokens import TokenVerifier
from docscan.config import Settings
from docscan.events.worker import Worker
from docscan_bg.samples import SampleDoc, make_document

ISSUER = "http://issuer.test"
AUDIENCE = "taxfiller-api"
MIME = {"jpg": "image/jpeg", "jpeg": "image/jpeg", "png": "image/png"}


@pytest.fixture(scope="session")
def rsa_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture(scope="session")
def other_key():
    return rsa.generate_private_key(public_exponent=65537, key_size=2048)


@pytest.fixture(scope="session")
def sample() -> SampleDoc:
    return make_document("smetka_izplateni_sumi", "standard", seed=5, index=0)


@pytest.fixture(scope="session")
def sample_sb() -> SampleDoc:
    return make_document("sb_45_1", "label_value", seed=5, index=0)


def make_token(key, sub: str = "user-1", **overrides) -> str:
    # test-quality: allow-clock token iat/exp are checked against the real clock by the service
    now = int(time.time())
    claims = {
        "sub": sub,
        "iss": ISSUER,
        "aud": AUDIENCE,
        "iat": now,
        "exp": now + 600,
        "scope": "documents:read documents:write",
    }
    claims.update(overrides)
    claims = {k: v for k, v in claims.items() if v is not None}
    return jwt.encode(claims, key, algorithm="RS256", headers={"typ": "at+jwt"})


def _signed(rsa_key, sub: str = "user-1", **overrides) -> str:
    return make_token(rsa_key, sub, **overrides)


@pytest.fixture
def token(rsa_key) -> Callable[..., str]:
    return partial(_signed, rsa_key)


def auth(tok: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {tok}"}


@pytest.fixture
def settings() -> Settings:
    u = uuid.uuid4().hex[:10]
    return replace(
        Settings(),
        db_schema=f"t_{u}",
        s3_prefix=f"test-{u}/",
        stream=f"DOC_{u}",
        subject_prefix=f"t{u}.document",
        identity_stream=f"ID_{u}",
        user_deleted_subject=f"t{u}.user.deleted",
        erasure_completed_subject=f"t{u}.user.erasure_completed",
        identity_stream_subjects=f"t{u}.user.>",
        filing_stream=f"FIL_{u}",
        case_deleted_subject=f"t{u}.case.deleted",
        health_data_erased_subject=f"t{u}.case.health_data_erased",
        filing_stream_subjects=f"t{u}.case.>",
        consumer_prefix=f"c{u}",
        audit_stream=f"AUD_{u}",
        audit_subject_prefix=f"t{u}.audit",
        search_stream=f"SRCH_{u}",
        search_subject_prefix=f"t{u}.search",
        grants_stream=f"GR_{u}",
        grants_subject_prefix=f"t{u}.identity.grant",
        compliance_stream=f"COMP_{u}",
        compliance_stream_subjects=f"t{u}.compliance.>",
        evidence_released_subject=f"t{u}.compliance.aml.evidence_released.v1",
        evidence_checked_subject=f"t{u}.compliance.aml.evidence_checked.v1",
        issuer=ISSUER,
        audience=AUDIENCE,
    )


@pytest_asyncio.fixture
async def comps(settings, rsa_key) -> Components:
    verifier = TokenVerifier(
        ISSUER, AUDIENCE, key=rsa_key.public_key(), service_audience="document-service"
    )
    c = build_components(settings, verifier)
    c.db.open()
    await c.bus.connect()
    try:
        yield c
    finally:
        for name in (
            settings.stream,
            settings.identity_stream,
            settings.filing_stream,
            settings.audit_stream,
            settings.search_stream,
            settings.grants_stream,
            settings.compliance_stream,
        ):
            with contextlib.suppress(Exception):
                await c.bus.js.delete_stream(name)
        await c.bus.close()
        c.storage.delete_prefix(settings.s3_prefix)
        c.db.drop_schema()
        c.db.close()


@pytest_asyncio.fixture
async def client(comps):
    app = create_app(comps)
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as http:
        yield http


@pytest_asyncio.fixture
async def worker(comps) -> Worker:
    w = Worker(comps.settings, comps.db, comps.storage, comps.bus, backoff_base=0.05)
    await w.setup()
    return w


async def upload(client, tok, data: bytes, content_type="application/pdf", **body) -> str:
    """create -> PUT to the pre-signed URL -> returns the document id (not yet completed)."""
    payload = {
        "caseId": "case-1",
        "taxYear": 2025,
        "contentType": content_type,
        "size": len(data),
        # the extension must fit the declared type (P08)
        "filename": "scan." + {"image/jpeg": "jpg", "image/png": "png"}.get(content_type, "pdf"),
        **body,
    }
    r = await client.post("/v1/documents", json=payload, headers=auth(tok))
    assert r.status_code == 201, r.text
    created = r.json()
    async with httpx.AsyncClient() as raw:
        put = await raw.put(
            created["uploadUrl"], content=data, headers={"Content-Type": content_type}
        )
    assert put.status_code in (200, 201, 204), put.text
    return created["documentId"]
