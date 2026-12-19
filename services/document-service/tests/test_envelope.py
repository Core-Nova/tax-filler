"""AC09 envelope encryption: round trip, owner binding, KEK rotation, sealed objects, the cache."""

from __future__ import annotations

import base64

import pytest

from docscan.models.envelope import (
    OBJECT_MAGIC,
    DataKeyWrapper,
    EnvelopeError,
    KeyRing,
    TtlCache,
    is_sealed_object,
    object_data,
    open_object,
    open_sealed,
    seal,
    seal_object,
)

K1 = base64.b64encode(bytes([1]) * 32).decode()
K2 = base64.b64encode(bytes([2]) * 32).decode()


def test_a_sealed_value_opens_only_with_its_key_and_associated_data():
    key = DataKeyWrapper.new_data_key()
    sealed = seal(key, b"synthetic", b"a|b")
    assert open_sealed(key, sealed, b"a|b") == b"synthetic"
    with pytest.raises(EnvelopeError):
        open_sealed(key, sealed, b"a|c")
    with pytest.raises(EnvelopeError):
        open_sealed(DataKeyWrapper.new_data_key(), sealed, b"a|b")
    with pytest.raises(EnvelopeError):
        open_sealed(key, b"short", b"a|b")


def test_a_wrapped_key_unwraps_for_its_owner_only_and_never_prints():
    wrapper = DataKeyWrapper(KeyRing.parse(f"k1:{K1}", "k1", "T"))
    dek = wrapper.new_data_key()
    wrapped = wrapper.wrap(dek, "taxpayer-a")
    assert wrapped.kek_id == "k1"
    assert wrapper.unwrap(wrapped, "taxpayer-a") == dek
    with pytest.raises(EnvelopeError):
        wrapper.unwrap(wrapped, "taxpayer-b")
    assert wrapped.wrapped not in repr(wrapped)


def test_kek_rotation_keeps_old_wraps_readable_and_a_retired_kek_makes_them_unreadable():
    before = DataKeyWrapper(KeyRing.parse(f"k1:{K1}", "k1", "T"))
    dek = before.new_data_key()
    old = before.wrap(dek, "t")
    rotated = DataKeyWrapper(KeyRing.parse(f"k1:{K1},k2:{K2}", "k2", "T"))
    assert rotated.needs_rewrap(old)
    new = rotated.wrap(rotated.unwrap(old, "t"), "t")
    assert new.kek_id == "k2"
    assert not rotated.needs_rewrap(new)
    retired = DataKeyWrapper(KeyRing.parse(f"k2:{K2}", "k2", "T"))
    assert retired.unwrap(new, "t") == dek
    with pytest.raises(EnvelopeError, match="unknown"):
        retired.unwrap(old, "t")


@pytest.mark.parametrize(
    ("spec", "active"),
    [
        ("", ""),
        ("k1:" + base64.b64encode(b"x" * 16).decode(), ""),
        (f"k1:{K1},k1:{K2}", ""),
        (f"bad id:{K1}", ""),
        (f"k1:{K1}", "k9"),
        ("k1:not-base64!", ""),
    ],
)
def test_the_key_ring_refuses_bad_settings_without_printing_a_key(spec, active):
    with pytest.raises(ValueError, match="key") as err:
        KeyRing.parse(spec, active, "TEST_KEKS")
    assert K1 not in str(err.value)


def test_a_sealed_object_is_recognised_and_bound_to_taxpayer_document_and_part():
    dek = DataKeyWrapper.new_data_key()
    sealed = seal_object(dek, b"%PDF-1.7 synthetic", object_data("t1", "d1", "original"))
    assert sealed.startswith(OBJECT_MAGIC)
    assert b"synthetic" not in sealed
    assert is_sealed_object(sealed)
    assert not is_sealed_object(b"%PDF-1.7")
    assert open_object(dek, sealed, object_data("t1", "d1", "original")) == b"%PDF-1.7 synthetic"
    for other in (("t2", "d1", "original"), ("t1", "d2", "original"), ("t1", "d1", "page/0")):
        with pytest.raises(EnvelopeError):
            open_object(dek, sealed, object_data(*other))
    with pytest.raises(EnvelopeError):
        open_object(dek, b"%PDF-1.7", object_data("t1", "d1", "original"))


def test_the_cache_expires_evicts_and_stays_within_its_size():
    now = [100.0]
    cache: TtlCache[str, bytes] = TtlCache(300, 2, clock=lambda: now[0])
    cache.put("a", b"1")
    now[0] += 299
    assert cache.get("a") == b"1"
    now[0] += 1
    assert cache.get("a") is None
    cache.put("a", b"1")
    cache.put("b", b"2")
    cache.put("c", b"3")
    assert len(cache) == 2
    assert cache.get("a") is None
    cache.evict("b")
    assert cache.get("b") is None
    off: TtlCache[str, bytes] = TtlCache(0, 2)
    off.put("a", b"1")
    assert off.get("a") is None


def test_the_development_ring_is_marked():
    ring = KeyRing.development_ring()
    assert ring.development
    assert ring.active_id == "dev-insecure-kek"
    assert not KeyRing.parse(f"k1:{K1}", "", "T").development
