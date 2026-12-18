"""AC01: the document decision by taxpayer, without a database (the matrix of who may read)."""

from __future__ import annotations

from docscan.authz import Allow, Deny, fails_closed
from docscan.models.principal import Principal
from docscan.services.documents import document_decision, scope_decision

READ = "documents:read"
DOC = {"owner_id": "tp-a", "taxpayer_id": "tp-a", "workspace_id": "ws-1", "tax_year": 2025}
PERSONAL = {"owner_id": "alice", "taxpayer_id": "alice", "workspace_id": None, "tax_year": 2025}
LEGACY = {"owner_id": "alice", "tax_year": 2025}  # a row written before migration 0005


def custodian(sub: str = "tp-a", ws: str = "ws-1") -> Principal:
    return Principal(subject=sub, actor="acc-1", scopes=frozenset({READ}), ws=ws)


def test_the_taxpayer_in_person_is_the_owner_also_of_a_row_from_before_0005():
    assert document_decision(Principal(subject="alice"), PERSONAL, READ) == Allow("owner", "owner")
    assert document_decision(Principal(subject="alice"), LEGACY, READ) == Allow("owner", "owner")


def test_another_person_or_no_document_is_not_found():
    assert document_decision(Principal(subject="bob"), PERSONAL, READ) == Deny("not_found")
    assert document_decision(Principal(subject="alice"), None, READ) == Deny("not_found")


def test_the_custodian_of_the_holding_workspace_is_allowed_with_tenancy_only():
    assert document_decision(custodian(), DOC, READ, tenancy=True) == Allow(
        "custodian", "custodian"
    )
    # off: no grant, so no years, as before AC01
    assert document_decision(custodian(), DOC, READ) == Deny("grant_year_mismatch")


def test_a_custodian_of_another_workspace_client_or_a_personal_document_is_refused():
    assert document_decision(custodian(ws="ws-2"), DOC, READ, tenancy=True) == Deny(
        "workspace_mismatch"
    )
    assert document_decision(custodian(sub="tp-b"), DOC, READ, tenancy=True) == Deny("not_found")
    assert document_decision(custodian(sub="alice"), PERSONAL, READ, tenancy=True) == Deny(
        "not_found"
    )


def test_a_custodian_outside_its_scopes_and_a_revoked_grant_are_refused():
    assert document_decision(custodian(), DOC, "documents:write", tenancy=True) == Deny(
        "permission_missing"
    )
    delegate = Principal(
        subject="alice",
        actor="acc-1",
        scopes=frozenset({READ}),
        tax_years=frozenset({2025}),
        delegation_id="g-1",
    )
    assert scope_decision(delegate, READ, 2025, tenancy=True) == Allow("delegate", "delegate")
    assert document_decision(delegate, PERSONAL, READ, frozenset({"g-1"}), tenancy=True) == Deny(
        "grant_expired"
    )


def test_a_firm_member_is_never_a_custodian():
    member = Principal(subject="alice", actor="acc-1", ws="firm-1", ws_roles=frozenset({"partner"}))
    assert not member.is_custodian


def test_a_custodian_allow_fails_closed_like_a_delegate_an_owner_allow_does_not():
    assert fails_closed(custodian().person(), Allow("custodian", "custodian"))
    assert fails_closed(custodian().person(), Allow("delegate", "delegate"))
    assert not fails_closed(Principal(subject="alice").person(), Allow("owner", "owner"))
