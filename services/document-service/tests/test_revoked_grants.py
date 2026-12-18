"""The revoked-grant cache (PV11): what it keeps and for how long; no NATS needed."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from docscan.authz import Allow, Deny
from docscan.models.principal import Principal
from docscan.repositories.revoked_grants import RevokedGrantCache
from docscan.services.documents import scope_decision

START = datetime(2026, 3, 1, 12, 0, tzinfo=UTC)


class _Clock:
    def __init__(self, now: datetime):
        self.now = now

    def __call__(self) -> datetime:
        return self.now


def test_revoked_grant_is_kept_until_its_planned_end():
    clock = _Clock(START)
    cache = RevokedGrantCache(clock)
    cache.record("g-1", START, START + timedelta(minutes=10))
    assert cache.ids() == {"g-1"}
    clock.now = START + timedelta(minutes=10)
    assert cache.ids() == frozenset()


def test_revoked_grant_entry_never_outlives_24_hours():
    clock = _Clock(START)
    cache = RevokedGrantCache(clock)
    cache.record("g-1", START, START + timedelta(days=90))
    clock.now = START + timedelta(hours=24) - timedelta(seconds=1)
    assert cache.ids() == {"g-1"}
    clock.now = START + timedelta(hours=24)
    assert cache.ids() == frozenset()


def test_revoked_grant_that_already_ended_is_not_kept():
    cache = RevokedGrantCache(_Clock(START))
    cache.record("g-1", START - timedelta(minutes=1), START - timedelta(seconds=1))
    assert cache.ids() == frozenset()


def test_revoked_grant_event_payloads():
    cache = RevokedGrantCache(_Clock(START))
    assert cache.record_event(
        b'{"grantId":"g-iso","occurredAt":"2026-03-01T11:59:00Z","expiresAt":"2026-06-30T00:00:00Z"}'
    )
    assert cache.record_event(
        b'{"grantId":"g-num","occurredAt":1772366340.5,"expiresAt":1782777600}'
    )
    assert not cache.record_event(b"not json")
    assert not cache.record_event(b'{"grantId":"g-x"}')
    assert not cache.record_event(b'["g-y"]')
    assert cache.ids() == {"g-iso", "g-num"}


def test_revoked_grant_decision_is_grant_expired_after_the_scope_and_before_the_year():
    delegate = Principal(
        subject="p-1",
        actor="acct-1",
        scopes=frozenset({"documents:read"}),
        tax_years=frozenset({2025}),
        delegation_id="g-1",
    )
    revoked = frozenset({"g-1"})
    assert scope_decision(delegate, "documents:read", 2025) == Allow("delegate", "delegate")
    assert scope_decision(delegate, "documents:read", 2025, revoked) == Deny("grant_expired")
    assert scope_decision(delegate, "documents:read", 2024, revoked) == Deny("grant_expired")
    assert scope_decision(delegate, "documents:write", 2025, revoked) == Deny("permission_missing")
    owner = Principal(subject="p-1", delegation_id="g-1")
    assert scope_decision(owner, "documents:read", 2025, revoked) == Allow("owner", "owner")
