"""AC09 on the real local PostgreSQL, S3 and NATS: with flag ``privacy.taxpayer_keys`` new uploads go
under ``taxpayers/<id>/`` sealed with the taxpayer's data key; older plain objects keep working;
``user.deleted`` deletes the objects and shreds the key, so a copy kept elsewhere is unreadable."""

from __future__ import annotations

import json
import logging
from datetime import UTC, datetime, timedelta

import httpx
import pytest

from docscan.flags import TAXPAYER_KEYS, FlagRule
from docscan.models.envelope import DATA_KEY_ID, is_sealed_object, object_data, open_object
from docscan.services.datakeys import DataKeyError, build_taxpayer_keys
from docscan.services.retention import cleanup_export_copies

from .conftest import MIME, auth, upload
from .test_flow import run_worker


def _image():
    from docscan_bg.samples import make_document, make_variant, render_image

    base = make_document("sb_45_5", "standard", seed=5, index=0)
    data, ctype = make_variant(render_image(base.pdf), "blur", "t")
    return data, MIME[ctype]


def _keys_on(comps) -> None:
    comps.flags.set_rule(TAXPAYER_KEYS, FlagRule(everyone=True))


async def _uploaded(client, worker, tok, data, ctype) -> str:
    doc_id = await upload(client, tok, data, content_type=ctype)
    r = await client.post(f"/v1/documents/{doc_id}/complete", headers=auth(tok))
    assert r.status_code == 202, r.text
    await run_worker(worker)
    return doc_id


async def test_flag_on_new_upload_is_sealed_under_the_taxpayer_prefix(client, comps, worker, token):
    _keys_on(comps)
    data, ctype = _image()
    tok = token("alice")
    doc_id = await _uploaded(client, worker, tok, data, ctype)

    row = comps.db.get_document(doc_id)
    assert (
        row["storage_key"]
        == f"{comps.settings.s3_prefix}taxpayers/alice/documents/{doc_id}/original"
    )
    assert row["object_key_id"] == DATA_KEY_ID
    stored = comps.storage.get(row["storage_key"])
    assert is_sealed_object(stored)
    assert stored != data
    page = comps.storage.get(comps.storage.page_key(row["storage_key"], 0))
    assert is_sealed_object(page)  # the page image the pipeline read is sealed too
    assert comps.service.keys.store.find("alice").key is not None

    body = (await client.get(f"/v1/documents/{doc_id}", headers=auth(tok))).json()
    assert body["status"] in {"done", "needs_review", "unknown"}
    png = await client.get(f"/v1/documents/{doc_id}/pages/0.png", headers=auth(tok))
    assert png.status_code == 200
    assert png.content.startswith(b"\x89PNG")


async def test_a_plain_document_from_before_keeps_working_next_to_a_sealed_one(
    client, comps, worker, token
):
    data, ctype = _image()
    tok = token("alice")
    old = await _uploaded(client, worker, tok, data, ctype)  # flag off: the old layout, plain
    _keys_on(comps)
    new = await _uploaded(client, worker, tok, data, ctype)

    old_row, new_row = comps.db.get_document(old), comps.db.get_document(new)
    assert old_row["object_key_id"] is None
    assert "/taxpayers/" not in f"/{old_row['storage_key']}"
    assert comps.storage.get(old_row["storage_key"]) == data
    assert new_row["object_key_id"] == DATA_KEY_ID
    for doc_id in (old, new):
        png = await client.get(f"/v1/documents/{doc_id}/pages/0.png", headers=auth(tok))
        assert png.status_code == 200
        assert png.content.startswith(b"\x89PNG")
    # deleting a sealed document removes its folder under the taxpayer prefix
    assert (await client.delete(f"/v1/documents/{new}", headers=auth(tok))).status_code == 204
    left = comps.storage.client.list_objects_v2(
        Bucket=comps.storage.bucket, Prefix=comps.storage.object_prefix(new_row["storage_key"])
    )
    assert left["KeyCount"] == 0


async def test_user_deleted_removes_the_objects_and_shreds_the_key(
    client, comps, worker, token, caplog
):
    _keys_on(comps)
    data, ctype = _image()
    doc_id = await _uploaded(client, worker, token("alice"), data, ctype)
    row = comps.db.get_document(doc_id)
    backup = comps.storage.get(row["storage_key"])  # a copy a backup of the store still holds
    dek = comps.service.keys.read_key("alice")
    assert open_object(dek, backup, object_data("alice", doc_id, "original")) == data

    await comps.bus.js.publish(
        comps.settings.user_deleted_subject, json.dumps({"userId": "alice"}).encode()
    )
    with caplog.at_level(logging.INFO, logger="audit.crypto"):
        for _ in range(20):
            if await worker.poll_user_deleted(timeout=0.5):
                break

    assert comps.db.get_document(doc_id) is None
    listing = comps.storage.client.list_objects_v2(
        Bucket=comps.storage.bucket, Prefix=comps.storage.taxpayer_prefix("alice")
    )
    assert listing["KeyCount"] == 0
    stored = comps.service.keys.store.find("alice")
    assert stored.key is None
    assert stored.shredded_at is not None
    # nothing in this service can open the backup's copy any more: a fresh process has no key
    with pytest.raises(DataKeyError):
        build_taxpayer_keys(comps.settings, comps.db).read_key("alice")
    with pytest.raises(DataKeyError):  # and no new key is made for an erased taxpayer
        build_taxpayer_keys(comps.settings, comps.db).write_key("alice")
    # (the API process read the key before: its cache keeps it at most data_key_cache_seconds)
    lines = [r for r in caplog.records if r.name == "audit.crypto"]
    assert len(lines) == 1
    assert lines[0].ctx["taxpayerId"] == "alice"


async def test_the_export_links_a_plain_copy_of_a_sealed_original(client, comps, worker, token):
    _keys_on(comps)
    data, ctype = _image()
    doc_id = await _uploaded(client, worker, token("alice"), data, ctype)

    r = await client.get("/v1/users/me/export", headers=auth(token("alice")))
    link = r.json()["documents"][0]["downloadUrl"]
    async with httpx.AsyncClient() as raw:
        got = await raw.get(link)
    assert got.status_code == 200
    assert got.content == data
    assert doc_id in link
    assert "/taxpayers/" not in link

    # test-quality: allow-clock cleanup compares with the real upload time of the stored copy
    later = datetime.now(UTC) + timedelta(hours=1)
    # the original and its one page image (V49)
    assert len(r.json()["documents"][0]["pages"]) == 1
    assert cleanup_export_copies(comps.storage, comps.settings.export_url_ttl, now=later) == 2


async def test_kek_rotation_rewraps_the_keys(client, comps, worker, token):
    import base64
    from dataclasses import replace

    _keys_on(comps)
    data, ctype = _image()
    doc_id = await _uploaded(client, worker, token("alice"), data, ctype)
    dev = base64.b64encode(comps.service.keys.wrapper.ring.key("dev-insecure-kek")).decode()
    new = base64.b64encode(bytes([7]) * 32).decode()
    rotated = build_taxpayer_keys(
        replace(comps.settings, data_keks=f"dev-insecure-kek:{dev},k2:{new}", data_kek_active="k2"),
        comps.db,
    )
    while rotated.rewrap_batch(50):
        pass
    assert rotated.store.find("alice").key.kek_id == "k2"
    retired = build_taxpayer_keys(replace(comps.settings, data_keks=f"k2:{new}"), comps.db)
    row = comps.db.get_document(doc_id)
    sealed = comps.storage.get(row["storage_key"])
    assert (
        open_object(retired.read_key("alice"), sealed, object_data("alice", doc_id, "original"))
        == data
    )
