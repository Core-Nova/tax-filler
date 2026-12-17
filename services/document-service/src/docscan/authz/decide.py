"""The permission decision over the generated catalogue; same order of checks as the Kotlin decider.

Pure: no I/O, time from the context. Order: (1) the relationships the subject has to the
resource (service, owner, delegate or custodian, workspace, staff roles, everyone; on a firm record
member and contact), the first whose bundle holds the permission wins; none at all is not_found,
staff_role_required or tier_required. (2) No bundle holds it: in-person, staff-role, tier,
partner-only or plain missing permission. (3) The conditions of the winner. (4) Allow.
"""

from docscan.authz.catalogue import (
    DELEGATE_SCOPES,
    PERMISSIONS,
    RELATIONSHIPS,
    ROLES,
    SERVICE_SETS,
    STAFF_CLIENTS,
)
from docscan.authz.firm import Candidate, firm_candidates, inactive_reason, partner_only
from docscan.authz.model import (
    Allow,
    Decision,
    DecisionContext,
    Deny,
    Grant,
    Person,
    Resource,
    Service,
    Subject,
)
from docscan.authz.workspace import (
    condition_reason,
    custodian_candidate,
    everyone_candidate,
    jurisdiction_reason,
    mismatch_reason,
    tier_required,
    workspace_candidate,
)

# Permissions that change a case; refused once the case is locked (being filed or filed; PV11).
WRITE_PERMISSIONS: frozenset[str] = frozenset({"case.write", "document.upload", "filing.prepare"})

# amr values that prove a second factor (RFC 8176).
SECOND_FACTOR_METHODS: frozenset[str] = frozenset({"otp", "mfa"})

# Roles of kind "user" in the catalogue (the generated module does not carry the kind); every
# other role is staff. test_authz_vectors.py checks this set against catalogue.yaml.
USER_ROLES: frozenset[str] = frozenset({"TAX_USER", "ACCOUNTANT"})


def _service_candidate(subject: Service) -> Candidate | None:
    service_set = SERVICE_SETS.get(subject.name)
    if service_set is None:
        return None
    return Candidate("service", subject.name, service_set.permissions, {})


def _owner_candidate() -> Candidate:
    owner = RELATIONSHIPS["owner"]
    return Candidate("owner", "owner", owner.permissions, owner.conditional)


def _delegate_candidate(grant: Grant) -> Candidate:
    """Scoped permissions plus conditional entries; one for a scope target needs that scope."""
    delegate = RELATIONSHIPS["delegate"]
    scoped = {DELEGATE_SCOPES[scope] for scope in grant.scopes if scope in DELEGATE_SCOPES}
    targets = set(DELEGATE_SCOPES.values())
    conditional = {
        permission: condition
        for permission, condition in delegate.conditional.items()
        if permission not in targets or permission in scoped
    }
    return Candidate("delegate", "delegate", delegate.permissions | scoped, conditional)


def _staff_candidates(subject: Person) -> list[Candidate]:
    candidates: list[Candidate] = []
    for role, bundle in ROLES.items():
        if role in USER_ROLES or role not in subject.roles:
            continue
        candidates.append(Candidate("staff", role, bundle.permissions, bundle.conditional))
    return candidates


def _person_candidates(subject: Person, resource: Resource) -> list[Candidate]:
    owns_record = resource.owner is not None and subject.sub == resource.owner
    everyone = [c for c in [everyone_candidate(resource)] if c is not None]
    if subject.actor is not None:
        if owns_record and subject.grant is not None:
            acting: Candidate | None = _delegate_candidate(subject.grant)
        else:
            acting = custodian_candidate(subject, resource)
        return ([] if acting is None else [acting]) + everyone
    owner = [_owner_candidate()] if owns_record else []
    workspace = [c for c in [workspace_candidate(subject, resource)] if c is not None]
    return owner + workspace + _staff_candidates(subject) + everyone


def _relationships_of(
    subject: Subject, resource: Resource, context: DecisionContext
) -> list[Candidate]:
    if isinstance(subject, Service):
        candidate = _service_candidate(subject)
        return [] if candidate is None else [candidate]
    if resource.firm is not None:
        return firm_candidates(subject, resource, context)
    return _person_candidates(subject, resource)


def _no_relationship_reason(subject: Subject, permission: str) -> str:
    if isinstance(subject, Person) and PERMISSIONS[permission].audience == "staff":
        return "staff_role_required"
    return "tier_required" if tier_required(subject, permission) else "not_found"


def _missing_permission_reason(subject: Subject, permission: str, first: Candidate) -> str:
    if not isinstance(subject, Person):
        return "permission_missing"
    info = PERMISSIONS[permission]
    not_in_person = subject.actor is not None or first.kind == "staff"
    if info.in_person and not_in_person:
        return "owner_in_person_required"
    if info.audience == "staff":
        return "staff_role_required"
    if first.kind != "staff" and tier_required(subject, permission):
        return "tier_required"
    if first.kind == "member" and partner_only(permission):
        return "partner_only"
    return "permission_missing"


def _grant_reason(
    subject: Person, resource: Resource, context: DecisionContext, match: Candidate
) -> str | None:
    grant = subject.grant
    if match.kind != "delegate" or grant is None:
        return None
    ended = grant.expires_at is not None and context.now() >= grant.expires_at
    if ended or grant.id in context.revoked_grant_ids:
        return "grant_expired"
    if resource.country is not None and resource.country not in grant.countries:
        return "grant_country_mismatch"
    if resource.tax_year is not None and resource.tax_year not in grant.tax_years:
        return "grant_year_mismatch"
    return None


def _second_factor_reason(subject: Person, match: Candidate) -> str | None:
    if match.kind in ("staff", "member") and not (subject.amr & SECOND_FACTOR_METHODS):
        return "second_factor_required"
    return None


def _staff_client_reason(subject: Person, match: Candidate) -> str | None:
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
    subject: Person,
    permission: str,
    resource: Resource,
    context: DecisionContext,
    match: Candidate,
) -> str | None:
    condition = match.conditional.get(permission)
    if condition == "breakGlass":
        return _break_glass_reason(subject, resource)
    if condition == "ownGrant":
        own = subject.grant is not None and resource.id == subject.grant.id
        return None if own else "permission_missing"
    return condition_reason(condition, subject, context)


def _condition_reason(
    subject: Subject,
    permission: str,
    resource: Resource,
    context: DecisionContext,
    match: Candidate,
) -> str | None:
    if isinstance(subject, Person):
        person_reason = (
            _grant_reason(subject, resource, context, match)
            or inactive_reason(subject, context, match)
            or mismatch_reason(subject, resource, match)
            or _second_factor_reason(subject, match)
            or _staff_client_reason(subject, match)
            or jurisdiction_reason(permission, resource, match)
            or _conditional_reason(subject, permission, resource, context, match)
        )
        if person_reason is not None:
            return person_reason
    jurisdiction = jurisdiction_reason(permission, resource, match)
    if jurisdiction is not None:
        return jurisdiction
    if permission in WRITE_PERMISSIONS and resource.locked:
        return "case_locked"
    return None


def decide(
    subject: Subject, permission: str, resource: Resource, context: DecisionContext
) -> Decision:
    """Allow(relationship, bundle, needs_second_approver) or Deny(reason)."""
    candidates = _relationships_of(subject, resource, context)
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
