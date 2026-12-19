"""clients/storage.py against the real S3 (SeaweedFS): pre-signed PUT then GET, the size and type
bindings of the upload URL, head, ranged reads, listing and delete. Keys live under a per-test
prefix of the existing bucket (the service has no right to create buckets); the fixture removes
everything below it."""

from __future__ import annotations

import uuid
from dataclasses import replace

import httpx
import pytest

from docscan.clients.storage import ObjectMissingError, Storage
from docscan.config import Settings

NEEDS = ("S3",)
PDF = b"%PDF-1.4\n% synthetic test object\n" + bytes(range(256)) * 4


@pytest.fixture
def storage():
    """The service's Storage on a key prefix of its own; everything below it is removed."""
    s = replace(Settings(), s3_prefix=f"test-{uuid.uuid4().hex[:10]}/")
    store = Storage(s)
    try:
        yield store
    finally:
        store.delete_prefix(s.s3_prefix)


def key_of(storage, name: str = "original") -> str:
    return f"{storage.prefix}it/{uuid.uuid4()}/{name}"


async def put_url(url: str, data: bytes, content_type: str) -> httpx.Response:
    async with httpx.AsyncClient() as raw:
        return await raw.put(url, content=data, headers={"Content-Type": content_type})


async def test_presigned_put_then_get_returns_the_same_bytes(storage):
    key = key_of(storage)
    r = await put_url(storage.presign_put(key, "application/pdf", len(PDF)), PDF, "application/pdf")
    assert r.status_code in (200, 201, 204), r.text

    meta = storage.head(key)
    assert meta["ContentLength"] == len(PDF)
    assert meta["ContentType"] == "application/pdf"
    assert storage.get(key) == PDF
    async with httpx.AsyncClient() as raw:
        got = await raw.get(storage.presign_get(key, 60, "scan.pdf"))
    assert got.status_code == 200
    assert got.content == PDF
    assert "scan.pdf" in got.headers["content-disposition"]


async def test_the_upload_url_is_bound_to_the_declared_size(storage):
    key = key_of(storage)
    url = storage.presign_put(key, "application/pdf", len(PDF))
    r = await put_url(url, PDF + b"extra", "application/pdf")
    assert r.status_code >= 400
    assert not storage.exists(key)


async def test_the_upload_url_is_bound_to_the_declared_type(storage):
    key = key_of(storage)
    url = storage.presign_put(key, "application/pdf", len(PDF))
    r = await put_url(url, PDF, "text/html")
    assert r.status_code >= 400
    assert not storage.exists(key)


async def test_an_expired_or_tampered_url_is_refused(storage):
    key = key_of(storage)
    url = storage.presign_put(key, "application/pdf", len(PDF))
    other = url.replace(key.rsplit("/", 2)[1], str(uuid.uuid4()))
    r = await put_url(other, PDF, "application/pdf")
    assert r.status_code >= 400


async def test_ranged_read_put_stream_and_listing(storage):
    prefix = f"{storage.prefix}it/{uuid.uuid4()}/"
    storage.put(prefix + "a", PDF, "application/pdf")
    storage.put(prefix + "b", b"second", "text/plain")

    assert storage.get_head_bytes(prefix + "a", 8) == PDF[:8]
    assert sorted(storage.keys(prefix)) == [prefix + "a", prefix + "b"]
    assert storage.keys(prefix + "zz") == []


async def test_delete_object_delete_prefix_and_missing_keys(storage):
    prefix = f"{storage.prefix}it/{uuid.uuid4()}/"
    for name in ("one", "two", "three"):
        storage.put(prefix + name, b"x" * 10, "application/octet-stream")

    storage.delete_object(prefix + "one")
    assert not storage.exists(prefix + "one")
    storage.delete_object(prefix + "one")  # a missing key is not an error
    assert storage.delete_prefix(prefix) == 2
    assert storage.keys(prefix) == []
    with pytest.raises(ObjectMissingError):
        storage.get(prefix + "two")
    with pytest.raises(ObjectMissingError):
        storage.head(prefix + "two")


async def test_ping_reaches_the_bucket(storage):
    storage.ping()
