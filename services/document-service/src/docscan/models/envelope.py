"""Envelope encryption (AC09): each taxpayer has a data key (DEK) that seals the taxpayer's stored
objects; the DEK is stored only wrapped by a key-encryption key (KEK) of a key ring, so a KEK can
be rotated and destroying a wrapped DEK makes every copy of that taxpayer's objects unreadable
(crypto-shredding). The same design as libs/security ``bg.taxfiller.security.envelope`` in
Kotlin. Nothing here logs or prints a key or a value.

Objects are sealed in the service (client-side, AES-256-GCM) rather than with SSE-C: uploads go
straight from the browser to the store with a pre-signed URL, and SSE-C would need the key in the
browser's request; client-side sealing also works the same on every S3 store and the store never
sees plaintext or keys.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import os
import re
import threading
import time
from collections import OrderedDict
from collections.abc import Callable
from dataclasses import dataclass
from typing import Self

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

KEY_BYTES = 32
IV_BYTES = 12
TAG_BYTES = 16
KEY_ID = re.compile(r"^[A-Za-z0-9_.-]{1,32}$")
# Marks a sealed object: "TFDK", format version 1. No PDF, JPEG or PNG starts with it.
OBJECT_MAGIC = b"TFDK\x01"
# The value of ``document.object_key_id`` for an object sealed with its taxpayer's DEK (version 1)
DATA_KEY_ID = "dek:1"
DEV_KEK_ID = "dev-insecure-kek"


class EnvelopeError(Exception):
    """A key or object could not be wrapped, unwrapped, sealed or opened. Never holds a value."""

    @classmethod
    def too_short(cls) -> Self:
        return cls("the sealed value is too short")

    @classmethod
    def not_opened(cls) -> Self:
        return cls("the sealed value could not be opened")

    @classmethod
    def unknown_kek(cls, kek_id: str) -> Self:
        return cls(f"unknown key-encryption key id {kek_id}")

    @classmethod
    def wrapped_unreadable(cls) -> Self:
        return cls("the wrapped key is not readable")

    @classmethod
    def wrapped_wrong_length(cls) -> Self:
        return cls("the wrapped key has the wrong length")

    @classmethod
    def not_sealed(cls) -> Self:
        return cls("the object is not sealed")


class KeyRingError(ValueError):
    """A key ring or its setting is not usable. ``name`` is the setting's name; never a key."""

    @classmethod
    def empty(cls) -> Self:
        return cls("the key ring has no key")

    @classmethod
    def active_not_in_ring(cls) -> Self:
        return cls("the active key id is not in the key ring")

    @classmethod
    def bad_key_id(cls, name: str) -> Self:
        return cls(f"{name} has a key id that is not valid")

    @classmethod
    def duplicate_key_id(cls, name: str) -> Self:
        return cls(f"{name} lists a key id twice")

    @classmethod
    def no_key(cls, name: str) -> Self:
        return cls(f"{name} has no key")

    @classmethod
    def active_not_in_setting(cls, name: str) -> Self:
        return cls(f"the active key of {name} is not in {name}")

    @classmethod
    def not_base64(cls, name: str) -> Self:
        return cls(f"{name} has a key that is not base64")

    @classmethod
    def wrong_size(cls, name: str) -> Self:
        return cls(f"{name} keys must be {KEY_BYTES} bytes (AES-256)")


class CacheLimitError(ValueError):
    def __init__(self) -> None:
        super().__init__("a cache needs a time to live >= 0 and room for one entry")


def seal(key: bytes, plaintext: bytes, associated: bytes) -> bytes:
    """``iv | ciphertext | tag`` under ``key``; ``associated`` must be given again to open it."""
    iv = os.urandom(IV_BYTES)
    return iv + AESGCM(key).encrypt(iv, plaintext, associated)


def open_sealed(key: bytes, sealed: bytes, associated: bytes) -> bytes:
    """Opens what :func:`seal` made; :class:`EnvelopeError` for another key, other associated
    data or a changed byte."""
    if len(sealed) < IV_BYTES + TAG_BYTES:
        raise EnvelopeError.too_short()
    try:
        return AESGCM(key).decrypt(sealed[:IV_BYTES], sealed[IV_BYTES:], associated)
    except InvalidTag:
        raise EnvelopeError.not_opened() from None


@dataclass(frozen=True)
class WrappedKey:
    """A data key as stored: the KEK id and base64(iv | wrapped key | tag)."""

    kek_id: str
    wrapped: str

    def __repr__(self) -> str:  # never the wrapped bytes
        return f"WrappedKey(kek_id={self.kek_id!r})"


class KeyRing:
    """KEKs by id and the active one. ``development`` marks the public fallback ring, which the
    service refuses to wrap with behind an https issuer."""

    def __init__(self, keys: dict[str, bytes], active: str = "", development: bool = False):
        if not keys:
            raise KeyRingError.empty()
        self._keys = dict(keys)
        self.active_id = active.strip() or next(iter(self._keys))
        if self.active_id not in self._keys:
            raise KeyRingError.active_not_in_ring()
        self.development = development

    def key(self, kek_id: str) -> bytes | None:
        return self._keys.get(kek_id)

    @property
    def ids(self) -> frozenset[str]:
        return frozenset(self._keys)

    @classmethod
    def parse(cls, spec: str, active: str, name: str) -> KeyRing:
        """``kid1:base64key,kid2:base64key`` (32 bytes each); ``name`` is the setting's name for
        error messages, which never contain a key."""
        keys: dict[str, bytes] = {}
        for item in (part.strip() for part in spec.split(",")):
            if not item:
                continue
            kid, _, encoded = item.partition(":")
            if not KEY_ID.match(kid):
                raise KeyRingError.bad_key_id(name)
            if kid in keys:
                raise KeyRingError.duplicate_key_id(name)
            keys[kid] = _decode(encoded, name)
        if not keys:
            raise KeyRingError.no_key(name)
        if active.strip() and active.strip() not in keys:
            raise KeyRingError.active_not_in_setting(name)
        return cls(keys, active)

    @classmethod
    def development_ring(cls) -> KeyRing:
        """A fixed, public KEK for local runs and tests: anything wrapped with it is as good as
        unwrapped."""
        key = hashlib.sha256(b"document-service development data KEK, public and not secret")
        return cls({DEV_KEK_ID: key.digest()}, DEV_KEK_ID, development=True)


def _decode(encoded: str, name: str) -> bytes:
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError):
        raise KeyRingError.not_base64(name) from None
    if len(raw) != KEY_BYTES:
        raise KeyRingError.wrong_size(name)
    return raw


class DataKeyWrapper:
    """Makes, wraps and unwraps data keys with a :class:`KeyRing`. The associated data of a wrap
    is the owner (``dek|<taxpayer>``), so a wrapped key copied to another owner does not open."""

    def __init__(self, ring: KeyRing):
        self.ring = ring

    @staticmethod
    def new_data_key() -> bytes:
        return os.urandom(KEY_BYTES)

    def wrap(self, dek: bytes, owner: str) -> WrappedKey:
        kek = self.ring.key(self.ring.active_id)
        assert kek is not None
        sealed = seal(kek, dek, _owner_data(owner))
        return WrappedKey(self.ring.active_id, base64.b64encode(sealed).decode("ascii"))

    def unwrap(self, key: WrappedKey, owner: str) -> bytes:
        kek = self.ring.key(key.kek_id)
        if kek is None:
            raise EnvelopeError.unknown_kek(key.kek_id)
        try:
            raw = base64.b64decode(key.wrapped, validate=True)
        except (binascii.Error, ValueError):
            raise EnvelopeError.wrapped_unreadable() from None
        dek = open_sealed(kek, raw, _owner_data(owner))
        if len(dek) != KEY_BYTES:
            raise EnvelopeError.wrapped_wrong_length()
        return dek

    def needs_rewrap(self, key: WrappedKey) -> bool:
        return key.kek_id != self.ring.active_id


def _owner_data(owner: str) -> bytes:
    return f"dek|{owner}".encode()


def object_data(taxpayer_id: str, document_id: str, part: str) -> bytes:
    """Associated data of a sealed object: the taxpayer, the document and the part (``original``,
    ``page/3``), so an object copied to another document, part or taxpayer does not open."""
    return f"{taxpayer_id}|{document_id}|{part}".encode()


def seal_object(dek: bytes, data: bytes, associated: bytes) -> bytes:
    return OBJECT_MAGIC + seal(dek, data, associated)


def is_sealed_object(data: bytes) -> bool:
    return data.startswith(OBJECT_MAGIC)


def open_object(dek: bytes, data: bytes, associated: bytes) -> bytes:
    if not is_sealed_object(data):
        raise EnvelopeError.not_sealed()
    return open_sealed(dek, data[len(OBJECT_MAGIC) :], associated)


class TtlCache[K, V]:
    """Bounded cache with a time to live, for unwrapped data keys: a key stays at most ``ttl``
    seconds after it was put, so a key destroyed by another process stops being usable here within
    ``ttl``. When full, the entry put earliest goes first. Thread-safe."""

    def __init__(
        self, ttl: float, max_entries: int, clock: Callable[[], float] = time.monotonic
    ) -> None:
        if ttl < 0 or max_entries <= 0:
            raise CacheLimitError
        self.ttl, self.max_entries, self.clock = ttl, max_entries, clock
        self._entries: OrderedDict[K, tuple[V, float]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: K) -> V | None:
        with self._lock:
            entry = self._entries.get(key)
            if entry is None:
                return None
            if self.clock() < entry[1]:
                return entry[0]
            del self._entries[key]
            return None

    def put(self, key: K, value: V) -> None:
        if self.ttl == 0:
            return
        with self._lock:
            now = self.clock()
            self._entries.pop(key, None)
            if len(self._entries) >= self.max_entries:
                for k in [k for k, (_, exp) in self._entries.items() if now >= exp]:
                    del self._entries[k]
            while len(self._entries) >= self.max_entries:
                self._entries.popitem(last=False)
            self._entries[key] = (value, now + self.ttl)

    def evict(self, key: K) -> None:
        with self._lock:
            self._entries.pop(key, None)

    def __len__(self) -> int:
        with self._lock:
            return len(self._entries)
