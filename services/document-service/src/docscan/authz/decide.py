"""The permission decision over the generated catalogue; same order of checks as the Kotlin decider.

Pure: no I/O, time from the context. Order: (1) the relationships the subject has to the
resource (service, owner, delegate, staff roles), the first whose bundle holds the permission wins;
none at all is not_found or staff_role_required. (2) No bundle holds it: in-person, staff-role or
plain missing permission. (3) The conditions of the winner. (4) Allow.
"""

from dataclasses import dataclass

from docscan.authz.catalogue import (
    DELEGATE_SCOPES,
    PERMISSIONS,
    RELATIONSHIPS,
    ROLES,
    SERVICE_SETS,
    STAFF_CLIENTS,
)
from docscan.authz.model import (
    Allow,
    Decision,
    DecisionContext,
    Deny,
    Grant,
    Person,
    RelationshipKind,
    Resource,
    Service,
    Subject,
)

# Permissions that change a case; refused once the case is locked (being filed or filed; PV11).
WRITE_PERMISSIONS: frozenset[str] = frozenset({"case.write", "document.upload", "filing.prepare"})

# amr values that prove a second factor (RFC 8176).
SECOND_FACTOR_METHODS: frozenset[str] = frozenset({"otp", "mfa"})

# Roles of kind "user" in the catalogue (the generated module does not carry the kind); every
# other role is staff. test_authz_vectors.py checks this set against catalogue.yaml.
USER_ROLES: frozenset[str] = frozenset({"TAX_USER", "ACCOUNTANT"})


@dataclass(frozen=True)
class _Candidate:
    """One relationship the subject has to the resource, with what its bundle holds."""

    kind: RelationshipKind
    bundle: str
    permissions: frozenset[str]
    conditional: dict[str, str]

    def covers(self, permission: str) -> bool:
        return permission in self.permissions or permission in self.conditional


def _service_candidate(subject: Service) -> _Candidate | None:
    service_set = SERVICE_SETS.get(subject.name)
    if service_set is None:
        return None
    return _Candidate("service", subject.name, service_set.permissions, {})


def _owner_candidate() -> _Candidate:
    owner = RELATIONSHIPS["owner"]
    return _Candidate("owner", "owner", owner.permissions, owner.conditional)


def _delegate_candidate(grant: Grant) -> _Candidate:
    delegate = RELATIONSHIPS["delegate"]
    scoped = {DELEGATE_SCOPES[scope] for scope in grant.scopes if scope in DELEGATE_SCOPES}
    return _Candidate("delegate", "delegate", delegate.permissions | scoped, delegate.conditional)


def _staff_candidates(subject: Person) -> list[_Candidate]:
    candidates: list[_Candidate] = []
    for role, bundle in ROLES.items():
        if role in USER_ROLES or role not in subject.roles:
            continue
        candidates.append(_Candidate("staff", role, bundle.permissions, bundle.conditional))
    return candidates


def _person_candidates(subject: Person, resource: Resource) -> list[_Candidate]:
    owns_record = resource.owner is not None and subject.sub == resource.owner
    if subject.actor is not None:
        if not owns_record or subject.grant is None:
            return []
        return [_delegate_candidate(subject.grant)]
    owner = [_owner_candidate()] if owns_record else []
    return owner + _staff_candidates(subject)


def _relationships_of(subject: Subject, resource: Resource) -> list[_Candidate]:
    if isinstance(subject, Service):
        candidate = _service_candidate(subject)
        return [] if candidate is None else [candidate]
    return _person_candidates(subject, resource)


def _no_relationship_reason(subject: Subject, permission: str) -> str:
    if isinstance(subject, Person) and PERMISSIONS[permission].audience == "staff":
        return "staff_role_required"
    return "not_found"


def _missing_permission_reason(subject: Subject, permission: str, first: _Candidate) -> str:
    if not isinstance(subject, Person):
        return "permission_missing"
    info = PERMISSIONS[permission]
    not_in_person = subject.actor is not None or first.kind == "staff"
    if info.in_person and not_in_person:
        return "owner_in_person_required"
    if info.audience == "staff":
        return "staff_role_required"
    return "permission_missing"


def _grant_reason(
    subject: Person, resource: Resource, context: DecisionContext, match: _Candidate
) -> str | None:
    grant = subject.grant
    if match.kind != "delegate" or grant is None:
        return None
    ended = grant.expires_at is not None and context.now() >= grant.expires_at
    if ended or grant.id in context.revoked_grant_ids:
        return "grant_expired"
    if resource.tax_year is not None and resource.tax_year not in grant.tax_years:
        return "grant_year_mismatch"
    return None


def _second_factor_reason(subject: Person, match: _Candidate) -> str | None:
    if match.kind == "staff" and not (subject.amr & SECOND_FACTOR_METHODS):
        return "second_factor_required"
    return None


def _staff_client_reason(subject: Person, match: _Candidate) -> str | None:
    """Staff permissions only through a staff client (the admin panel): azp in STAFF_CLIENTS."""
    if match.kind == "staff" and subject.azp not in STAFF_CLIENTS:
        return "staff_client_required"
    return None


def _break_glass_reason(subject: Person, resource: Resource) -> str | None:
    """Break-glass counts only with its ticket, on records of the user it was opened for."""
    ticket = (subject.break_glass_ticket or "").strip()
    user = (subject.break_glass_subject or "").strip()
    if ticket and user and resource.owner == subject.break_glass_subject:
        return None
    return "break_glass_required"


def _conditional_reason(
    subject: Person, permission: str, resource: Resource, match: _Candidate
) -> str | None:
    condition = match.conditional.get(permission)
    if condition == "breakGlass":
        return _break_glass_reason(subject, resource)
    if condition == "ownGrant":
        own = subject.grant is not None and resource.id == subject.grant.id
        return None if own else "permission_missing"
    return None


def _condition_reason(
    subject: Subject,
    permission: str,
    resource: Resource,
    context: DecisionContext,
    match: _Candidate,
) -> str | None:
    if isinstance(subject, Person):
        person_reason = (
            _grant_reason(subject, resource, context, match)
            or _second_factor_reason(subject, match)
            or _staff_client_reason(subject, match)
            or _conditional_reason(subject, permission, resource, match)
        )
        if person_reason is not None:
            return person_reason
    if permission in WRITE_PERMISSIONS and resource.locked:
        return "case_locked"
    return None


def decide(
    subject: Subject, permission: str, resource: Resource, context: DecisionContext
) -> Decision:
    """Allow(relationship, bundle, needs_second_approver) or Deny(reason)."""
    candidates = _relationships_of(subject, resource)
    if not candidates:
        return Deny(_no_relationship_reason(subject, permission))
    match = next((c for c in candidates if c.covers(permission)), None)
    if match is None:
        return Deny(_missing_permission_reason(subject, permission, candidates[0]))
    refused = _condition_reason(subject, permission, resource, context, match)
    if refused is not None:
        return Deny(refused)
    return Allow(
        relationship=match.kind,
        bundle=match.bundle,
        needs_second_approver=match.conditional.get(permission) == "secondApprover",
    )
