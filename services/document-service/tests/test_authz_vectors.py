"""Runs contracts/permissions/vectors.yaml (shared with Kotlin, TypeScript) and seeded checks."""

import random
from dataclasses import dataclass, replace
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any, Self

import pytest
import yaml

from docscan.authz import (
    WRITE_PERMISSIONS,
    Allow,
    Decision,
    DecisionContext,
    Deny,
    Grant,
    Person,
    Resource,
    Service,
    SlotFacts,
    Subject,
    decide,
)
from docscan.authz.catalogue import (
    DELEGATE_SCOPES,
    DENY_REASONS,
    FIRM_ROLES,
    PERMISSIONS,
    ROLES,
    SERVICE_SETS,
    WORKFLOW_DENY_REASONS,
)
from docscan.authz.decide import USER_ROLES

REPO = Path(__file__).resolve().parents[3]
VECTORS_YAML = REPO / "contracts" / "permissions" / "vectors.yaml"
CATALOGUE_YAML = REPO / "contracts" / "permissions" / "catalogue.yaml"

SUBJECT_KEYS = {
    "sub",
    "actor",
    "roles",
    "grant",
    "amr",
    "azp",
    "breakGlassTicket",
    "breakGlassSubject",
    "service",
    "ws",
    "wsRoles",
    "tier",
}
RESOURCE_KEYS = {
    "type",
    "id",
    "owner",
    "taxYear",
    "locked",
    "firm",
    "client",
    "country",
    "workspace",
    "jurisdictionOpen",
}
CONTEXT_KEYS = {
    "now",
    "revokedGrants",
    "inactiveMembers",
    "restrictedClients",
    "portalAccess",
    "slots",
}
SLOT_KEYS = {"used", "limit", "held"}
CASE_KEYS = {"name", "subject", "permission", "resource", "context", "expect"}
GRANT_KEYS = {"id", "scopes", "taxYears", "expiresAt", "countries"}


@dataclass(frozen=True)
class Vector:
    name: str
    subject: Subject
    permission: str
    resource: Resource
    context: DecisionContext
    expected: Decision


class VectorError(ValueError):
    """The vectors file holds something this test does not know."""

    @classmethod
    def unknown(cls, kind: str, value: object) -> Self:
        return cls(f"unknown {kind} {value}")

    @classmethod
    def unknown_keys(cls, keys: list[str], what: str) -> Self:
        return cls(f"unknown key {keys} in {what}")

    @classmethod
    def unknown_roles(cls, roles: list[str]) -> Self:
        return cls(f"unknown role in {roles}")


def _check_keys(raw: dict[str, Any], allowed: set[str], what: str) -> None:
    unknown = set(raw) - allowed
    if unknown:
        raise VectorError.unknown_keys(sorted(unknown), what)


def _instant(value: str) -> datetime:
    return datetime.fromisoformat(value)


def _grant(raw: dict[str, Any] | None) -> Grant | None:
    if raw is None:
        return None
    _check_keys(raw, GRANT_KEYS, "grant")
    expires = raw.get("expiresAt")
    return Grant(
        id=raw["id"],
        scopes=frozenset(raw.get("scopes", [])),
        tax_years=frozenset(raw.get("taxYears", [])),
        expires_at=None if expires is None else _instant(expires),
        countries=frozenset(raw.get("countries", ["BG"])),
    )


def _subject(raw: dict[str, Any]) -> Subject:
    _check_keys(raw, SUBJECT_KEYS, f"subject {raw}")
    if "service" in raw:
        return Service(raw["service"])
    roles = frozenset(raw.get("roles", []))
    if roles - set(ROLES):
        raise VectorError.unknown_roles(sorted(roles))
    return Person(
        sub=raw["sub"],
        actor=raw.get("actor"),
        roles=roles,
        grant=_grant(raw.get("grant")),
        amr=frozenset(raw.get("amr", [])),
        azp=raw.get("azp"),
        break_glass_ticket=raw.get("breakGlassTicket"),
        break_glass_subject=raw.get("breakGlassSubject"),
        ws=raw.get("ws"),
        ws_roles=frozenset(raw.get("wsRoles", [])),
        tier=raw.get("tier"),
    )


def _resource(raw: dict[str, Any]) -> Resource:
    _check_keys(raw, RESOURCE_KEYS, f"resource {raw}")
    return Resource(
        type=raw["type"],
        id=raw["id"],
        owner=raw.get("owner"),
        tax_year=raw.get("taxYear"),
        locked=raw.get("locked", False),
        firm=raw.get("firm"),
        client=raw.get("client"),
        country=raw.get("country"),
        workspace=raw.get("workspace"),
        jurisdiction_open=raw.get("jurisdictionOpen", False),
    )


def _slots(raw: dict[str, Any] | None) -> SlotFacts | None:
    if raw is None:
        return None
    _check_keys(raw, SLOT_KEYS, "slots")
    return SlotFacts(used=raw["used"], limit=raw["limit"], held=raw.get("held", False))


def _context(raw: dict[str, Any]) -> DecisionContext:
    _check_keys(raw, CONTEXT_KEYS, "context")
    now = _instant(raw["now"])
    return DecisionContext(
        now=lambda: now,
        revoked_grant_ids=frozenset(raw.get("revokedGrants", [])),
        inactive_members=frozenset(raw.get("inactiveMembers", [])),
        restricted_clients={
            client: frozenset(subs) for client, subs in raw.get("restrictedClients", {}).items()
        },
        portal_access={
            sub: {client: frozenset(rights) for client, rights in clients.items()}
            for sub, clients in raw.get("portalAccess", {}).items()
        },
        slots=_slots(raw.get("slots")),
    )


def _expected(raw: dict[str, Any]) -> Decision:
    if raw["decision"] == "deny":
        _check_keys(raw, {"decision", "reason"}, "expect")
        if raw["reason"] not in DENY_REASONS:
            raise VectorError.unknown("reason", raw["reason"])
        return Deny(raw["reason"])
    if raw["decision"] != "allow":
        raise VectorError.unknown("decision", raw["decision"])
    _check_keys(raw, {"decision", "relationship", "bundle", "needsSecondApprover"}, "expect")
    return Allow(raw["relationship"], raw["bundle"], raw.get("needsSecondApprover", False))


def _load() -> list[Vector]:
    root = yaml.safe_load(VECTORS_YAML.read_text(encoding="utf-8"))
    assert root["version"] == 1
    _check_keys(root, {"version", "context", "subjects", "resources", "cases"}, "vectors")
    vectors: list[Vector] = []
    for case in root["cases"]:
        _check_keys(case, CASE_KEYS, f"case {case.get('name')}")
        if case["permission"] not in PERMISSIONS:
            raise VectorError.unknown("permission", case["permission"])
        vectors.append(
            Vector(
                name=case["name"],
                subject=_subject(root["subjects"][case["subject"]]),
                permission=case["permission"],
                resource=_resource(root["resources"][case["resource"]]),
                context=_context({**root["context"], **case.get("context", {})}),
                expected=_expected(case["expect"]),
            )
        )
    return vectors


VECTORS = _load()


@pytest.mark.parametrize("vector", VECTORS, ids=[v.name for v in VECTORS])
def test_vector(vector: Vector) -> None:
    actual = decide(vector.subject, vector.permission, vector.resource, vector.context)
    assert actual == vector.expected


def test_names_unique_and_enough() -> None:
    assert len(VECTORS) >= 40
    assert len({v.name for v in VECTORS}) == len(VECTORS)


def test_covers_every_deny_reason_and_relationship() -> None:
    reasons = {v.expected.reason for v in VECTORS if isinstance(v.expected, Deny)}
    kinds = {v.expected.relationship for v in VECTORS if isinstance(v.expected, Allow)}
    assert reasons == set(DENY_REASONS) - WORKFLOW_DENY_REASONS
    assert kinds == {
        "owner",
        "delegate",
        "staff",
        "service",
        "member",
        "contact",
        "custodian",
        "workspace",
        "everyone",
    }


def test_tries_every_firm_role_as_a_member_allow_bundle() -> None:
    bundles = {
        v.expected.bundle
        for v in VECTORS
        if isinstance(v.expected, Allow) and v.expected.relationship == "member"
    }
    assert bundles == set(FIRM_ROLES)


def test_tries_every_in_person_permission_with_an_actor() -> None:
    tried = {
        v.permission
        for v in VECTORS
        if isinstance(v.subject, Person)
        and v.subject.actor is not None
        and v.expected == Deny("owner_in_person_required")
    }
    assert {key for key, info in PERMISSIONS.items() if info.in_person} <= tried


def test_second_approver_locked_case_and_every_service_set() -> None:
    assert any(isinstance(v.expected, Allow) and v.expected.needs_second_approver for v in VECTORS)
    assert any(v.resource.locked and v.expected == Deny("case_locked") for v in VECTORS)
    services = {v.subject.name for v in VECTORS if isinstance(v.subject, Service)}
    assert set(SERVICE_SETS) <= services


def test_user_roles_match_the_catalogue_kinds() -> None:
    roles = yaml.safe_load(CATALOGUE_YAML.read_text(encoding="utf-8"))["roles"]
    assert {name for name, role in roles.items() if role["kind"] == "user"} == USER_ROLES


# --- seeded properties (same invariants as the Kotlin PolicyPropertiesTest) ---

BASE = datetime(2026, 3, 1, 12, 0, tzinfo=UTC)
PEOPLE = ["p-1", "p-2"]
GRANT_IDS = ["g-1", "g-2", "g-3"]
YEARS = [2023, 2024, 2025, 2026]
SCOPES = [*DELEGATE_SCOPES, "flags:read"]
ALL_PERMISSIONS = list(PERMISSIONS)
IN_PERSON = [key for key, info in PERMISSIONS.items() if info.in_person]
ALL_ROLES = list(ROLES)
RUNS = 2000


def _subset(rng: random.Random, items: list[Any]) -> frozenset[Any]:
    return frozenset(item for item in items if rng.random() < 0.5)


def _day(rng: random.Random) -> datetime:
    return BASE + timedelta(days=rng.randint(-90, 90))


def _gen_grant(rng: random.Random) -> Grant:
    return Grant(
        id=rng.choice(GRANT_IDS),
        scopes=_subset(rng, SCOPES),
        tax_years=_subset(rng, YEARS),
        expires_at=None if rng.random() < 0.2 else _day(rng),
    )


def _gen_person(rng: random.Random) -> Person:
    return Person(
        sub=rng.choice(PEOPLE),
        actor="a-1" if rng.random() < 0.5 else None,
        roles=_subset(rng, ALL_ROLES),
        grant=_gen_grant(rng) if rng.random() < 0.3 else None,
        amr=_subset(rng, ["pwd", "otp", "mfa"]),
        break_glass_ticket="t-1" if rng.random() < 0.5 else None,
    )


def _gen_delegated(rng: random.Random) -> Person:
    return replace(_gen_person(rng), actor="a-1", grant=_gen_grant(rng))


def _gen_resource(rng: random.Random, locked: bool | None = None) -> Resource:
    return Resource(
        type="case",
        id=rng.choice([*GRANT_IDS, "case-1"]),
        owner=None if rng.random() < 0.2 else rng.choice(PEOPLE),
        tax_year=None if rng.random() < 0.2 else rng.choice(YEARS),
        locked=rng.random() < 0.5 if locked is None else locked,
    )


def _gen_context(rng: random.Random) -> DecisionContext:
    now = _day(rng)
    return DecisionContext(now=lambda: now, revoked_grant_ids=_subset(rng, GRANT_IDS))


def test_property_actor_never_gets_in_person_permission() -> None:
    rng = random.Random(20261127)
    for _ in range(RUNS):
        decision = decide(
            _gen_delegated(rng), rng.choice(IN_PERSON), _gen_resource(rng), _gen_context(rng)
        )
        assert isinstance(decision, Deny)


def test_property_no_relationship_never_allows() -> None:
    rng = random.Random(20261128)
    for _ in range(RUNS):
        person = replace(_gen_person(rng), actor=None, roles=frozenset({"TAX_USER"}))
        resource = replace(_gen_resource(rng), owner="someone-else")
        permission = rng.choice(ALL_PERMISSIONS)
        assert isinstance(decide(person, permission, resource, _gen_context(rng)), Deny)
        assert isinstance(
            decide(Service("billing-service"), permission, resource, _gen_context(rng)), Deny
        )


def test_property_revoked_or_expired_grant_denies() -> None:
    rng = random.Random(20261129)
    for _ in range(RUNS):
        subject = _gen_delegated(rng)
        context = _gen_context(rng)
        grant = subject.grant
        assert grant is not None
        ended = grant.expires_at is not None and context.now() >= grant.expires_at
        if ended or grant.id in context.revoked_grant_ids:
            decision = decide(subject, rng.choice(ALL_PERMISSIONS), _gen_resource(rng), context)
            assert isinstance(decision, Deny)


def test_property_delegate_allow_implies_scope_and_year() -> None:
    rng = random.Random(20261130)
    for _ in range(RUNS):
        subject = _gen_delegated(rng)
        grant = subject.grant
        assert grant is not None
        permission = rng.choice(ALL_PERMISSIONS)
        resource = _gen_resource(rng)
        decision = decide(subject, permission, resource, _gen_context(rng))
        if isinstance(decision, Allow):
            assert decision.relationship == "delegate"
            mapped = {DELEGATE_SCOPES[s] for s in grant.scopes if s in DELEGATE_SCOPES}
            own_revoke = permission in ("grant.revoke", "grant.use") and resource.id == grant.id
            assert permission in mapped or own_revoke
            assert resource.tax_year is None or resource.tax_year in grant.tax_years


def test_property_staff_without_second_factor_gets_no_staff_permission() -> None:
    rng = random.Random(20261131)
    for _ in range(RUNS):
        subject = replace(
            _gen_person(rng),
            actor=None,
            roles=frozenset({rng.choice(ALL_ROLES)}),
            amr=frozenset({"pwd"}),
        )
        permission = rng.choice(ALL_PERMISSIONS)
        if PERMISSIONS[permission].audience == "staff":
            decision = decide(subject, permission, _gen_resource(rng), _gen_context(rng))
            assert isinstance(decision, Deny)


def test_property_nothing_writes_a_locked_case() -> None:
    rng = random.Random(20261132)
    writes = sorted(WRITE_PERMISSIONS)
    for _ in range(RUNS):
        subject: Subject = Service("filing-service") if rng.random() < 0.2 else _gen_person(rng)
        resource = _gen_resource(rng, locked=True)
        decision = decide(subject, rng.choice(writes), resource, _gen_context(rng))
        assert isinstance(decision, Deny)
