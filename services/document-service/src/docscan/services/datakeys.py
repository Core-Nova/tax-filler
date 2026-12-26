"""The taxpayers' data keys (AC09) and the objects sealed with them.

``TaxpayerKeys`` creates a taxpayer's DEK on first use, unwraps it with the KEK ring (cached for
``DOCUMENT_DATA_KEY_CACHE_SECONDS``), rewraps keys when the active KEK changes and shreds a key
on erasure. ``SealedObjects`` reads and writes a document's original and page images: sealed
with the taxpayer's DEK when the document says so (``object_key_id``), plain otherwise; reads
recognise a sealed object by its header, so plain objects of every earlier document keep working
whatever the flag says now. Logs ids and counts only; the shred writes one ``audit.crypto`` line.
"""

from __future__ import annotations

import logging
from typing import Any, Self

from docscan.clients.storage import Storage
from docscan.config import Settings
from docscan.logs import ctx
from docscan.models.envelope import (
    DATA_KEY_ID,
    DataKeyWrapper,
    EnvelopeError,
    KeyRing,
    TtlCache,
    is_sealed_object,
    object_data,
    open_object,
    seal_object,
)
from docscan.repositories.db import Database
from docscan.repositories.keystore import KeyStore

log = logging.getLogger("docscan.datakeys")
audit = logging.getLogger("audit.crypto")


class DataKeyError(Exception):
    """The taxpayer's data key is gone (shredded) or cannot be used here. Never holds a key."""

    @classmethod
    def keks_not_set(cls) -> Self:
        return cls("DOCUMENT_DATA_KEKS must be set behind an https issuer")

    @classmethod
    def no_key(cls) -> Self:
        return cls("the taxpayer has no data key")

    @classmethod
    def shredded(cls) -> Self:
        return cls("the taxpayer's data key was shredded")

    @classmethod
    def key_not_opened(cls) -> Self:
        return cls("the taxpayer's data key could not be opened")

    @classmethod
    def object_not_opened(cls) -> Self:
        return cls("the stored object could not be opened")


class TaxpayerKeys:
    def __init__(
        self, store: KeyStore, ring: KeyRing, cache: TtlCache[str, bytes], https_issuer: bool
    ):
        self.store, self.wrapper, self.cache = store, DataKeyWrapper(ring), cache
        self.https_issuer = https_issuer

    def write_key(self, taxpayer_id: str) -> bytes:
        """The DEK to seal with, made on first use (another process racing for it wins or
        loses; both then use the stored one)."""
        cached = self.cache.get(taxpayer_id)
        if cached is not None:
            return cached
        stored = self.store.find(taxpayer_id)
        if stored is None:
            if self.wrapper.ring.development and self.https_issuer:
                raise DataKeyError.keks_not_set()
            wrapped = self.wrapper.wrap(DataKeyWrapper.new_data_key(), taxpayer_id)
            self.store.insert_if_absent(taxpayer_id, wrapped)
            stored = self.store.find(taxpayer_id)
        return self._open(taxpayer_id, stored)

    def read_key(self, taxpayer_id: str) -> bytes:
        cached = self.cache.get(taxpayer_id)
        if cached is not None:
            return cached
        stored = self.store.find(taxpayer_id)
        if stored is None:
            raise DataKeyError.no_key()
        return self._open(taxpayer_id, stored)

    def shred(self, taxpayer_id: str, reason: str) -> bool:
        """Crypto-shred: destroys the wrapped DEK, so every copy of the taxpayer's sealed objects
        (a replica, a backup of the store, a missed object) can no longer be opened."""
        destroyed = self.store.shred(taxpayer_id)
        self.cache.evict(taxpayer_id)
        audit.info(
            "taxpayer data key shredded",
            extra=ctx(taxpayerId=taxpayer_id, reason=reason, keyDestroyed=destroyed),
        )
        return destroyed

    def rewrap_batch(self, limit: int) -> int:
        """Rewraps up to ``limit`` keys still wrapped with an older KEK; returns how many moved."""
        moved = 0
        for row in self.store.wrapped_with_other_kek(self.wrapper.ring.active_id, limit):
            assert row.key is not None
            try:
                dek = self.wrapper.unwrap(row.key, row.taxpayer_id)
            except EnvelopeError:
                log.warning("data key not rewrapped", extra=ctx(kek=row.key.kek_id))
                continue
            if self.store.rewrap(row.taxpayer_id, row.key, self.wrapper.wrap(dek, row.taxpayer_id)):
                moved += 1
        if moved:
            log.info("data keys rewrapped", extra=ctx(count=moved))
        return moved

    def _open(self, taxpayer_id: str, stored: Any) -> bytes:
        if stored is None or stored.key is None:
            raise DataKeyError.shredded()
        try:
            dek = self.wrapper.unwrap(stored.key, taxpayer_id)
        except EnvelopeError:
            raise DataKeyError.key_not_opened() from None
        self.cache.put(taxpayer_id, dek)
        return dek


def taxpayer_of(doc: dict[str, Any]) -> str:
    taxpayer: str = doc.get("taxpayer_id") or doc["owner_id"]
    return taxpayer


TEXT_PART = "text"


class SealedObjects:
    """A document's objects through its taxpayer's data key. ``part`` is ``original``,
    ``page/<n>`` or ``text`` (the recognised text); it is bound into the associated data with the
    taxpayer and the document."""

    def __init__(self, storage: Storage, keys: TaxpayerKeys):
        self.storage, self.keys = storage, keys

    def key_of(self, doc: dict[str, Any], part: str) -> str:
        if part == "original":
            original: str = doc["storage_key"]
            return original
        if part == TEXT_PART:
            return self.storage.text_key(doc["storage_key"])
        return self.storage.page_key(doc["storage_key"], int(part.split("/", 1)[1]))

    def read(self, doc: dict[str, Any], part: str = "original") -> bytes:
        """The plaintext of a stored part. Raises ``ObjectMissingError`` and, for a sealed object
        whose key is gone, :class:`DataKeyError`."""
        data = self.storage.get(self.key_of(doc, part))
        if not is_sealed_object(data):
            return data
        dek = self.keys.read_key(taxpayer_of(doc))
        try:
            return open_object(dek, data, object_data(taxpayer_of(doc), str(doc["id"]), part))
        except EnvelopeError:
            raise DataKeyError.object_not_opened() from None

    def write(self, doc: dict[str, Any], part: str, data: bytes, content_type: str) -> None:
        """Seals ``data`` when the document's objects are sealed, then stores it."""
        if doc.get("object_key_id") == DATA_KEY_ID:
            dek = self.keys.write_key(taxpayer_of(doc))
            data = seal_object(dek, data, object_data(taxpayer_of(doc), str(doc["id"]), part))
            content_type = "application/octet-stream"
        self.storage.put(self.key_of(doc, part), data, content_type)

    def ensure_sealed(self, doc: dict[str, Any]) -> bool:
        """Seals the uploaded original in place when the document wants it and it is still plain
        (idempotent: a repeat after a crash finds it sealed). True when it sealed now."""
        if doc.get("object_key_id") != DATA_KEY_ID:
            return False
        key = doc["storage_key"]
        if is_sealed_object(self.storage.get_head_bytes(key, 8)):
            return False
        self.write(doc, "original", self.storage.get(key), doc["content_type"])
        log.info("original sealed", extra=ctx(documentId=str(doc["id"])))
        return True


def build_taxpayer_keys(settings: Settings, db: Database) -> TaxpayerKeys:
    """The key service of a process: ``DOCUMENT_DATA_KEKS`` when set, else the development ring."""
    ring = (
        KeyRing.parse(settings.data_keks, settings.data_kek_active, "DOCUMENT_DATA_KEKS")
        if settings.data_keks.strip()
        else KeyRing.development_ring()
    )
    cache: TtlCache[str, bytes] = TtlCache(
        settings.data_key_cache_seconds, settings.data_key_cache_size
    )
    return TaxpayerKeys(KeyStore(db), ring, cache, settings.issuer.startswith("https://"))
