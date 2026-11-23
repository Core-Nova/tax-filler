"""Upload URLs are signed for the public endpoint; server-side calls keep the internal one."""

from __future__ import annotations

from urllib.parse import urlparse

from docscan.api.config import Settings
from docscan.api.storage import Storage

INTERNAL = "http://seaweedfs.data.svc:8333"
PUBLIC = "https://s3.taxfiller.localhost"


def _storage(public: str | None) -> Storage:
    settings = Settings(s3_endpoint=INTERNAL, s3_public_endpoint=public or "")
    return Storage(settings)


def test_signing_endpoint_defaults_to_internal():
    assert Settings(s3_endpoint=INTERNAL).signing_endpoint == INTERNAL
    assert Settings(s3_endpoint=INTERNAL, s3_public_endpoint="  ").signing_endpoint == INTERNAL


def test_signing_endpoint_uses_public_when_set():
    assert Settings(s3_endpoint=INTERNAL, s3_public_endpoint=PUBLIC).signing_endpoint == PUBLIC


def test_url_is_signed_for_the_public_host_only():
    storage = _storage(PUBLIC)
    url = urlparse(storage.presign_put("u/1/original", "image/png", 10))
    assert f"{url.scheme}://{url.netloc}" == PUBLIC
    assert url.path == "/documents/u/1/original"  # path-style addressing
    assert "X-Amz-Signature" in url.query
    # server-side operations keep the internal endpoint
    assert storage.client.meta.endpoint_url == INTERNAL


def test_unset_public_endpoint_signs_for_internal_and_shares_the_client():
    storage = _storage(None)
    url = urlparse(storage.presign_put("k", "image/png", 10))
    assert f"{url.scheme}://{url.netloc}" == INTERNAL
    assert storage._signer is storage.client
